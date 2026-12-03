package com.example.aiservice.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class ApplicationConfigurationTests {
    @Test
    void defaultsGeminiModelWhenEnvironmentVariableIsUnset() throws Exception {
        MockEnvironment environment = new MockEnvironment();
        environment.getPropertySources().addFirst(new YamlPropertySourceLoader()
                .load("application", new ClassPathResource("application.yml")).getFirst());

        assertNull(environment.getProperty("GEMINI_MODEL"));
        assertEquals("gemini-3.5-flash-lite",
                environment.getProperty("spring.ai.google.genai.chat.model"));
        assertEquals("true", environment.getProperty("spring.ai.google.genai.chat.include-thoughts"));
    }
}
