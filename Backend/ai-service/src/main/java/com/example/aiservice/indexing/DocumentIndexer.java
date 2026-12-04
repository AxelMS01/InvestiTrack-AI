package com.example.aiservice.indexing;

import com.example.aiservice.client.DocumentServiceClient;
import org.springframework.amqp.core.*;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Configuration
@ConditionalOnProperty(name="rag.indexing.enabled", havingValue="true")
class IndexMessaging {
    static final String QUEUE = "document.text-indexing";
    @Bean TopicExchange documentExchange() { return new TopicExchange("invesctictrack.domain", true, false); }
    @Bean FanoutExchange indexDeadExchange() { return new FanoutExchange(QUEUE + ".dead", true, false); }
    @Bean Queue indexQueue() { return QueueBuilder.durable(QUEUE).deadLetterExchange(QUEUE + ".dead").build(); }
    @Bean Queue indexFailedQueue() { return QueueBuilder.durable(QUEUE + ".failed").build(); }
    @Bean Binding indexBinding(Queue indexQueue, TopicExchange documentExchange) {
        return BindingBuilder.bind(indexQueue).to(documentExchange).with("document.DocumentTextExtracted.v1");
    }
    @Bean Binding indexFailedBinding(Queue indexFailedQueue, FanoutExchange indexDeadExchange) {
        return BindingBuilder.bind(indexFailedQueue).to(indexDeadExchange);
    }
}

@Component
@ConditionalOnProperty(name="rag.indexing.enabled", havingValue="true")
public class DocumentIndexer {
    private final DocumentServiceClient documents;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper mapper;

    public DocumentIndexer(DocumentServiceClient documents, JdbcTemplate jdbc, TransactionTemplate transaction, ObjectMapper mapper) {
        this.documents=documents; this.jdbc=jdbc; this.transaction=transaction; this.mapper=mapper;
    }

    @RabbitListener(queues=IndexMessaging.QUEUE, concurrency="1")
    public void consume(byte[] body) {
        Map<?,?> envelope=mapper.readValue(new String(body, StandardCharsets.UTF_8), Map.class);
        if (!"document-service".equals(envelope.get("producer")) || !"DocumentTextExtracted".equals(envelope.get("eventType"))
                || !(envelope.get("eventVersion") instanceof Number ev) || ev.intValue()!=1
                || !(envelope.get("data") instanceof Map<?,?> data) || !(envelope.get("aggregate") instanceof Map<?,?> aggregate)) {
            throw new IllegalArgumentException("Invalid document event");
        }
        UUID id=UUID.fromString(Objects.toString(data.get("documentId")));
        UUID extraction=UUID.fromString(Objects.toString(data.get("extractionId")));
        UUID.fromString(Objects.toString(data.get("jobId")));
        int version=((Number)data.get("documentVersion")).intValue();
        long accessVersion=((Number)data.get("accessVersion")).longValue();
        if (version<1 || !id.toString().equals(aggregate.get("id"))) throw new IllegalArgumentException("Invalid document aggregate");
        List<Instant> completed=jdbc.query("select indexed_at from ai_document_index_jobs where document_id=? and document_version=? and extraction_id=?",
                (rs,row)->rs.getTimestamp(1).toInstant(),id,version,extraction);
        Instant indexedAt;
        if (!completed.isEmpty()) indexedAt=completed.getFirst();
        else {
            List<Map<?,?>> segments=new ArrayList<>(); String cursor=null;
            Set<String> cursors=new HashSet<>(); long totalBytes=0;
            do {
                Map<String,Object> page=documents.workerIndexingContent(id.toString(),version,cursor);
                if (page==null || !id.toString().equals(Objects.toString(page.get("documentId")))
                        || ((Number)page.get("documentVersion")).intValue()!=version
                        || ((Number)page.get("accessVersion")).longValue()!=accessVersion
                        || !extraction.toString().equals(Objects.toString(page.get("extractionId")))
                        || !(page.get("segments") instanceof List<?> items)) throw new IllegalStateException("Invalid extraction page");
                for (Object item:items) {
                    if (!(item instanceof Map<?,?> segment) || !(segment.get("position") instanceof Number position)
                            || position.intValue()!=segments.size() || !(segment.get("text") instanceof String text)
                            || text.isBlank() || text.getBytes(StandardCharsets.UTF_8).length>16384) throw new IllegalStateException("Invalid extracted segment");
                    totalBytes+=text.getBytes(StandardCharsets.UTF_8).length;
                    if(totalBytes>20L*1024*1024) throw new IllegalStateException("Extraction too large");
                    segments.add(segment);
                }
                if (segments.size()>100000) throw new IllegalStateException("Too many segments");
                cursor=(String)page.get("nextCursor");
                if(cursor!=null && !cursors.add(cursor)) throw new IllegalStateException("Repeated extraction cursor");
            } while (cursor!=null);
            if (segments.isEmpty()) throw new IllegalStateException("Empty extraction");
            indexedAt=transaction.execute(status -> {
                Instant at=Instant.now();
                jdbc.update("delete from ai_document_chunks where document_id=?",id);
                for (Map<?,?> segment:segments) {
                    jdbc.update("insert into ai_document_chunks(document_id,document_version,extraction_id,position,page,section,content) values (?,?,?,?,?,?,?)",
                            id,version,extraction,((Number)segment.get("position")).intValue(),segment.get("page"),segment.get("section"),segment.get("text"));
                }
                jdbc.update("insert into ai_document_index_jobs(document_id,document_version,extraction_id,indexed_at) values (?,?,?,?) on conflict do nothing",
                        id,version,extraction,Timestamp.from(at));
                return jdbc.queryForObject("select indexed_at from ai_document_index_jobs where document_id=? and document_version=? and extraction_id=?",Timestamp.class,id,version,extraction).toInstant();
            });
        }
        documents.reportIndexing(id.toString(), Map.of("documentVersion",version,"extractionId",extraction.toString(),
                "indexVersion","postgres-fts-v1","status","INDEXED","indexedAt",indexedAt.toString()));
    }
}
