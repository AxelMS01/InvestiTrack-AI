package com.example.aiservice.client;

import com.example.aiservice.config.RestClientConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

@Component
public class ReportServiceClient {
    private final RestClient client;

    public ReportServiceClient(RestClientConfig config, @Value("${services.report.url}") String baseUrl) {
        this.client = config.investiTrackRestClientBuilder().baseUrl(baseUrl).build();
    }

    public Map<String, Object> getDeadlines(String projectId) {
        String path = projectId == null || projectId.isBlank()
                ? "/api/v1/deadlines"
                : "/api/v1/projects/{projectId}/deadlines";
        return projectId == null || projectId.isBlank()
                ? client.get().uri(path).retrieve().body(new ParameterizedTypeReference<>() {})
                : client.get().uri(path, projectId).retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> createProjectDeadlinesReport(String projectId) {
        return client.post().uri("/api/v1/report-jobs")
                .body(Map.of("reportCode", "PROJECT_DEADLINES", "format", "CSV",
                        "parameters", Map.of("projectIds", List.of(projectId))))
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }
}
