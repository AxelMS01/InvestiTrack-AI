package com.example.aiservice.api;

import com.example.aiservice.client.DocumentServiceClient;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.List;
import java.util.Map;
import java.util.UUID;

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
    void returnsAuthorizedSourcesAndRetrievedProjectAndProposalContext() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        ChatClient chat = mock(ChatClient.class, RETURNS_DEEP_STUBS);
        DocumentServiceClient documents = mock(DocumentServiceClient.class);
        UUID conversationId = UUID.randomUUID();
        UUID documentId = UUID.randomUUID();
        String projectId = UUID.randomUUID().toString();
        String proposalId = UUID.randomUUID().toString();

        when(jdbc.queryForList(anyString(), any(Object[].class)))
                .thenReturn(List.of(Map.of("id", conversationId)));
        when(chat.prompt().toolContext(anyMap())
                .advisors(any(java.util.function.Consumer.class))
                .user(anyString()).call().content())
                .thenReturn("Answer from authorized context");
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

        ConversationController controller = new ConversationController(jdbc, chat, documents);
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
        assertFalse(sources.isEmpty());
        assertEquals(documentId.toString(), ((Map<?, ?>) sources.getFirst()).get("documentId"));
    }
}
