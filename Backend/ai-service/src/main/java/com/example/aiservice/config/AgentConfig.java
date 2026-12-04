package com.example.aiservice.config;

import com.example.aiservice.tools.AnalysisTools;
import com.example.aiservice.tools.BudgetTools;
import com.example.aiservice.tools.KnowledgeTools;
import com.example.aiservice.tools.ProjectTools;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.MessageChatMemoryAdvisor;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.memory.MessageWindowChatMemory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires the Spring AI ChatClient with:
 *   - Gemini model (auto-configured from application.yml / env vars)
 *   - System prompt loaded from configuration (editable without restart)
 *   - @Tool beans for function calling
 *   - Per-conversation sliding-window memory
 *
 * No code change is needed here when switching LLM providers —
 * only pom.xml + application.yml change.
 */
@Configuration
public class AgentConfig {

    @Bean
    public ChatMemory chatMemory(AgentProperties properties) {
        return MessageWindowChatMemory.builder()
                .maxMessages(properties.getMemory().getMaxMessages())
                .build();
    }

    @Bean
    public ChatClient chatClient(ChatClient.Builder builder,
                                 ChatMemory chatMemory,
                                 AgentProperties properties,
                                 ProjectTools projectTools,
                                 BudgetTools budgetTools,
                                 KnowledgeTools knowledgeTools,
                                 AnalysisTools analysisTools) {
        return builder
                .defaultSystem(properties.getSystemPrompt())
                .defaultTools(projectTools, budgetTools, knowledgeTools, analysisTools)
                .defaultAdvisors(MessageChatMemoryAdvisor.builder(chatMemory).build())
                .build();
    }
}
