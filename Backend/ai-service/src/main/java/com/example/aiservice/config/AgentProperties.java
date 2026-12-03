package com.example.aiservice.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Agent tuning properties — all overridable via environment variables.
 */
@ConfigurationProperties(prefix = "agent")
public class AgentProperties {

    private String systemPrompt;
    private final Memory memory = new Memory();
    private String reportOutputDir = "/tmp/investitrack-reports";

    public String getSystemPrompt() { return systemPrompt; }
    public void setSystemPrompt(String systemPrompt) { this.systemPrompt = systemPrompt; }

    public Memory getMemory() { return memory; }
    public String getReportOutputDir() { return reportOutputDir; }
    public void setReportOutputDir(String reportOutputDir) { this.reportOutputDir = reportOutputDir; }

    public static class Memory {
        private int maxMessages = 20;
        public int getMaxMessages() { return maxMessages; }
        public void setMaxMessages(int maxMessages) { this.maxMessages = maxMessages; }
    }
}
