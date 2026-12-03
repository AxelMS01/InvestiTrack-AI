package com.example.aiservice.tools;

import com.example.aiservice.client.ProjectServiceClient;
import com.example.aiservice.client.ReportServiceClient;
import com.example.aiservice.config.CallerToolContext;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class AnalysisTools {
    private final ProjectServiceClient projects;
    private final ReportServiceClient reports;

    public AnalysisTools(ProjectServiceClient projects, ReportServiceClient reports) {
        this.projects = projects;
        this.reports = reports;
    }

    @Tool(description = "Assess project status and deadlines from authorized project-service and report-service data. Clearly distinguish facts from analysis.")
    public Map<String, Object> assessProjectRisks(@ToolParam(description = "UUID of the project") String projectId,
                                                  ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> Map.of(
                    "project", projects.getProject(projectId),
                    "milestones", projects.getMilestones(projectId),
                    "activities", projects.getActivities(projectId),
                    "deadlines", reports.getDeadlines(projectId)));
    }

    @Tool(description = "Create an authorized CSV report job containing project deadlines and return its job details.")
    public Map<String, Object> generateProjectReport(
            @ToolParam(description = "UUID of the project") String projectId,
            ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> reports.createProjectDeadlinesReport(projectId));
    }
}
