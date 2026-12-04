package com.example.aiservice.tools;

import com.example.aiservice.client.DocumentServiceClient;
import com.example.aiservice.client.ProjectServiceClient;
import com.example.aiservice.client.ProposalServiceClient;
import com.example.aiservice.client.ReportServiceClient;
import com.example.aiservice.config.CallerToolContext;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

@Component
public class ProjectTools {
    private final ProjectServiceClient projects;
    private final DocumentServiceClient documents;
    private final ReportServiceClient reports;
    private final ProposalServiceClient proposals;

    public ProjectTools(ProjectServiceClient projects, DocumentServiceClient documents, ReportServiceClient reports,
                        ProposalServiceClient proposals) {
        this.projects = projects;
        this.documents = documents;
        this.reports = reports;
        this.proposals = proposals;
    }

    @Tool(description = "List projects visible to the authenticated user. Filter results only by a project status or research area.")
    public Object listProjects(
            @ToolParam(description = "Optional project status filter", required = false) String status,
            @ToolParam(description = "Optional research area filter", required = false) String researchArea,
            ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> projects.listProjects(status, researchArea));
    }

    @Tool(description = "Get authorized project details, including its approved snapshot.")
    public Object getProjectOverview(@ToolParam(description = "UUID of the project") String projectId,
                                     ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> projects.getProject(projectId));
    }

    @Tool(description = "Get authorized project milestones.")
    public Object getProjectMilestones(@ToolParam(description = "UUID of the project") String projectId,
                                       ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> projects.getMilestones(projectId));
    }

    @Tool(description = "Get authorized project activities.")
    public Object getProjectActivities(@ToolParam(description = "UUID of the project") String projectId,
                                       ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> projects.getActivities(projectId));
    }

    @Tool(description = "Find documents visible to the authenticated user, optionally by project or proposal.")
    public Object getProjectDocuments(
            @ToolParam(description = "Optional project UUID", required = false) String projectId,
            @ToolParam(description = "Optional proposal UUID", required = false) String proposalId,
            ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> documents.listDocuments(projectId, proposalId));
    }

    @Tool(description = "Get a document metadata record visible to the authenticated user.")
    public Object getDocument(@ToolParam(description = "UUID of the document") String documentId,
                              ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> documents.getDocument(documentId));
    }

    @Tool(description = "Retrieve extracted indexing text for an authorized document version. Use only after the caller has access to the document.")
    public Object getDocumentIndexingContent(
            @ToolParam(description = "UUID of the document") String documentId,
            @ToolParam(description = "Document version number") int documentVersion,
            @ToolParam(description = "Optional pagination cursor", required = false) String cursor,
            ToolContext toolContext) {
        return CallerToolContext.with(toolContext,
                () -> documents.getIndexingContent(documentId, documentVersion, cursor));
    }

    @Tool(description = "List InvestiTrack's accepted document types and file formats.")
    public Object getSupportedDocumentTypes(ToolContext toolContext) {
        return CallerToolContext.with(toolContext, documents::documentTypes);
    }

    @Tool(description = "Get a proposal visible to the authenticated user.")
    public Object getProposal(@ToolParam(description = "UUID of the proposal") String proposalId,
                              ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> proposals.getProposal(proposalId));
    }

    @Tool(description = "List proposals visible to the authenticated user.")
    public Object listProposals(ToolContext toolContext) {
        return CallerToolContext.with(toolContext, proposals::listProposals);
    }

    @Tool(description = "Get deadlines visible to the authenticated user, optionally for one project.")
    public Object getUpcomingDeadlines(
            @ToolParam(description = "Optional project UUID", required = false) String projectId,
            ToolContext toolContext) {
        return CallerToolContext.with(toolContext, () -> reports.getDeadlines(projectId));
    }
}
