package com.example.aiservice;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import com.example.aiservice.config.AgentProperties;
import com.example.aiservice.config.AiSecurityProperties;

@SpringBootApplication
@EnableConfigurationProperties({AgentProperties.class, AiSecurityProperties.class})
public class AiServiceApplication {
    public static void main(String[] args) {
        SpringApplication.run(AiServiceApplication.class, args);
    }
}
