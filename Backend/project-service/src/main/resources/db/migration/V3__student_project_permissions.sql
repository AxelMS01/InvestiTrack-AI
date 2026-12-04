create table student_project_permission_catalog (
 code varchar(100) primary key,
 label varchar(200) not null,
 active boolean not null default true
);
insert into student_project_permission_catalog(code,label) values
 ('ACTIVITY_WRITE','Gestionar actividades'),
 ('MILESTONE_WRITE','Gestionar hitos'),
 ('DOCUMENT_UPLOAD','Cargar documentos'),
 ('DOCUMENT_DELETE','Eliminar documentos autorizados'),
 ('REPORT_WRITE','Gestionar informe final'),
 ('PUBLICATION_WRITE','Gestionar publicaciones');
