package com.example.aiservice.tools;

import com.example.aiservice.knowledge.KnowledgeService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

@Component
public class KnowledgeTools {
    private final KnowledgeService knowledge;

    public KnowledgeTools(KnowledgeService knowledge) {
        this.knowledge = knowledge;
    }

    @Tool(description = "Search InvestiTrack's knowledge base for official document upload and budget procedure guidance. Use this for procedural questions.")
    public Object searchDocumentationGuidance(@ToolParam(description = "Procedure or topic to search for") String topic) {
        return knowledge.search(topic);
    }

    @Tool(description = "List knowledge base guidance categories.")
    public Object listKnowledgeCategories() {
        return knowledge.categories();
    }
}
