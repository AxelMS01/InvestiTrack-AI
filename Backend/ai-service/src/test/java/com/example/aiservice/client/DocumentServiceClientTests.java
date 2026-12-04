package com.example.aiservice.client;

import com.example.aiservice.config.CallerToolContext;
import com.example.aiservice.config.RestClientConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class DocumentServiceClientTests {
    @Test
    void acceptsMatchingNumericVersionsAndRejectsStaleAccess() {
        Map<String, Object> metadata = Map.of("status", "AVAILABLE", "documentVersion", 2, "accessVersion", 4);
        assertDoesNotThrow(() -> DocumentServiceClient.requireCurrent(metadata, 2, 4L));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> DocumentServiceClient.requireCurrent(metadata, 2, 5L));
    }
    @AfterEach
    void clearRequestContext() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void refusesDocumentsOutsideTheExplicitQuestionScope() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer caller-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        RestClientConfig config = new RestClientConfig();
        DocumentServiceClient client = new DocumentServiceClient(
                config.investiTrackRestClientBuilder().baseUrl("http://document.test").build(),
                config.workloadRestClientBuilder("workload-token").baseUrl("http://document.test").build(),
                new DocumentServiceTokenProvider(RestClient.create(), "http://keycloak.test/token",
                        "ai-service", "secret", "document-service", "document:index", "document:source"),
                "http://document.test");
        ToolContext toolContext = new ToolContext(Map.of(
                CallerToolContext.AUTHORIZATION, "caller-token",
                CallerToolContext.SUBJECT_ID, "user-1",
                CallerToolContext.AUTHORIZED_DOCUMENTS, Map.of()));

        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> CallerToolContext.with(toolContext, () -> client.getIndexingContent("doc-1", 2, null)));
    }

    @Test
    void refusesUnavailableContentBeforeUsingTheWorkloadToken() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer caller-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        RestClientConfig config = new RestClientConfig();
        RestClient.Builder userBuilder = config.investiTrackRestClientBuilder().baseUrl("http://document.test");
        RestClient.Builder workloadBuilder = config.workloadRestClientBuilder("workload-token")
                .baseUrl("http://document.test");
        MockRestServiceServer userServer = MockRestServiceServer.bindTo(userBuilder).build();
        MockRestServiceServer workloadServer = MockRestServiceServer.bindTo(workloadBuilder).build();
        userServer.expect(requestTo("http://document.test/api/v1/documents/doc-1"))
                .andExpect(header("Authorization", "Bearer caller-token"))
                .andRespond(withSuccess(
                        "{\"id\":\"doc-1\",\"status\":\"QUARANTINED\",\"documentVersion\":2,\"accessVersion\":4}",
                        org.springframework.http.MediaType.APPLICATION_JSON));

        DocumentServiceClient client = new DocumentServiceClient(
                userBuilder.build(), workloadBuilder.build(),
                new DocumentServiceTokenProvider(RestClient.create(), "http://keycloak.test/token",
                        "ai-service", "secret", "document-service", "document:index", "document:source"),
                "http://document.test");
        ToolContext toolContext = new ToolContext(Map.of(
                CallerToolContext.AUTHORIZATION, "caller-token",
                CallerToolContext.SUBJECT_ID, "user-1",
                CallerToolContext.AUTHORIZED_DOCUMENTS, Map.of(
                        "doc-1", Map.of("documentVersion", 2, "accessVersion", 4L))));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> CallerToolContext.with(toolContext, () -> client.getIndexingContent("doc-1", 2, null)));

        userServer.verify();
        workloadServer.verify();
    }
}
