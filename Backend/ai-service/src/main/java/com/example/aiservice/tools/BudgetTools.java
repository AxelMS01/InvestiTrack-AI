package com.example.aiservice.tools;

import com.example.aiservice.client.ProjectServiceClient;
import com.example.aiservice.config.CallerToolContext;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class BudgetTools {
    private final ProjectServiceClient projects;

    public BudgetTools(ProjectServiceClient projects) {
        this.projects = projects;
    }

    @Tool(description = "Read the approved funding amount and itemized requested budget for an authorized project. Do not invent spending or transaction data.")
    public Map<String, Object> getBudgetSummary(@ToolParam(description = "UUID of the project") String projectId,
                                                ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> {
            Map<String, Object> project = projects.getProject(projectId);
            Map<String, Object> budget = new LinkedHashMap<>();
            budget.put("projectId", projectId);
            budget.put("budget", project.get("budget"));
            budget.put("requestedFunding", project.get("requestedFunding"));
            budget.put("budgetItems", project.get("budgetItems"));
            budget.put("approvedSnapshot", project.get("approvedSnapshot"));
            return budget;
        });
    }
}
