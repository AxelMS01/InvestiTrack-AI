package com.example.reportservice.infrastructure;

import com.example.reportservice.api.ApiException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.*;

class WorkloadTokensTests {
    private HttpServer server;

    @AfterEach void stop() { if (server != null) server.stop(0); }

    private String endpoint(int status, String response, AtomicInteger requests,
                            AtomicReference<String> grant, AtomicReference<String> authorization) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/token", exchange -> {
            requests.incrementAndGet();
            grant.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] body = response.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) { out.write(body); }
        });
        server.start();
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/token";
    }

    @Test void usesClientCredentialsAndCachesOnlySuccessfulTokens() throws Exception {
        var requests = new AtomicInteger();
        var grant = new AtomicReference<String>();
        var authorization = new AtomicReference<String>();
        var uri = endpoint(200, "{\"access_token\":\"synthetic-token\",\"expires_in\":60}", requests, grant, authorization);
        var tokens = new WorkloadTokens(new ObjectMapper(), uri, "synthetic-secret");

        assertThat(tokens.accessToken()).isEqualTo("synthetic-token");
        assertThat(tokens.accessToken()).isEqualTo("synthetic-token");
        assertThat(requests.get()).isEqualTo(1);
        assertThat(grant.get()).isEqualTo("grant_type=client_credentials");
        assertThat(authorization.get()).startsWith("Basic ");
    }

    @Test void unsuccessfulTokenRequestFailsClosedAndIsNotCached() throws Exception {
        var requests = new AtomicInteger();
        var uri = endpoint(503, "{}", requests, new AtomicReference<>(), new AtomicReference<>());
        var tokens = new WorkloadTokens(new ObjectMapper(), uri, "synthetic-secret");

        assertThatThrownBy(tokens::accessToken).isInstanceOf(ApiException.class);
        assertThatThrownBy(tokens::accessToken).isInstanceOf(ApiException.class);
        assertThat(requests.get()).isEqualTo(2);
    }
}
