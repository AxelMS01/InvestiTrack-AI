package com.example.aiservice.client;

import com.example.aiservice.config.RestClientConfig;
import com.example.aiservice.config.CallerToolContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.Objects;

@Component
public class DocumentServiceClient {
    private final RestClient client;
    private final RestClient indexingClient;
    private final DocumentServiceTokenProvider tokens;
    private final String baseUrl;

    @Autowired
    public DocumentServiceClient(RestClientConfig config,
                                 DocumentServiceTokenProvider tokens,
                                 @Value("${services.document.url}") String baseUrl) {
        this(
                config.investiTrackRestClientBuilder().baseUrl(baseUrl).build(),
                config.workloadRestClientBuilder(tokens::indexingToken).baseUrl(baseUrl).build(),
                tokens,
                baseUrl);
    }

    DocumentServiceClient(RestClient client, RestClient indexingClient, DocumentServiceTokenProvider tokens,
                          String baseUrl) {
        this.client = client;
        this.indexingClient = indexingClient;
        this.tokens = tokens;
        this.baseUrl = baseUrl;
    }

    public Map<String, Object> listDocuments(String projectId, String proposalId) {
        return client.get().uri(uri -> {
            uri.path("/api/v1/documents");
            if (projectId != null && !projectId.isBlank()) uri.queryParam("projectId", projectId);
            if (proposalId != null && !proposalId.isBlank()) uri.queryParam("proposalId", proposalId);
            uri.queryParam("limit", 25);
            return uri.build();
        }).retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> getDocument(String id) {
        return client.get().uri("/api/v1/documents/{id}", id)
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> getDocument(String id, String callerAccessToken) {
        RestClient callerClient = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + callerAccessToken)
                .build();
        return callerClient.get().uri("/api/v1/documents/{id}", id)
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> documentTypes() {
        return client.get().uri("/api/v1/reference/document-types")
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public Map<String, Object> workerIndexingContent(String documentId, int version, String cursor) {
        return indexingClient.get().uri(uri -> {
            uri.path("/internal/v1/documents/{id}/indexing-content").queryParam("documentVersion", version);
            if (cursor != null) uri.queryParam("cursor", cursor);
            return uri.build(documentId);
        }).retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public void reportIndexing(String documentId, Map<String, Object> result) {
        indexingClient.post().uri("/internal/v1/documents/{id}/indexing-status", documentId)
                .body(result).retrieve().toBodilessEntity();
    }

    public Map<String, Object> getIndexingContent(String documentId, int documentVersion, String cursor) {
        CallerToolContext.DocumentAccess expected = CallerToolContext.document(documentId, documentVersion);
        String callerAuthorization = CallerToolContext.authorization();
        String subjectId = CallerToolContext.subjectId();
        Map<String, Object> metadata = getDocument(documentId);
        requireCurrent(metadata, documentVersion, expected.accessVersion());
        requireSourceAccess(callerAuthorization, subjectId, documentId, expected);

        Map<String, Object> content = indexingClient.get().uri(uri -> {
            uri.path("/internal/v1/documents/{id}/indexing-content").queryParam("documentVersion", documentVersion);
            if (cursor != null && !cursor.isBlank()) uri.queryParam("cursor", cursor);
            return uri.build(documentId);
        }).retrieve().body(new ParameterizedTypeReference<>() {});
        if (content == null
                || number(content.get("documentVersion")) == null
                || number(content.get("documentVersion")) != documentVersion
                || number(content.get("accessVersion")) == null
                || number(content.get("accessVersion")) != expected.accessVersion()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Document content changed during retrieval.");
        }

        Map<String, Object> latest = getDocument(documentId);
        requireCurrent(latest, documentVersion, expected.accessVersion());
        requireSourceAccess(callerAuthorization, subjectId, documentId, expected);
        CallerToolContext.markRetrieved(documentId);
        return content;
    }

    public boolean sourceAllowed(String callerAccessToken, String subjectId, String documentId,
                                 int documentVersion, long accessVersion) {
        String token = tokens.delegatedSourceToken(callerAccessToken);
        RestClient sourceClient = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .defaultHeader("X-Delegated-Authorization", callerAccessToken.startsWith("Bearer ")
                        ? callerAccessToken : "Bearer " + callerAccessToken)
                .build();
        Map<String, Object> response = sourceClient.post()
                .uri("/internal/v1/documents/{id}/source-validation", documentId)
                .body(Map.of(
                        "subjectId", subjectId,
                        "documentVersion", documentVersion,
                        "expectedAccessVersion", accessVersion))
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        if (response == null
                || number(response.get("documentVersion")) == null
                || number(response.get("documentVersion")) != documentVersion
                || number(response.get("accessVersion")) == null
                || number(response.get("accessVersion")) != accessVersion
                || !Objects.equals(response.get("documentId"), documentId)
                || !(response.get("allowed") instanceof Boolean allowed)) {
            throw new IllegalStateException("Document service returned an invalid source-validation response.");
        }
        return allowed;
    }

    private void requireSourceAccess(String callerAuthorization, String subjectId, String documentId,
                                     CallerToolContext.DocumentAccess expected) {
        if (!sourceAllowed(callerAuthorization, subjectId, documentId,
                expected.documentVersion(), expected.accessVersion())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Current document source access was denied.");
        }
    }

    static void requireCurrent(Map<String, Object> metadata, int version, long accessVersion) {
        if (!"AVAILABLE".equals(metadata.get("status"))
                || !Objects.equals(number(metadata.get("documentVersion")), (long) version)
                || !Objects.equals(number(metadata.get("accessVersion")), accessVersion)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The document is no longer available at the authorized version.");
        }
    }

    private static Long number(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }
}
