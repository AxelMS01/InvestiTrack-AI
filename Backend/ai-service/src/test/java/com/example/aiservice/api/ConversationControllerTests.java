package com.example.aiservice.api;

import com.example.aiservice.client.DocumentServiceClient;
import com.example.aiservice.client.IdentityServiceClient;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.UUID;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ConversationControllerTests {
    @Test
    void hidesHistoricalAnswerWhenDocumentAccessWasRevoked() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        ChatClient chat = mock(ChatClient.class);
        DocumentServiceClient documents = mock(DocumentServiceClient.class);
        IdentityServiceClient identities = mock(IdentityServiceClient.class);
        UUID conversation = UUID.randomUUID(), message = UUID.randomUUID(), document = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            if (sql.contains("from ai_conversations")) return List.of(Map.of("id", conversation));
            if (sql.contains("from ai_messages")) return List.of(new HashMap<>(Map.of(
                    "id", message, "role", "assistant", "content", "synthetic protected content")));
            if (sql.contains("from ai_source_references")) return List.of(Map.of(
                    "documentId", document.toString(), "version", 1));
            return List.of();
        });
        when(identities.applicationId("caller-token")).thenReturn("user-1");
        when(documents.getDocument(document.toString(), "caller-token"))
                .thenReturn(Map.of("status", "DELETED", "documentVersion", 1));
        Jwt jwt = Jwt.withTokenValue("caller-token").header("alg", "none").subject("owner-1").build();
        var controller = new ConversationController(jdbc, chat, documents, identities);
        @SuppressWarnings("unchecked")
        var result = (List<Map<String, Object>>) controller.messages(jwt, conversation).get("items");
        assertEquals("La respuesta se ocultó porque el acceso a una de sus fuentes cambió.", result.getFirst().get("content"));
        assertEquals(List.of(), result.getFirst().get("sources"));
    }
    @Test
    void reportsProviderQuotaAndOutagesWithoutExposingProviderDetails() {
        assertEquals(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                ConversationController.providerStatus(new RuntimeException(
                        new com.google.genai.errors.ClientException(429, "RESOURCE_EXHAUSTED", "synthetic"))));
        assertEquals(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                ConversationController.providerStatus(new com.google.genai.errors.ServerException(503, "UNAVAILABLE", "synthetic")));
        assertEquals(org.springframework.http.HttpStatus.BAD_GATEWAY,
                ConversationController.providerStatus(new IllegalStateException("synthetic")));
    }
    @Test
    void doesNotCiteDocumentsWhoseContentWasNotRetrieved() {
        verifySources(false);
    }

    @Test
    void citesAuthorizedDocumentAfterItsContentIsRetrieved() {
        verifySources(true);
    }

    @SuppressWarnings("unchecked")
    private void verifySources(boolean retrieve) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        ChatClient chat = mock(ChatClient.class, RETURNS_DEEP_STUBS);
        DocumentServiceClient documents = mock(DocumentServiceClient.class);
        UUID conversationId = UUID.randomUUID();
        UUID documentId = UUID.randomUUID();
        String projectId = UUID.randomUUID().toString();
        String proposalId = UUID.randomUUID().toString();

        when(jdbc.queryForList(anyString(), any(Object[].class)))
                .thenAnswer(invocation -> {
                    String sql=invocation.getArgument(0);
                    if (sql.contains("ai_document_chunks")) return retrieve
                            ? List.of(Map.of("content", "Synthetic evidence LUCERO-792", "page", 2)) : List.of();
                    if (sql.contains("ai_conversations")) return List.of(Map.of("id", conversationId));
                    return List.of();
                });
        AtomicReference<Map<String, Object>> context = new AtomicReference<>();
        var prompt = chat.prompt().toolContext(anyMap());
        when(chat.prompt().toolContext(anyMap())).thenAnswer(invocation -> {
            context.set(invocation.getArgument(0));
            return prompt;
        });
        when(prompt
                .messages(any(java.util.List.class))
                .user(anyString()).call().content())
                .thenAnswer(invocation -> {
                    if (retrieve) ((Set<String>) context.get().get("retrievedDocuments")).add(documentId.toString());
                    return "Answer from authorized context";
                });
        when(documents.listDocuments(null, null)).thenReturn(Map.of("items", List.of(Map.of(
                "id", documentId.toString(),
                "status", "AVAILABLE",
                "documentVersion", 2,
                "accessVersion", 5L,
                "logicalName", "Research evidence",
                "context", Map.of("projectId", projectId, "proposalId", proposalId)))));
        when(documents.sourceAllowed("caller-token", "user-1", documentId.toString(), 2, 5L))
                .thenReturn(true);
        when(documents.getDocument(documentId.toString(), "caller-token"))
                .thenReturn(Map.of("status", "AVAILABLE", "documentVersion", 2, "accessVersion", 5L));

        IdentityServiceClient identities = mock(IdentityServiceClient.class);
        when(identities.applicationId("caller-token")).thenReturn("user-1");
        ConversationController controller = new ConversationController(jdbc, chat, documents, identities);
        Jwt jwt = Jwt.withTokenValue("caller-token")
                .header("alg", "none")
                .subject("owner-1")
                .claim("user_id", "user-1")
                .build();

        Map<String, Object> result = controller.ask(jwt, conversationId,
                new ConversationController.Question("Summarize this evidence", null, null));

        assertEquals("Answer from authorized context", result.get("text"));
        assertEquals(List.of(projectId), result.get("projectIds"));
        assertEquals(List.of(proposalId), result.get("proposalIds"));
        List<?> sources = (List<?>) result.get("sources");
        // A document appearing in the catalogue is not evidence that its content was retrieved.
        if (retrieve) {
            assertEquals(documentId.toString(), ((Map<?, ?>) sources.getFirst()).get("documentId"));
            assertEquals("Synthetic evidence LUCERO-792", ((Map<?, ?>) sources.getFirst()).get("excerpt"));
            assertEquals(2, ((Map<?, ?>) sources.getFirst()).get("page"));
        }
        else assertEquals(List.of(), sources);
    }
}
