package com.example.auditservice;

import com.example.auditservice.api.ApiException;
import com.example.auditservice.application.Ingestion;
import com.example.auditservice.domain.AuditRules;
import com.example.auditservice.infrastructure.AuditStore;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IngestionUnitTests {
    private final AuditStore store = mock(AuditStore.class);
    private final Validator validator = mock(Validator.class);
    private final ObjectMapper json = new ObjectMapper();
    private final Ingestion ingestion = new Ingestion(store, validator);

    private Map<String, Object> event(UUID id) {
        var project = UUID.randomUUID().toString();
        return Map.of("eventId", id.toString(), "eventType", "ProjectProgressChanged", "eventVersion", 1,
                "occurredAt", Instant.now().toString(), "producer", "project-execution-service",
                "correlationId", "synthetic-correlation", "actor", Map.of("type", "SYSTEM", "id", "system"),
                "aggregate", Map.of("id", project, "type", "PROJECT", "version", 1),
                "data", Map.of("projectId", project, "progress", 42));
    }

    @Test void duplicateEventIsAcknowledgedWithoutWritingAgain() {
        var id = UUID.randomUUID();
        var event = event(id);
        when(store.json()).thenReturn(json);
        when(validator.validate(any())).thenReturn(Set.of());
        when(store.one(startsWith("select * from audit_event"), anyMap()))
                .thenReturn(Optional.of(Map.of("sourceService", "project-execution-service", "payloadHash", AuditRules.hash(event))));

        var result = ingestion.consume(json.writeValueAsBytes(event), "project.ProjectProgressChanged.v1");

        assertThat(result.eventId()).isEqualTo(id);
        assertThat(result.created()).isFalse();
        verify(store, never()).insert(anyString(), anyMap());
    }

    @Test void conflictingDuplicateAndMalformedEventAreRejectedWithoutWrites() {
        var event = event(UUID.randomUUID());
        when(store.json()).thenReturn(json);
        when(validator.validate(any())).thenReturn(Set.of());
        when(store.one(startsWith("select * from audit_event"), anyMap()))
                .thenReturn(Optional.of(Map.of("sourceService", "project-execution-service", "payloadHash", "different")));

        assertThatThrownBy(() -> ingestion.consume(json.writeValueAsBytes(event), "project.ProjectProgressChanged.v1"))
                .isInstanceOf(ApiException.class).hasMessageContaining("already accepted");
        assertThatThrownBy(() -> ingestion.consume("{}".getBytes(), "project.ProjectProgressChanged.v1"))
                .isInstanceOf(ApiException.class);
        verify(store, never()).insert(anyString(), anyMap());
    }
}
