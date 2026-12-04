package com.example.aiservice.config;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

public final class CallerToolContext {
    public static final String AUTHORIZATION = "callerAuthorization";
    public static final String SUBJECT_ID = "callerSubjectId";
    public static final String AUTHORIZED_DOCUMENTS = "authorizedDocuments";
    public static final String RETRIEVED_DOCUMENTS = "retrievedDocuments";

    private static final ThreadLocal<Map<String, Object>> CURRENT = new ThreadLocal<>();

    private CallerToolContext() { }

    public static <T> T with(ToolContext toolContext, Supplier<T> action) {
        Map<String, Object> previous = CURRENT.get();
        CURRENT.set(toolContext.getContext());
        try {
            return action.get();
        } finally {
            if (previous == null) CURRENT.remove();
            else CURRENT.set(previous);
        }
    }

    public static String authorization() {
        Object value = context().get(AUTHORIZATION);
        if (!(value instanceof String token) || token.isBlank()) {
            throw new IllegalStateException("The authenticated caller token is unavailable to this tool.");
        }
        return "Bearer " + token;
    }

    public static String currentAuthorization() {
        return CURRENT.get() == null ? null : authorization();
    }

    public static String subjectId() {
        Object value = context().get(SUBJECT_ID);
        if (!(value instanceof String subjectId) || subjectId.isBlank()) {
            throw new IllegalStateException("The authenticated caller ID is unavailable to this tool.");
        }
        return subjectId;
    }

    public static DocumentAccess document(String id, int version) {
        Object rawDocuments = context().get(AUTHORIZED_DOCUMENTS);
        if (!(rawDocuments instanceof Map<?, ?> documents)) throw forbidden();
        Object rawDocument = documents.get(id);
        if (!(rawDocument instanceof Map<?, ?> document)
                || !(document.get("documentVersion") instanceof Number currentVersion)
                || !(document.get("accessVersion") instanceof Number accessVersion)
                || currentVersion.intValue() != version) {
            throw forbidden();
        }
        return new DocumentAccess(currentVersion.intValue(), accessVersion.longValue());
    }

    @SuppressWarnings("unchecked")
    public static void markRetrieved(String id) {
        Object value = context().get(RETRIEVED_DOCUMENTS);
        if (!(value instanceof Set<?>)) throw new IllegalStateException("Retrieved sources are unavailable.");
        ((Set<String>) value).add(id);
    }

    private static Map<String, Object> context() {
        Map<String, Object> context = CURRENT.get();
        if (context == null) throw new IllegalStateException("Caller tool context was not propagated.");
        return context;
    }

    private static ResponseStatusException forbidden() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, "The document is outside the authorized question scope.");
    }

    public record DocumentAccess(int documentVersion, long accessVersion) { }
}
