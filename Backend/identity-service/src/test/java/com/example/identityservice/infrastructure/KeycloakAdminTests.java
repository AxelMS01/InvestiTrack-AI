package com.example.identityservice.infrastructure;

import com.example.identityservice.api.ApiException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import tools.jackson.databind.json.JsonMapper;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.*;
import static org.assertj.core.api.Assertions.*;

class KeycloakAdminTests {
    HttpServer server;
    KeycloakAdmin client;
    AtomicReference<String> posted=new AtomicReference<>();
    AtomicReference<String> response=new AtomicReference<>("[]");
    AtomicInteger status=new AtomicInteger(201), deletes=new AtomicInteger();
    AtomicReference<String> updated=new AtomicReference<>(), reset=new AtomicReference<>();
    AtomicInteger logouts=new AtomicInteger();
    @BeforeEach void setup() throws Exception {
        server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/realms/investitrack/protocol/openid-connect/token", exchange -> {
            var bytes="{\"access_token\":\"test-token\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200,bytes.length); try(var out=exchange.getResponseBody()) { out.write(bytes); }
        });
        server.createContext("/admin/realms/investitrack/users", exchange -> {
            if(exchange.getRequestURI().getPath().endsWith("/logout")) {
                logouts.incrementAndGet(); exchange.sendResponseHeaders(204,-1);
            } else if(exchange.getRequestURI().getPath().endsWith("/reset-password")) {
                reset.set(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8)); exchange.sendResponseHeaders(204,-1);
            } else if(exchange.getRequestMethod().equals("PUT") && exchange.getRequestURI().getPath().endsWith("/keycloak-id")) {
                updated.set(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8)); exchange.sendResponseHeaders(204,-1);
            } else if(exchange.getRequestURI().getPath().endsWith("/role-mappings/realm/available")) {
                var bytes="[{\"id\":\"role-id\",\"name\":\"RESEARCHER\"}]".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200,bytes.length); exchange.getResponseBody().write(bytes);
            } else if(exchange.getRequestURI().getPath().endsWith("/role-mappings/realm")) {
                exchange.sendResponseHeaders(204,-1);
            } else if(exchange.getRequestMethod().equals("POST")) {
                posted.set(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
                exchange.getResponseHeaders().set("Location","http://localhost/admin/realms/investitrack/users/keycloak-id");
                exchange.sendResponseHeaders(status.get(),-1);
            } else if(exchange.getRequestMethod().equals("DELETE")) {
                deletes.incrementAndGet(); exchange.sendResponseHeaders(204,-1);
            } else if(exchange.getRequestURI().getPath().endsWith("/keycloak-id")) {
                var list=JsonMapper.builder().build().readTree(response.get());
                var mapper=JsonMapper.builder().build();
                var body=list.isEmpty()?mapper.writeValueAsString(java.util.Map.of("id","keycloak-id","attributes",mapper.readTree(posted.get()).path("attributes"))):list.get(0).toString();
                var bytes=body.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200,bytes.length); exchange.getResponseBody().write(bytes);
            } else {
                var bytes=response.get().getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200,bytes.length); exchange.getResponseBody().write(bytes);
            }
            exchange.close();
        });
        server.start();
        client=new KeycloakAdmin(JsonMapper.builder().build(),"http://127.0.0.1:"+server.getAddress().getPort(),"investitrack","client","secret");
    }
    @AfterEach void stop() { server.stop(0); }
    @Test void createsTemporaryPasswordAndOperationMarker() {
        UUID operation=UUID.randomUUID();
        assertThat(client.create("researcher","user@example.org","User","temporary123",operation)).isEqualTo("keycloak-id");
        var body=JsonMapper.builder().build().readTree(posted.get());
        assertThat(body.path("credentials").get(0).path("temporary").asBoolean()).isTrue();
        assertThat(body.path("requiredActions").get(0).asString()).isEqualTo("UPDATE_PASSWORD");
        assertThat(body.path("attributes").path("investitrackOperation").get(0).asString()).isEqualTo(operation.toString());
        client.assignRole("keycloak-id","RESEARCHER");
    }
    @Test void conflictsAreSanitizedAndCompensationRequiresMatchingMarker() {
        status.set(409);
        assertThatThrownBy(()->client.create("name","user@example.org","User","temporary123",UUID.randomUUID()))
            .isInstanceOfSatisfying(ApiException.class,e->assertThat(e.code).isEqualTo("IDENTITY_CONFLICT"));
        UUID id=UUID.randomUUID();
        response.set("[{\"id\":\"keycloak-id\",\"attributes\":{\"investitrackOperation\":[\""+id+"\"]}}]");
        client.compensate("name",UUID.randomUUID()); assertThat(deletes.get()).isZero();
        client.compensate("name",id); assertThat(deletes.get()).isEqualTo(1);
    }
    @Test void disableAndPasswordResetInvalidateSessions() {
        response.set("[{\"id\":\"keycloak-id\",\"enabled\":true}]");
        client.setEnabled("keycloak-id",false);
        assertThat(JsonMapper.builder().build().readTree(updated.get()).path("enabled").asBoolean()).isFalse();
        assertThat(logouts.get()).isEqualTo(1);
        client.resetPassword("keycloak-id","temporary123");
        var body=JsonMapper.builder().build().readTree(reset.get());
        assertThat(body.path("temporary").asBoolean()).isTrue();
        assertThat(logouts.get()).isEqualTo(2);
    }
}
