package com.example.aiservice.client;

import java.util.Map;
import java.util.UUID;
import java.util.Collection;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.beans.factory.annotation.Autowired;

/** Resolve the application identity from Identity using the caller's signed token. */
@Component
public class IdentityServiceClient {
    private final RestClient client;

    @Autowired
    public IdentityServiceClient(@Value("${services.identity.url}") String baseUrl) {
        this.client = RestClient.builder().baseUrl(baseUrl).build();
    }

    IdentityServiceClient(RestClient client) {
        this.client = client;
    }

    public String applicationId(String callerToken) {
        Map<String, Object> profile = client.get().uri("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + callerToken)
                .retrieve().body(new ParameterizedTypeReference<>() {});
        if (profile == null || profile.get("id") == null)
            throw new IllegalStateException("Identity did not return an active application profile.");
        if (!"ACTIVE".equals(profile.get("status")) || !(profile.get("roles") instanceof Collection<?> roles)
                || roles.stream().noneMatch(role -> Set.of("RESEARCHER", "STUDENT", "COORDINATOR", "EVALUATOR").contains(role)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "AI access is not allowed for this account.");
        return UUID.fromString(profile.get("id").toString()).toString();
    }
}
