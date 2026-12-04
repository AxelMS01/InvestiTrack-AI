package com.example.aiservice.client;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class DocumentServiceTokenProviderTests {
    @Test
    void cachesShortLivedIndexTokensAndExchangesUserTokensForSourceValidation() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        String tokenUri = "http://keycloak.test/realms/investitrack/protocol/openid-connect/token";
        DocumentServiceTokenProvider tokens = new DocumentServiceTokenProvider(
                builder.build(), tokenUri, "ai-service", "test-only-secret",
                "document-service", "document:index", "document:source");

        server.expect(requestTo(tokenUri))
                .andExpect(content().formDataContains(Map.of(
                        "grant_type", "client_credentials",
                        "scope", "document:index ai:workload")))
                .andRespond(withSuccess(
                        "{\"access_token\":\"index-token\",\"expires_in\":300}",
                        MediaType.APPLICATION_JSON));

        server.expect(requestTo(tokenUri))
                .andExpect(content().formDataContains(Map.of(
                        "grant_type", "urn:ietf:params:oauth:grant-type:token-exchange",
                        "subject_token", "user-access-token",
                        "audience", "document-service",
                        "scope", "document:source")))
                .andRespond(withSuccess(
                        "{\"access_token\":\"delegated-token\",\"expires_in\":60}",
                        MediaType.APPLICATION_JSON));

        assertEquals("index-token", tokens.indexingToken());
        assertEquals("index-token", tokens.indexingToken());
        assertEquals("delegated-token", tokens.delegatedSourceToken("Bearer user-access-token"));

        server.verify();
    }
}
