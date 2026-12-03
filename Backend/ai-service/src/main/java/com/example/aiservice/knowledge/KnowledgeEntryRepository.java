package com.example.aiservice.knowledge;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface KnowledgeEntryRepository extends JpaRepository<KnowledgeEntry, Long> {
    @Query("""
            select entry from KnowledgeEntry entry
            where lower(entry.title) like lower(concat('%', :term, '%'))
               or lower(entry.keywords) like lower(concat('%', :term, '%'))
               or lower(entry.category) like lower(concat('%', :term, '%'))
               or lower(entry.content) like lower(concat('%', :term, '%'))
            """)
    List<KnowledgeEntry> search(@Param("term") String term);
}
