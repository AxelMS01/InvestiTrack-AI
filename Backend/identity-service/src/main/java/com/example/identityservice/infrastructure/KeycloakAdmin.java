package com.example.identityservice.infrastructure;

import com.example.identityservice.api.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/** Uses a dedicated realm service account. Never logs request or response bodies. */
@Component
public class KeycloakAdmin {
    private final String base, realm, clientId, secret;
    private final ObjectMapper json;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    public KeycloakAdmin(ObjectMapper json, @Value("${identity.keycloak.url:}") String base,
        @Value("${identity.keycloak.realm:investitrack}") String realm,
        @Value("${identity.keycloak.client-id:identity-user-admin}") String clientId,
        @Value("${identity.keycloak.client-secret:}") String secret) {
        this.json=json; this.base=base.replaceAll("/+$", ""); this.realm=realm; this.clientId=clientId; this.secret=secret;
    }
    private static String enc(String v) { return URLEncoder.encode(v,StandardCharsets.UTF_8); }
    private String token() {
        if(base.isBlank()||secret.isBlank()) throw unavailable();
        String form="grant_type=client_credentials&client_id="+enc(clientId)+"&client_secret="+enc(secret);
        var r=send(HttpRequest.newBuilder(URI.create(base+"/realms/"+enc(realm)+"/protocol/openid-connect/token"))
            .timeout(Duration.ofSeconds(15)).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build());
        if(r.statusCode()!=200) throw unavailable();
        try { String token=json.readTree(r.body()).path("access_token").asString(); if(token==null||token.isBlank()) throw unavailable(); return token; }
        catch(RuntimeException e) { throw unavailable(); }
    }
    private HttpResponse<String> send(HttpRequest request) {
        try { return http.send(request,HttpResponse.BodyHandlers.ofString()); }
        catch(InterruptedException e) { Thread.currentThread().interrupt(); throw unavailable(); }
        catch(Exception e) { throw unavailable(); }
    }
    private HttpResponse<String> call(String method,String path,Object body) {
        var builder=HttpRequest.newBuilder(URI.create(base+"/admin/realms/"+enc(realm)+path))
            .timeout(Duration.ofSeconds(15)).header("Authorization","Bearer "+token()).header("Accept","application/json");
        if(body!=null) builder.header("Content-Type","application/json");
        return send(builder.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build());
    }
    private static ApiException unavailable() { return new ApiException(503,"KEYCLOAK_UNAVAILABLE","Account service is temporarily unavailable."); }
    public JsonNode find(String username) {
        var r=call("GET","/users?exact=true&username="+enc(username),null);
        if(r.statusCode()!=200) throw unavailable();
        var users=json.readTree(r.body());
        if(!users.isArray() || users.size()>1) throw unavailable();
        return users.isEmpty()?null:users.get(0);
    }
    public String existing(String username,String email) {
        var user=find(username);
        if(user==null || !email.equalsIgnoreCase(user.path("email").asString()))
            throw new ApiException(404,"KEYCLOAK_USER_NOT_FOUND","The existing account could not be verified.");
        String id=user.path("id").asString();
        if(id==null||id.isBlank()) throw unavailable();
        return id;
    }
    public String create(String username,String email,String name,String password,UUID operation) {
        var existing=call("GET","/users?exact=true&email="+enc(email),null);
        if(existing.statusCode()!=200) throw unavailable();
        var matches=json.readTree(existing.body());
        if(!matches.isArray()) throw unavailable();
        if(!matches.isEmpty()) throw new ApiException(409,"IDENTITY_CONFLICT","Username or email already exists.");
        int lastSpace=name.lastIndexOf(' ');
        String first=lastSpace>0?name.substring(0,lastSpace).trim():name;
        String last=lastSpace>0?name.substring(lastSpace+1).trim():name;
        var body=Map.of("username",username,"email",email,"firstName",first,"lastName",last,"enabled",true,
            "attributes",Map.of("investitrackOperation",List.of(operation.toString())),
            "requiredActions",List.of("UPDATE_PASSWORD"),
            "credentials",List.of(Map.of("type","password","value",password,"temporary",true)));
        var r=call("POST","/users",body);
        if(r.statusCode()==409) throw new ApiException(409,"IDENTITY_CONFLICT","Username or email already exists.");
        if(r.statusCode()==400) throw new ApiException(422,"KEYCLOAK_INVALID_USER","Account data or password does not meet the identity provider policy.");
        if(r.statusCode()!=201) throw unavailable();
        String location=r.headers().firstValue("Location").orElse("");
        String id=location.substring(location.lastIndexOf('/')+1);
        if(id.isBlank() || !id.matches("[A-Za-z0-9-]{1,255}")) throw unavailable();
        var verification=call("GET","/users/"+enc(id),null);
        if(verification.statusCode()!=200) throw unavailable();
        var marker=json.readTree(verification.body()).path("attributes").path("investitrackOperation");
        if(!marker.isArray()||marker.size()!=1||!operation.toString().equals(marker.get(0).asString())) {
            // This ID came from the successful create response, not a user lookup.
            try { call("DELETE","/users/"+enc(id),null); } catch(RuntimeException ignored) { }
            throw unavailable();
        }
        return id;
    }
    /** The gateway checks realm roles in tokens; Identity still owns application permissions. */
    public void assignRole(String userId,String role) {
        if(!userId.matches("[A-Za-z0-9-]{1,255}") || !role.matches("[A-Z_]{1,50}")) throw unavailable();
        var definition=call("GET","/users/"+enc(userId)+"/role-mappings/realm/available",null);
        if(definition.statusCode()!=200) throw unavailable();
        var available=json.readTree(definition.body());
        if(!available.isArray()) throw unavailable();
        JsonNode roleObject=null;
        for(var candidate:available) if(role.equals(candidate.path("name").asString())) { roleObject=candidate; break; }
        if(roleObject==null || roleObject.path("id").asString().isBlank()) throw unavailable();
        var mapping=Map.of("id",roleObject.path("id").asString(),"name",role);
        int status=call("POST","/users/"+enc(userId)+"/role-mappings/realm",List.of(mapping)).statusCode();
        if(status!=204) throw unavailable();
    }
    public void setEnabled(String userId, boolean enabled) {
        if(!userId.matches("[A-Za-z0-9-]{1,255}")) throw unavailable();
        String path="/users/"+enc(userId);
        var current=call("GET",path,null);
        if(current.statusCode()!=200) throw unavailable();
        var representation=json.readTree(current.body());
        if(!(representation instanceof tools.jackson.databind.node.ObjectNode user) || !userId.equals(user.path("id").asString())) throw unavailable();
        user.put("enabled",enabled);
        if(call("PUT",path,user).statusCode()!=204) throw unavailable();
        // Invalidate sessions and refresh tokens; already-issued JWTs can remain valid until expiry.
        if(!enabled) logout(userId);
    }
    public void logout(String userId) {
        if(!userId.matches("[A-Za-z0-9-]{1,255}")) throw unavailable();
        if(call("POST","/users/"+enc(userId)+"/logout",null).statusCode()!=204) throw unavailable();
    }
    public void resetPassword(String userId, String password) {
        if(!userId.matches("[A-Za-z0-9-]{1,255}")) throw unavailable();
        int status=call("PUT","/users/"+enc(userId)+"/reset-password",Map.of("type","password","value",password,"temporary",true)).statusCode();
        if(status==400) throw new ApiException(422,"KEYCLOAK_INVALID_PASSWORD","Password does not meet the identity provider policy.");
        if(status!=204) throw unavailable();
        logout(userId);
    }
    /** Only remove a user carrying our unique operation marker; never an existing account. */
    public void compensate(String username,UUID operation) {
        var u=find(username); if(u==null) return;
        String id=u.path("id").asString();
        if(id==null||!id.matches("[A-Za-z0-9-]{1,255}")) throw unavailable();
        var detail=call("GET","/users/"+enc(id),null);
        if(detail.statusCode()==404) return;
        if(detail.statusCode()!=200) throw unavailable();
        u=json.readTree(detail.body());
        var marker=u.path("attributes").path("investitrackOperation");
        if(!marker.isArray() || marker.size()!=1 || !operation.toString().equals(marker.get(0).asString())) return;
        if(!id.equals(u.path("id").asString())) throw unavailable();
        int status=call("DELETE","/users/"+enc(id),null).statusCode();
        if(status!=204&&status!=404) throw unavailable();
    }
}
