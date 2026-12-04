alter table project_member drop constraint project_member_project_role_check;
alter table project_member add constraint project_member_project_role_check
 check(project_role in ('PRINCIPAL_RESEARCHER','RESEARCHER','STUDENT','COLLABORATOR','EVALUATOR'));
