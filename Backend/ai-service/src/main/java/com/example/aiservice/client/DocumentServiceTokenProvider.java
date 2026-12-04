package com.example.aiservice.client;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.Map;

@Component
public class DocumentServiceTokenProvider {
    private final RestClient client;
    private final String tokenUri;
    private final String clientId;
    private final String clientSecret;
    private final String audience;
    private final String indexScope;
    private final String sourceScope;
    private CachedToken indexingToken;

    @Autowired
    public DocumentServiceTokenProvider(
            @Value("${services.document.oauth2.token-uri}") String tokenUri,
            @Value("${services.document.oauth2.client-id}") String clientId,
            @Value("${services.document.oauth2.client-secret:}") String clientSecret,
            @Value("${services.document.oauth2.audience}") String audience,
            @Value("${services.document.oauth2.index-scope}") String indexScope,
            @Value("${services.document.oauth2.source-scope}") String sourceScope) {
        this(RestClient.create(), tokenUri, clientId, clientSecret, audience, indexScope, sourceScope);
    }

    DocumentServiceTokenProvider(
            RestClient client,
            String tokenUri,
            String clientId,
            String clientSecret,
            String audience,
            String indexScope,
            String sourceScope) {
        this.client = client;
        this.tokenUri = tokenUri;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.audience = audience;
        this.indexScope = indexScope;
        this.sourceScope = sourceScope;
    }

    public synchronized String indexingToken() {
        if (indexingToken != null && indexingToken.refreshAt().isAfter(Instant.now())) {
            return indexingToken.value();
        }
        Map<String, Object> response = token(Map.of(
                "grant_type", "client_credentials",
                "scope", indexScope + " ai:workload"));
        indexingToken = cached(response);
        return indexingToken.value();
    }

    public String delegatedSourceToken(String userAccessToken) {
        if (userAccessToken == null || userAccessToken.isBlank()) {
            throw new IllegalStateException("A caller access token is required for document source validation.");
        }
        String subjectToken = userAccessToken.startsWith("Bearer ")
                ? userAccessToken.substring("Bearer ".length())
                : userAccessToken;
        Map<String, Object> response = token(Map.of(
                "grant_type", "urn:ietf:params:oauth:grant-type:token-exchange",
                "subject_token", subjectToken,
                "subject_token_type", "urn:ietf:params:oauth:token-type:access_token",
                "requested_token_type", "urn:ietf:params:oauth:token-type:access_token",
                "audience", audience,
                "scope", sourceScope));
        return accessToken(response);
    }

    private Map<String, Object> token(Map<String, String> values) {
        if (clientId == null || clientId.isBlank() || clientSecret == null || clientSecret.isBlank()) {
            throw new IllegalStateException("Configure the ai-service client credentials in the local secret store.");
        }
        var form = new LinkedMultiValueMap<String, String>();
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        values.forEach(form::add);
        Map<String, Object> response = client.post()
                .uri(tokenUri)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(new ParameterizedTypeReference<>() { });
        if (response == null) throw new IllegalStateException("Keycloak returned an empty workload-token response.");
        return response;
    }

    private CachedToken cached(Map<String, Object> response) {
        String value = accessToken(response);
        Object rawExpiry = response.get("expires_in");
        if (!(rawExpiry instanceof Number expiry) || expiry.longValue() <= 0) {
            throw new IllegalStateException("Keycloak returned a token without a valid expires_in value.");
        }
        long seconds = expiry.longValue();
        return new CachedToken(value, Instant.now().plusSeconds(Math.max(0, seconds - 30)));
    }

    private String accessToken(Map<String, Object> response) {
        Object token = response.get("access_token");
        if (!(token instanceof String value) || value.isBlank()) {
            throw new IllegalStateException("Keycloak did not return an access token.");
        }
        return value;
    }

    private record CachedToken(String value, Instant refreshAt) { }
}
