package com.example.identityservice.application;

import com.example.identityservice.api.ApiModels.*;
import com.example.identityservice.domain.User;
import com.example.identityservice.infrastructure.IdentityRepository;
import com.example.identityservice.infrastructure.KeycloakAdmin;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static com.example.identityservice.api.ApiException.require;

@Service
@EnableScheduling
public class UserProvisioning {
    private final TransactionTemplate tx;
    private final IdentityRepository repo;
    private final IdentityService identity;
    private final KeycloakAdmin keycloak;
    private final ObjectMapper json;
    public UserProvisioning(org.springframework.transaction.PlatformTransactionManager manager, IdentityRepository repo,
        IdentityService identity, KeycloakAdmin keycloak, ObjectMapper json) {
        this.tx=new TransactionTemplate(manager); this.repo=repo; this.identity=identity; this.keycloak=keycloak; this.json=json;
    }
    private void authorize(User actor) {
        var current=repo.user(actor.id());
        require(current.active(),403,"ACCOUNT_INACTIVE","The acting account is inactive.");
        identity.admin(current);
    }
    public UserView create(User actor, CreateUser in, String key) {
        require(key==null || (!key.isBlank()&&key.length()<=200),400,"INVALID_IDEMPOTENCY_KEY","Invalid idempotency key.");
        var profile=new ImportUser(in.username().trim(),in.institutionalId(),in.email().trim(),in.displayName().trim(),in.roles());
        // Exclude the password entirely: no plaintext or fast password hash is persisted.
        String hash=IdentityService.sha(json.writeValueAsString(profile));
        UUID operation=UUID.randomUUID();
        tx.executeWithoutResult(s -> { authorize(actor); repo.validateRoles(profile.roles());
            repo.db().sql("insert into keycloak_provisioning(operation_id,username,state) values(:id,:u,'PENDING')")
                .param("id",operation).param("u",profile.username()).update(); });
        try {
            return tx.execute(s -> {
                repo.lockWrites(); authorize(actor); repo.validateRoles(profile.roles());
                repo.db().sql("select operation_id from keycloak_provisioning where operation_id=:id for update")
                    .param("id",operation).query(UUID.class).single();
                if(key!=null) {
                    var saved=repo.db().sql("select request_hash,response_body from idempotency_record where caller_id=:a and operation='CREATE_USER' and idempotency_key=:k and expires_at>:t")
                        .param("a",actor.id().toString()).param("k",key).param("t",Timestamp.from(Instant.now()))
                        .query((r,n)->Map.of("hash",r.getString(1),"body",r.getString(2))).optional();
                    if(saved.isPresent()) {
                        require(hash.equals(saved.get().get("hash")),409,"IDEMPOTENCY_CONFLICT","The idempotency key was used with different profile data.");
                        repo.db().sql("update keycloak_provisioning set state='COMPLETE' where operation_id=:id").param("id",operation).update();
                        return json.readValue(saved.get().get("body"),UserView.class);
                    }
                    repo.db().sql("delete from idempotency_record where caller_id=:a and operation='CREATE_USER' and idempotency_key=:k")
                        .param("a",actor.id().toString()).param("k",key).update();
                }
                long duplicates=repo.db().sql("select count(*) from app_user where lower(email)=lower(:e)")
                    .param("e",profile.email()).query(Long.class).single();
                if(profile.institutionalId()!=null && !profile.institutionalId().isBlank())
                    duplicates+=repo.db().sql("select count(*) from app_user where institutional_id=:i")
                        .param("i",profile.institutionalId().trim()).query(Long.class).single();
                require(duplicates==0,409,"IDENTITY_CONFLICT","Email or institutional ID already exists.");
                String subject=keycloak.create(profile.username(),profile.email(),profile.displayName(),in.temporaryPassword(),operation);
                keycloak.assignRole(subject,profile.roles().getFirst());
                var view=identity.provision(actor,profile,subject);
                if(key!=null) {
                    var now=Instant.now();
                    repo.db().sql("insert into idempotency_record values(:a,'CREATE_USER',:k,:h,:b,:id,:t,:e)")
                        .param("a",actor.id().toString()).param("k",key).param("h",hash).param("b",json.writeValueAsString(view))
                        .param("id",view.id()).param("t",Timestamp.from(now)).param("e",Timestamp.from(now.plus(Duration.ofHours(24)))).update();
                }
                repo.db().sql("update keycloak_provisioning set state='COMPLETE' where operation_id=:id").param("id",operation).update();
                return view;
            });
        } catch(RuntimeException failure) {
            // Resolve ambiguous commits from the durable journal before deleting anything.
            try { tx.executeWithoutResult(s -> {
                var state=repo.db().sql("select state from keycloak_provisioning where operation_id=:id for update")
                    .param("id",operation).query(String.class).optional();
                if(state.isPresent() && state.get().equals("PENDING")) keycloak.compensate(profile.username(),operation);
            }); } catch(RuntimeException ignored) { /* persistent retry */ }
            throw failure;
        }
    }
    public UserView importExisting(User actor,ImportUser in) {
        return tx.execute(s -> {
            repo.lockWrites(); authorize(actor); repo.validateRoles(in.roles());
            String subject=keycloak.existing(in.username(),in.email());
            var previous=repo.subject(subject);
            if(previous.isPresent()) return repo.view(previous.get());
            return identity.provision(actor,in,subject);
        });
    }
    public void resetPassword(User actor, UUID id, String match, String password) {
        UUID operation=UUID.randomUUID();
        tx.executeWithoutResult(s -> {
            repo.lockWrites(); authorize(actor);
            var user=repo.user(id); IdentityService.version(user,match);
            require(user.active(),409,"ACCOUNT_INACTIVE","The account must be active to reset its password.");
            repo.db().sql("insert into keycloak_logout_sync(operation_id,user_id) values(:op,:id)")
                .param("op",operation).param("id",id).update();
        });
        tx.executeWithoutResult(s -> {
            var pending=repo.db().sql("select operation_id from keycloak_logout_sync where operation_id=:op for update")
                .param("op",operation).query(UUID.class).optional();
            require(pending.isPresent(),503,"RESET_EXPIRED","The reset was not started; retry the request.");
            repo.lockWrites(); authorize(actor);
            var user=repo.user(id); IdentityService.version(user,match);
            require(user.active(),409,"ACCOUNT_INACTIVE","The account must be active to reset its password.");
            try { keycloak.resetPassword(user.identitySubject(),password); }
            catch(com.example.identityservice.api.ApiException failure) {
                if(failure.code.equals("KEYCLOAK_INVALID_PASSWORD")) throw failure;
                throw new com.example.identityservice.api.ApiException(503,"PASSWORD_RESET_UNCERTAIN",
                    "The password may have changed; session logout will be retried. Verify before retrying.");
            }
            repo.db().sql("delete from keycloak_logout_sync where operation_id=:op").param("op",operation).update();
        });
    }
    public void syncLogout(UUID operation) {
        tx.executeWithoutResult(s -> {
            var pending=repo.db().sql("""
                select u.identity_subject from keycloak_logout_sync q join app_user u on u.id=q.user_id
                where q.operation_id=:op for update of q
                """).param("op",operation).query(String.class).optional();
            if(pending.isEmpty()) return;
            try {
                keycloak.logout(pending.get());
                repo.db().sql("delete from keycloak_logout_sync where operation_id=:op").param("op",operation).update();
            } catch(RuntimeException failure) {
                repo.db().sql("update keycloak_logout_sync set last_attempt_at=:t where operation_id=:op")
                    .param("t",Timestamp.from(Instant.now())).param("op",operation).update();
            }
        });
    }
    /** Serialize retries with subsequent account-state changes and persist failures. */
    public boolean syncState(UUID id) {
        return Boolean.TRUE.equals(tx.execute(s -> {
            var pending=repo.db().sql("""
                select q.desired_active,u.identity_subject from keycloak_state_sync q
                join app_user u on u.id=q.user_id where q.user_id=:id for update of q
                """).param("id",id).query((r,n)->Map.entry(r.getBoolean(1),r.getString(2))).optional();
            if(pending.isEmpty()) return true;
            try {
                keycloak.setEnabled(pending.get().getValue(),pending.get().getKey());
                repo.db().sql("delete from keycloak_state_sync where user_id=:id").param("id",id).update();
                return true;
            } catch(RuntimeException failure) {
                repo.db().sql("update keycloak_state_sync set attempt_count=attempt_count+1,last_attempt_at=:t where user_id=:id")
                    .param("t",Timestamp.from(Instant.now())).param("id",id).update();
                return false;
            }
        }));
    }
    @Scheduled(fixedDelayString="${identity.keycloak.reconcile-delay-ms:60000}")
    public void reconcile() {
        try { tx.executeWithoutResult(s -> {
            var pending=repo.db().sql("""
                select operation_id,username from keycloak_provisioning
                where state='PENDING' and created_at < :cutoff
                  and (last_attempt_at is null or last_attempt_at < :retry)
                order by created_at limit 20 for update skip locked
                """).param("cutoff",Timestamp.from(Instant.now().minusSeconds(120)))
                .param("retry",Timestamp.from(Instant.now().minusSeconds(300)))
                .query((r,n)->Map.entry(r.getObject(1,UUID.class),r.getString(2))).list();
            for(var row:pending) {
                try { keycloak.compensate(row.getValue(),row.getKey()); } catch(RuntimeException ignored) { }
                repo.db().sql("update keycloak_provisioning set last_attempt_at=:t where operation_id=:id")
                    .param("t",Timestamp.from(Instant.now())).param("id",row.getKey()).update();
            }
        }); } catch(RuntimeException ignored) { /* database or Keycloak can recover on a later pass */ }
        try {
            var ids=repo.db().sql("""
                select user_id from keycloak_state_sync where last_attempt_at is null or last_attempt_at < :retry
                order by last_attempt_at nulls first limit 20
                """).param("retry",Timestamp.from(Instant.now().minusSeconds(60))).query(UUID.class).list();
            for(var id:ids) syncState(id);
        } catch(RuntimeException ignored) { /* Retry after the database is available. */ }
        try {
            var operations=repo.db().sql("""
                select operation_id from keycloak_logout_sync where created_at < :cutoff
                  and (last_attempt_at is null or last_attempt_at < :retry) order by created_at limit 20
                """).param("cutoff",Timestamp.from(Instant.now().minusSeconds(120)))
                .param("retry",Timestamp.from(Instant.now().minusSeconds(60))).query(UUID.class).list();
            for(var operation:operations) syncLogout(operation);
        } catch(RuntimeException ignored) { /* Retry after the database is available. */ }
    }
}
