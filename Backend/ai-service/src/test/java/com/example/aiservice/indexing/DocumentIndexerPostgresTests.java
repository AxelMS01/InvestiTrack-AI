package com.example.aiservice.indexing;

import com.example.aiservice.client.DocumentServiceClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="RAG_TEST_DB_URL", matches=".+")
class DocumentIndexerPostgresTests {
    @Test void persistsSearchableSegmentsAndReplaysWithoutDuplicates() {
        var datasource=new DriverManagerDataSource(System.getenv("RAG_TEST_DB_URL"), "postgres", "synthetic-test");
        var jdbc=new JdbcTemplate(datasource);
        var documents=mock(DocumentServiceClient.class);
        var indexer=new DocumentIndexer(documents,jdbc,new TransactionTemplate(new DataSourceTransactionManager(datasource)),new ObjectMapper());
        UUID id=UUID.randomUUID(), extraction=UUID.randomUUID(), job=UUID.randomUUID();
        when(documents.workerIndexingContent(id.toString(),1,null)).thenReturn(Map.of(
                "documentId",id.toString(),"documentVersion",1,"accessVersion",2,
                "extractionId",extraction.toString(),"segments",List.of(Map.of("position",0,"page",3,"text","LUCERO-792 contiene 47 muestras"))));
        byte[] event=new ObjectMapper().writeValueAsBytes(Map.of("producer","document-service","eventType","DocumentTextExtracted",
                "eventVersion",1,"aggregate",Map.of("id",id.toString()),"data",Map.of("documentId",id.toString(),"jobId",job.toString(),
                        "documentVersion",1,"accessVersion",2,"extractionId",extraction.toString())));
        indexer.consume(event);
        indexer.consume(event);
        assertEquals(1,jdbc.queryForObject("select count(*) from ai_document_chunks where document_id=?",Integer.class,id));
        assertEquals(1,jdbc.queryForObject("select count(*) from ai_document_chunks where document_id=? and search_vector @@ to_tsquery('simple','lucero | 792')",Integer.class,id));
        verify(documents,times(1)).workerIndexingContent(id.toString(),1,null);
        verify(documents,times(2)).reportIndexing(eq(id.toString()),anyMap());
    }
}
