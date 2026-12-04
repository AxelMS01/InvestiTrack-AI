package com.example.aiservice.client;

import com.example.aiservice.config.RestClientConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Component
public class ProposalServiceClient {
    private final RestClient client;

    public ProposalServiceClient(RestClientConfig config, @Value("${services.proposal.url}") String baseUrl) {
        this.client = config.investiTrackRestClientBuilder().baseUrl(baseUrl).build();
    }

    public Map<String, Object> getProposal(String id) {
        return client.get().uri("/api/v1/proposals/{id}", id)
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> listProposals() {
        return client.get().uri("/api/v1/proposals?limit=25")
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }
}
