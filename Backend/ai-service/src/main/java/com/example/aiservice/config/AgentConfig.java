package com.example.aiservice.config;

import com.example.aiservice.tools.AnalysisTools;
import com.example.aiservice.tools.BudgetTools;
import com.example.aiservice.tools.KnowledgeTools;
import com.example.aiservice.tools.ProjectTools;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires the Spring AI ChatClient with:
 *   - Gemini model (auto-configured from application.yml / env vars)
 *   - System prompt loaded from configuration (editable without restart)
 *   - @Tool beans for function calling
 *   - Tools used with the caller's verified request context
 *
 * No code change is needed here when switching LLM providers —
 * only pom.xml + application.yml change.
 */
@Configuration
public class AgentConfig {

    @Bean
    public ChatClient chatClient(ChatClient.Builder builder,
                                 AgentProperties properties,
                                 ProjectTools projectTools,
                                 BudgetTools budgetTools,
                                 KnowledgeTools knowledgeTools,
                                 AnalysisTools analysisTools) {
        return builder
                .defaultSystem(properties.getSystemPrompt())
                .defaultTools(projectTools, budgetTools, knowledgeTools, analysisTools)
                .build();
    }
}
