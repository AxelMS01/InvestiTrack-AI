package com.example.aiservice.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "ai.security")
public class AiSecurityProperties {
    private String audience = "research-platform-api";

    public String getAudience() { return audience; }
    public void setAudience(String audience) { this.audience = audience; }
}
