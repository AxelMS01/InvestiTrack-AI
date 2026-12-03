package com.example.aiservice.client;

import com.example.aiservice.config.RestClientConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

/**
 * HTTP client for InvestiTrack project-service (/api/v1).
 * Uses token propagation from RestClientConfig so the agent only sees
 * projects, milestones and activities authorized for the caller.
 */
@Component
public class ProjectServiceClient {

    private final RestClient client;

    public ProjectServiceClient(RestClientConfig config,
                                @Value("${services.project.url}") String baseUrl) {
        this.client = config.investiTrackRestClientBuilder()
                .baseUrl(baseUrl)
                .build();
    }

    /** List all projects visible to the caller. Optionally filter by area or status. */
    public Map<String, Object> listProjects(String status, String researchArea) {
        return client.get()
                .uri(ub -> {
                    ub.path("/api/v1/projects");
                    if (status != null && !status.isBlank()) ub.queryParam("status", status);
                    if (researchArea != null && !researchArea.isBlank()) ub.queryParam("researchArea", researchArea);
                    ub.queryParam("limit", 50);
                    return ub.build();
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get full detail for a single project by UUID. */
    public Map<String, Object> getProject(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get milestones for a project. */
    public Map<String, Object> getMilestones(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/milestones", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get activities for a project. */
    public Map<String, Object> getActivities(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/activities", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get calculated progress for a project. */
    public Map<String, Object> getProgress(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/progress", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get the final report submission for a project. */
    public Map<String, Object> getFinalReport(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/final-report", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get publications linked to a project. */
    public Map<String, Object> getPublications(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/publications", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** Get members of a project. */
    public Map<String, Object> getMembers(String projectId) {
        return client.get()
                .uri("/api/v1/projects/{id}/members", projectId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> getAccessContext(String projectId, String subjectId) {
        return client.get()
                .uri(uri -> uri.path("/internal/v1/projects/{projectId}/access-context")
                        .queryParam("subjectId", subjectId).build(projectId))
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }
}
