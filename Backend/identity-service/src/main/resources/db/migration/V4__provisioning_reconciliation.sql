-- The journal never stores a password or password-derived data.
create table keycloak_provisioning (
 operation_id uuid primary key,
 username varchar(255) not null,
 state varchar(20) not null check (state in ('PENDING','COMPLETE')),
 created_at timestamptz not null default current_timestamp,
 last_attempt_at timestamptz
);
create index keycloak_provisioning_pending on keycloak_provisioning(created_at) where state='PENDING';
