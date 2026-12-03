package com.example.aiservice.api;

import com.example.aiservice.client.DocumentServiceClient;
import com.example.aiservice.config.CallerToolContext;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClientResponseException;
import reactor.core.publisher.Flux;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/ai")
public class ConversationController {
    private final JdbcTemplate jdbc;
    private final ChatClient chat;
    private final DocumentServiceClient documents;
    @Value("${spring.ai.google.genai.chat.model}")
    private String model;

    public ConversationController(JdbcTemplate jdbc, ChatClient chat, DocumentServiceClient documents) {
        this.jdbc = jdbc;
        this.chat = chat;
        this.documents = documents;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP", "provider", "Gemini", "model", model,
                "baseUrl", "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent");
    }

    @GetMapping("/conversations")
    public Map<String, Object> conversations(@AuthenticationPrincipal Jwt jwt) {
        return Map.of("items", jdbc.queryForList(
                "select id, title, created_at as \"createdAt\", updated_at as \"updatedAt\" from ai_conversations where owner_id=? order by updated_at desc",
                jwt.getSubject()));
    }

    @PostMapping("/conversations")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createConversation(@AuthenticationPrincipal Jwt jwt,
                                                   @RequestBody(required = false) Map<String, String> input) {
        UUID id = UUID.randomUUID();
        String title = input == null ? "New conversation" : input.getOrDefault("title", "New conversation").trim();
        if (title.isBlank() || title.length() > 200) throw badRequest("Conversation title must contain 1 to 200 characters.");
        jdbc.update("insert into ai_conversations(id, owner_id, title, created_at, updated_at) values (?, ?, ?, now(), now())",
                id, jwt.getSubject(), title);
        return conversation(id, jwt.getSubject());
    }

    @GetMapping("/conversations/{conversationId}")
    public Map<String, Object> getConversation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId) {
        return conversation(conversationId, jwt.getSubject());
    }

    @PatchMapping("/conversations/{conversationId}")
    public Map<String, Object> updateConversation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId,
                                                   @RequestBody Map<String, String> input) {
        String title = input.get("title");
        if (title == null || title.isBlank() || title.length() > 200) throw badRequest("Conversation title must contain 1 to 200 characters.");
        requireOwned(conversationId, jwt.getSubject());
        jdbc.update("update ai_conversations set title=?, updated_at=now() where id=?", title.trim(), conversationId);
        return conversation(conversationId, jwt.getSubject());
    }

    @DeleteMapping("/conversations/{conversationId}")
    public ResponseEntity<Void> deleteConversation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId) {
        requireOwned(conversationId, jwt.getSubject());
        jdbc.update("delete from ai_conversations where id=?", conversationId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/conversations/{conversationId}/messages")
    public Map<String, Object> messages(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId) {
        requireOwned(conversationId, jwt.getSubject());
        List<Map<String, Object>> items = jdbc.queryForList(
                "select id, role, content, created_at as \"createdAt\" from ai_messages where conversation_id=? order by created_at",
                conversationId);
        for (Map<String, Object> item : items) {
            if ("assistant".equals(item.get("role"))) {
                List<Map<String, Object>> sources = jdbc.queryForList(
                        "select id, document_id as \"documentId\", source_title as title, excerpt, document_version as version " +
                                "from ai_source_references where message_id=?",
                        item.get("id"));
                if (sourcesCurrent(sources, jwt.getTokenValue(), subjectId(jwt))) {
                    item.put("sources", sources);
                } else {
                    item.put("content", "La respuesta se ocultó porque el acceso a una de sus fuentes cambió.");
                    item.put("sources", List.of());
                }
            }
        }
        return Map.of("items", items);
    }

    @GetMapping("/conversations/{conversationId}/messages/{messageId}")
    public Map<String, Object> message(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId,
                                        @PathVariable UUID messageId) {
        requireOwned(conversationId, jwt.getSubject());
        List<Map<String, Object>> results = jdbc.queryForList(
                "select id, role, content, created_at as \"createdAt\" from ai_messages where conversation_id=? and id=?",
                conversationId, messageId);
        if (results.isEmpty()) throw notFound();
        Map<String, Object> result = results.getFirst();
        if ("assistant".equals(result.get("role"))) {
            List<Map<String, Object>> sources = jdbc.queryForList(
                    "select document_id as \"documentId\", document_version as version " +
                            "from ai_source_references where message_id=?",
                    messageId);
            if (!sourcesCurrent(sources, jwt.getTokenValue(), subjectId(jwt))) {
                result.put("content", "La respuesta se ocultó porque el acceso a una de sus fuentes cambió.");
            }
        }
        return result;
    }

    @PostMapping("/conversations/{conversationId}/questions")
    public Map<String, Object> ask(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId,
                                    @RequestBody Question input) {
        requireOwned(conversationId, jwt.getSubject());
        validate(input);
        String subjectId = subjectId(jwt);
        RetrievedSources retrieved = sourceMetadata(
                documents.listDocuments(input.projectId(), input.proposalId()), jwt.getTokenValue(), subjectId);
        List<Map<String, Object>> references = retrieved.sources();
        Map<String, Object> toolContext = toolContext(jwt, subjectId, references);
        UUID userMessageId = saveMessage(conversationId, "user", input.question());
        String userPrompt = prompt(input, references);
        String answer;
        try {
            answer = chat.prompt()
                    .toolContext(toolContext)
                    .advisors(advisors -> advisors.param(ChatMemory.CONVERSATION_ID, conversationId.toString()))
                    .user(userPrompt)
                    .call()
                    .content();
        } catch (RuntimeException ex) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_GATEWAY, "Gemini request failed (" + ex.getClass().getSimpleName() + ").", ex);
        }
        revalidateSources(references, jwt.getTokenValue(), subjectId);
        UUID assistantMessageId = saveMessage(conversationId, "assistant", answer);
        saveSources(conversationId, assistantMessageId, references);
        touch(conversationId);
        return Map.of("id", assistantMessageId.toString(), "conversationId", conversationId.toString(),
                "questionId", userMessageId.toString(), "question", input.question(), "text", answer,
                "createdAt", Instant.now().toString(), "sources", references,
                "denied", false, "projectIds", scopeIds(input.projectId(), retrieved.projectIds()),
                "proposalIds", scopeIds(input.proposalId(), retrieved.proposalIds()));
    }

    @PostMapping(value = "/conversations/{conversationId}/questions:stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<String>> askStream(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID conversationId,
                                                    @RequestBody Question input) {
        requireOwned(conversationId, jwt.getSubject());
        validate(input);
        String subjectId = subjectId(jwt);
        RetrievedSources retrieved = sourceMetadata(
                documents.listDocuments(input.projectId(), input.proposalId()), jwt.getTokenValue(), subjectId);
        List<Map<String, Object>> references = retrieved.sources();
        Map<String, Object> toolContext = toolContext(jwt, subjectId, references);
        saveMessage(conversationId, "user", input.question());
        StringBuilder answer = new StringBuilder();
        return chat.prompt()
                .toolContext(toolContext)
                .advisors(advisors -> advisors.param(ChatMemory.CONVERSATION_ID, conversationId.toString()))
                .user(prompt(input, references))
                .stream()
                .content()
                .doOnNext(answer::append)
                .map(token -> ServerSentEvent.<String>builder(token).build())
                .doOnComplete(() -> {
                    revalidateSources(references, jwt.getTokenValue(), subjectId);
                    UUID assistantMessageId = saveMessage(conversationId, "assistant", answer.toString());
                    saveSources(conversationId, assistantMessageId, references);
                    touch(conversationId);
                })
                .onErrorResume(RuntimeException.class, ex -> Flux.just(
                        ServerSentEvent.<String>builder(
                                "[ERROR] Gemini request failed (" + ex.getClass().getSimpleName() + ").").build()))
                .concatWith(Flux.just(ServerSentEvent.<String>builder("[DONE]").build()));
    }

    @GetMapping("/sources/{sourceReferenceId}")
    public Map<String, Object> source(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID sourceReferenceId) {
        List<Map<String, Object>> sources = jdbc.queryForList(
                "select s.id, s.conversation_id as \"conversationId\", s.document_id as \"documentId\", s.source_title as title, s.excerpt, s.document_version as version " +
                        "from ai_source_references s join ai_conversations c on c.id=s.conversation_id where s.id=? and c.owner_id=?",
                sourceReferenceId, jwt.getSubject());
        if (sources.isEmpty()) throw notFound();
        Map<String, Object> source = sources.getFirst();
        String documentId = Objects.toString(source.get("documentId"));
        int documentVersion = ((Number) source.get("version")).intValue();
        Map<String, Object> metadata = documents.getDocument(documentId, jwt.getTokenValue());
        if (!"AVAILABLE".equals(metadata.get("status"))
                || number(metadata.get("documentVersion")) != documentVersion
                || !documents.sourceAllowed(jwt.getTokenValue(), subjectId(jwt), documentId,
                documentVersion, number(metadata.get("accessVersion")))) {
            throw notFound();
        }
        Map<String, Object> result = new LinkedHashMap<>(source);
        result.put("document", metadata);
        return result;
    }

    private Map<String, Object> conversation(UUID id, String owner) {
        List<Map<String, Object>> conversations = jdbc.queryForList(
                "select id, title, created_at as \"createdAt\", updated_at as \"updatedAt\" from ai_conversations where id=? and owner_id=?",
                id, owner);
        if (conversations.isEmpty()) throw notFound();
        return conversations.getFirst();
    }

    private void requireOwned(UUID id, String owner) {
        if (jdbc.queryForList("select id from ai_conversations where id=? and owner_id=?", id, owner).isEmpty()) {
            throw notFound();
        }
    }

    private UUID saveMessage(UUID conversationId, String role, String content) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into ai_messages(id, conversation_id, role, content, created_at) values (?, ?, ?, ?, now())",
                id, conversationId, role, content);
        return id;
    }

    private void touch(UUID conversationId) {
        jdbc.update("update ai_conversations set updated_at=now() where id=?", conversationId);
    }

    private RetrievedSources sourceMetadata(Map<String, Object> response, String userAccessToken,
                                            String subjectId) {
        Object rawItems = response.get("items");
        if (!(rawItems instanceof Collection<?> items)) return new RetrievedSources(List.of(), List.of(), List.of());
        List<Map<String, Object>> sources = new ArrayList<>();
        Set<String> projectIds = new LinkedHashSet<>();
        Set<String> proposalIds = new LinkedHashSet<>();
        for (Object raw : items) {
            if (!(raw instanceof Map<?, ?> item) || item.get("id") == null
                    || !(item.get("documentVersion") instanceof Number version)
                    || !(item.get("accessVersion") instanceof Number accessVersion)
                    || !"AVAILABLE".equals(item.get("status"))) continue;
            if (!documents.sourceAllowed(userAccessToken, subjectId, item.get("id").toString(),
                    version.intValue(), accessVersion.longValue())) continue;
            Map<String, Object> source = new LinkedHashMap<>();
            source.put("id", UUID.randomUUID().toString());
            source.put("documentId", item.get("id").toString());
            String fallbackTitle = Objects.toString(item.get("originalFileName"), item.get("id").toString());
            source.put("title", Objects.toString(item.get("logicalName"), fallbackTitle));
            source.put("excerpt", "Fuente autorizada; abre el documento para verificar el texto citado.");
            source.put("version", version.intValue());
            source.put("accessVersion", accessVersion.longValue());
            sources.add(source);
            if (item.get("context") instanceof Map<?, ?> context) {
                addContextId(projectIds, context.get("projectId"));
                addContextId(proposalIds, context.get("proposalId"));
            }
            if (sources.size() == 10) break;
        }
        return new RetrievedSources(List.copyOf(sources), List.copyOf(projectIds), List.copyOf(proposalIds));
    }

    private static void addContextId(Set<String> ids, Object value) {
        if (value != null && !value.toString().isBlank()) ids.add(value.toString());
    }

    private static List<String> scopeIds(String requestedId, List<String> retrievedIds) {
        Set<String> ids = new LinkedHashSet<>();
        if (requestedId != null && !requestedId.isBlank()) ids.add(requestedId);
        ids.addAll(retrievedIds);
        return List.copyOf(ids);
    }

    private Map<String, Object> toolContext(Jwt jwt, String subjectId, List<Map<String, Object>> sources) {
        Map<String, Object> allowedDocuments = new LinkedHashMap<>();
        for (Map<String, Object> source : sources) {
            allowedDocuments.put(source.get("documentId").toString(), Map.of(
                    "documentVersion", source.get("version"),
                    "accessVersion", source.get("accessVersion")));
        }
        return Map.of(
                CallerToolContext.AUTHORIZATION, jwt.getTokenValue(),
                CallerToolContext.SUBJECT_ID, subjectId,
                CallerToolContext.AUTHORIZED_DOCUMENTS, allowedDocuments);
    }

    private void revalidateSources(List<Map<String, Object>> sources, String userAccessToken, String subjectId) {
        for (Map<String, Object> source : sources) {
            String documentId = source.get("documentId").toString();
            int version = ((Number) source.get("version")).intValue();
            long accessVersion = ((Number) source.get("accessVersion")).longValue();
            Map<String, Object> metadata = documents.getDocument(documentId, userAccessToken);
            if (!"AVAILABLE".equals(metadata.get("status"))
                    || number(metadata.get("documentVersion")) != version
                    || number(metadata.get("accessVersion")) != accessVersion
                    || !documents.sourceAllowed(userAccessToken, subjectId, documentId, version, accessVersion)) {
                throw new org.springframework.web.server.ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Document source access changed while answering.");
            }
        }
    }

    private boolean sourcesCurrent(List<Map<String, Object>> sources, String userAccessToken, String subjectId) {
        for (Map<String, Object> source : sources) {
            String documentId = Objects.toString(source.get("documentId"));
            int version = ((Number) source.get("version")).intValue();
            Map<String, Object> metadata;
            try {
                metadata = documents.getDocument(documentId, userAccessToken);
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() == 403 || exception.getStatusCode().value() == 404) return false;
                throw exception;
            }
            if (!"AVAILABLE".equals(metadata.get("status")) || number(metadata.get("documentVersion")) != version) {
                return false;
            }
            long accessVersion = number(metadata.get("accessVersion"));
            try {
                if (!documents.sourceAllowed(userAccessToken, subjectId, documentId, version, accessVersion)) {
                    return false;
                }
            } catch (RestClientResponseException exception) {
                if (exception.getStatusCode().value() == 403 || exception.getStatusCode().value() == 404) return false;
                throw exception;
            }
        }
        return true;
    }

    private String subjectId(Jwt jwt) {
        String subjectId = jwt.getClaimAsString("user_id");
        if (subjectId == null || subjectId.isBlank()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.FORBIDDEN, "A signed delegated user ID is required for document access.");
        }
        return subjectId;
    }

    private static long number(Object value) {
        if (!(value instanceof Number number)) {
            throw new IllegalStateException("Document service returned an invalid version.");
        }
        return number.longValue();
    }

    private void saveSources(UUID conversationId, UUID messageId, List<Map<String, Object>> sources) {
        for (Map<String, Object> source : sources) {
            jdbc.update("insert into ai_source_references(id, message_id, conversation_id, document_id, source_title, excerpt, document_version) values (?, ?, ?, ?, ?, ?, ?)",
                    UUID.fromString(source.get("id").toString()), messageId, conversationId,
                    UUID.fromString(source.get("documentId").toString()), source.get("title"), source.get("excerpt"), source.get("version"));
        }
    }

    private String prompt(Question input, List<Map<String, Object>> references) {
        String scope = input.projectId() != null ? "Project UUID: " + input.projectId()
                : input.proposalId() != null ? "Proposal UUID: " + input.proposalId() : "Use only resources visible to the caller.";
        return input.question() + "\n\n" + scope
                + "\nOnly use authorized document content retrieved with getDocumentIndexingContent. Cite only these authorized sources: "
                + references;
    }

    private void validate(Question input) {
        if (input == null || input.question() == null || input.question().trim().length() < 5
                || input.question().length() > 1500 || (input.projectId() != null && input.proposalId() != null)) {
            throw badRequest("Invalid question or mutually exclusive scope.");
        }
    }

    private org.springframework.web.server.ResponseStatusException notFound() {
        return new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Resource not found.");
    }

    private org.springframework.web.server.ResponseStatusException badRequest(String message) {
        return new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    public record Question(String question, String projectId, String proposalId) { }

    private record RetrievedSources(List<Map<String, Object>> sources, List<String> projectIds,
                                   List<String> proposalIds) { }
}