package com.example.aiservice.knowledge;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
public class KnowledgeService {
    private final KnowledgeEntryRepository repository;

    public KnowledgeService(KnowledgeEntryRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> search(String topic) {
        if (topic == null || topic.isBlank()) return repository.findAll().stream().limit(4).map(this::view).toList();
        Map<Long, KnowledgeEntry> found = new LinkedHashMap<>();
        for (String term : topic.toLowerCase(Locale.ROOT).split("[\\s,;]+")) {
            if (term.length() >= 3) repository.search(term).forEach(entry -> found.putIfAbsent(entry.getId(), entry));
        }
        return found.values().stream().limit(4).map(this::view).toList();
    }

    @Transactional(readOnly = true)
    public List<String> categories() {
        return repository.findAll().stream().map(KnowledgeEntry::getCategory).distinct().sorted().toList();
    }

    private Map<String, Object> view(KnowledgeEntry entry) {
        return Map.of("id", entry.getId(), "category", entry.getCategory(), "title", entry.getTitle(),
                "keywords", Objects.toString(entry.getKeywords(), ""), "content", entry.getContent(),
                "updatedAt", Objects.toString(entry.getUpdatedAt(), ""));
    }
}
