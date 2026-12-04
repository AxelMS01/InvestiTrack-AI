import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { ApiError, request } from '../../api/http-client';
import { entityPath, id, numbered, page, params, write } from '../../api/institutional';
import { readAll, workflowApi } from '../../api/institutional-workflow.api';
import { useAuth } from '../auth/auth-context';
import { userRoles } from '../../types/user';
import { CursorNavigation, Field, Form, QueryStatus, Select } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';
import {
  DocumentSelect,
  ProjectMemberSelect,
  ProjectWorkSelect,
  StudentSelect,
} from '../shared/entity-select';

const projectSchema = numbered.extend({
  title: z.string(),
  status: z.string(),
  abstractText: z.string().nullish(),
  startDate: z.string().nullish(),
  plannedEndDate: z.string(),
  classification: z.string(),
  progressMethod: z.string(),
  coordinatorId: id,
  principalResearcherId: id,
});
const memberSchema = z.object({
  userId: id,
  displayName: z.string().optional(),
  projectRole: z.string(),
  status: z.string(),
  version: z.number(),
  permissions: z.array(z.string()).optional(),
});
const workSchema = numbered.extend({
  name: z.string(),
  status: z.string(),
  deadline: z.string(),
  description: z.string().nullish(),
  startDate: z.string().nullish(),
  responsibleUserId: id.nullish(),
  milestoneId: id.nullish(),
});
const finalReport = numbered.extend({
  status: z.string(),
  documentId: id,
  documentVersion: z.number(),
});
const publication = numbered.extend({
  title: z.string(),
  publicationType: z.string(),
  authors: z.array(z.string()),
  doi: z.string().nullish(),
  url: z.string().nullish(),
  journalOrVenue: z.string().nullish(),
  documentId: id.nullish(),
  publicationDate: z.string().nullish(),
});
const evidence = z.object({
  id,
  documentId: id,
  documentVersion: z.number(),
  description: z.string().nullish(),
});

const sections = {
  configuracion: 'Configuración',
  colaboradores: 'Colaboradores',
  seguimiento: 'Avance e historial',
  actividades: 'Actividades',
  hitos: 'Hitos',
  publicaciones: 'Publicaciones',
  'informe-final': 'Informe final',
};
type Section = keyof typeof sections;
type Project = z.infer<typeof projectSchema>;
type Work = z.infer<typeof workSchema>;
type Member = z.infer<typeof memberSchema>;
type Context = {
  path: string;
  project: Project;
  manage: boolean;
  coordinator: boolean;
  evaluatorManager: boolean;
  userId: string;
  grants: string[];
};
const workKey = (path: string) => ['institutional', 'project-workspace', path] as const;
const projectStates: Record<string, string[]> = {
  APPROVED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['DELAYED', 'COMPLETED', 'CANCELLED'],
  DELAYED: ['ACTIVE', 'COMPLETED', 'CANCELLED'],
  COMPLETED: ['CLOSED', 'ACTIVE'],
};
const workStates: Record<string, string[]> = {
  NOT_STARTED: ['IN_PROGRESS', 'CANCELLED'],
  PLANNED: ['IN_PROGRESS', 'DELAYED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  BLOCKED: ['IN_PROGRESS', 'CANCELLED'],
  DELAYED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
};

export function ProjectWorkspaceLinks({ project }: { project: string }) {
  return (
    <nav aria-label="Operaciones del proyecto" className="flex flex-wrap gap-2">
      {Object.entries(sections).map(([path, title]) => (
        <Link className="btn-secondary" key={path} to={`/proyectos/${project}/${path}`}>
          {title}
        </Link>
      ))}
    </nav>
  );
}

export function InstitutionalProjectWorkspace({ section }: { section: Section }) {
  const projectId = useParams().id ?? '';
  const path = entityPath('/projects', projectId);
  const { user } = useAuth();
  const query = useQuery({
    queryKey: [...workKey(path), 'project'],
    queryFn: ({ signal }) => request(path, projectSchema, { signal }),
  });
  const membership = useQuery({
    queryKey: [...workKey(path), 'membership', user?.id],
    enabled: Boolean(query.data && user),
    queryFn: async ({ signal }) => {
      try {
        return await request(`${path}/members/${user!.id}`, memberSchema, { signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
  const project = query.data;
  if (!project || !user) return <QueryStatus query={query} />;
  const roles = userRoles(user);
  const coordinator = roles.includes('coordinator') && user.id === project.coordinatorId;
  const owner = user.id === project.principalResearcherId;
  const manager = coordinator || roles.includes('admin');
  const grants = membership.data?.permissions ?? [];
  const writer = manager || owner || membership.data?.projectRole === 'RESEARCHER';
  const context = {
    path,
    project,
    manage: manager || owner,
    coordinator,
    evaluatorManager: manager,
    userId: user.id,
    grants: writer
      ? [
          ...grants,
          'PROJECT_WRITE',
          'ACTIVITY_WRITE',
          'MILESTONE_WRITE',
          'REPORT_WRITE',
          'PUBLICATION_WRITE',
        ]
      : grants,
  };
  return (
    <section className="space-y-5">
      <Link className="underline" to={`/proyectos/${project.id}`}>
        {project.title}
      </Link>
      <h1 className="text-2xl font-semibold">{sections[section]}</h1>
      <ProjectWorkspaceLinks project={project.id} />
      <QueryStatus query={membership} />
      {section === 'configuracion' && <Settings {...context} />}
      {section === 'colaboradores' && <Members {...context} />}
      {section === 'seguimiento' && <Progress {...context} />}
      {(section === 'actividades' || section === 'hitos') && (
        <WorkList
          key={section}
          {...context}
          type={section === 'actividades' ? 'activities' : 'milestones'}
        />
      )}
      {section === 'informe-final' && <FinalReport {...context} />}
      {section === 'publicaciones' && <Publications {...context} />}
    </section>
  );
}

function useCollection<T>(
  base: string,
  path: string,
  schema: z.ZodType<T>,
  filters: Record<string, string | boolean | undefined> = {},
  enabled = true,
) {
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: [...workKey(base), path, filters, cursors.at(-1)],
    enabled,
    queryFn: ({ signal }) =>
      request(path + params({ ...filters, cursor: cursors.at(-1) }), page(schema), { signal }),
  });
  return {
    query,
    pagination: (
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(cursor) => setCursors([...cursors, cursor])}
      />
    ),
    reset: () => setCursors([]),
  };
}

function Settings({ path, project, grants, coordinator, manage }: Context) {
  const next = projectStates[project.status] ?? [];
  const save = useSave(workKey(path), (form: FormData) =>
    write(
      path,
      projectSchema,
      'PATCH',
      {
        title: field(form, 'title'),
        abstractText: field(form, 'description'),
        startDate: field(form, 'start') || null,
        plannedEndDate: field(form, 'end'),
        ...(manage ? { progressMethod: field(form, 'method') } : {}),
        ...(coordinator ? { classification: field(form, 'classification') } : {}),
      },
      project.version,
    ),
  );
  const move = useSave(workKey(path), (form: FormData) =>
    write(
      `${path}/transitions`,
      projectSchema,
      'POST',
      { targetStatus: field(form, 'state'), reason: field(form, 'reason') },
      project.version,
    ),
  );
  return (
    <div className="max-w-2xl space-y-5">
      <p>Estado: {project.status}</p>
      {grants.includes('PROJECT_WRITE') && !['CLOSED', 'CANCELLED'].includes(project.status) && (
        <Form
          key={project.version}
          label="Guardar proyecto"
          submit={save.mutate}
          busy={save.isPending}
          error={save.error}
        >
          <Field name="title" label="Título" value={project.title} required maxLength={500} />
          <Field name="description" label="Resumen" value={project.abstractText} />
          <Field name="start" label="Inicio" value={project.startDate} type="date" />
          <Field
            name="end"
            label="Fin previsto"
            value={project.plannedEndDate}
            type="date"
            required
          />
          {manage && (
            <Select
              name="method"
              label="Cálculo de avance"
              value={project.progressMethod}
              options={['ACTIVITY_WEIGHT', 'MILESTONE_WEIGHT']}
              required
            />
          )}
          {coordinator && (
            <Select
              name="classification"
              label="Clasificación"
              value={project.classification}
              options={['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']}
              required
            />
          )}
        </Form>
      )}
      {coordinator && next.length > 0 && (
        <Form
          label="Cambiar estado del proyecto"
          submit={move.mutate}
          busy={move.isPending}
          error={move.error}
        >
          <Select name="state" label="Estado de destino" options={next} required />
          <Field name="reason" label="Motivo del cambio" maxLength={2000} />
        </Form>
      )}
      {move.isSuccess && <p role="status">Estado actualizado.</p>}
    </div>
  );
}

function StudentPermissions({
  projectPath,
  selected = [],
}: {
  projectPath: string;
  selected?: string[];
}) {
  const query = useQuery({
    queryKey: [...workKey(projectPath), 'student-permissions'],
    queryFn: ({ signal }) =>
      request(
        `${projectPath}/student-permissions`,
        z.object({ items: z.array(z.object({ code: z.string(), label: z.string() })) }),
        { signal },
      ),
  });
  return (
    <fieldset>
      <legend className="field-label">Permisos en el proyecto</legend>
      <QueryStatus query={query} />
      {!query.data && (
        <select required defaultValue="" aria-label="Catalogo de permisos no disponible">
          <option value="">No disponible</option>
        </select>
      )}
      {query.data?.items.map((permission) => (
        <label key={permission.code} className="flex gap-2">
          <input
            type="checkbox"
            name="permissions"
            value={permission.code}
            defaultChecked={selected.includes(permission.code)}
          />
          {permission.label}
        </label>
      ))}
    </fieldset>
  );
}

function MemberName({ projectId, userId }: { projectId: string; userId: string }) {
  const query = useQuery({
    queryKey: [
      'institutional',
      'project-workspace',
      `/projects/${projectId}`,
      'selector',
      'members',
    ],
    queryFn: ({ signal }) =>
      readAll(
        `/projects/${encodeURIComponent(projectId)}/members?limit=100`,
        z.object({ userId: id, displayName: z.string() }),
        signal,
      ),
  });
  return (
    <p>
      Responsable:{' '}
      {query.data?.find((person) => person.userId === userId)?.displayName ??
        'Nombre no disponible'}
    </p>
  );
}

function Members({ path, project, manage, evaluatorManager }: Context) {
  const { query, pagination } = useCollection(path, `${path}/members`, memberSchema);
  const allMembers = useQuery({
    queryKey: ['institutional', 'project-workspace', path, 'selector', 'members'],
    enabled: manage,
    queryFn: ({ signal }) =>
      readAll(
        `${path}/members?limit=100`,
        z.object({ userId: id, displayName: z.string() }),
        signal,
      ),
  });
  const add = useSave(workKey(path), (form: FormData) =>
    write(
      `${path}/members`,
      memberSchema,
      'POST',
      {
        userId: id.parse(field(form, 'user')),
        projectRole: 'STUDENT',
        permissions: form.getAll('permissions').map(String),
      },
      project.version,
    ),
  );
  const evaluators = useQuery({
    queryKey: ['institutional', 'project-workspace', path, 'evaluators'],
    enabled: evaluatorManager,
    queryFn: ({ signal }) => workflowApi.evaluators(signal),
  });
  const assignEvaluator = useSave(workKey(path), (form: FormData) =>
    write(
      `${path}/members`,
      memberSchema,
      'POST',
      {
        userId: id.parse(field(form, 'evaluator')),
        projectRole: 'EVALUATOR',
        permissions: [],
      },
      project.version,
    ),
  );
  return (
    <div className="space-y-4">
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin miembros registrados.</p>}
      {query.data?.items.map((member) => (
        <MemberRow
          key={`${member.userId}:${member.version}`}
          path={path}
          member={member}
          edit={
            manage &&
            member.userId !== project.principalResearcherId &&
            (member.projectRole !== 'EVALUATOR' || evaluatorManager)
          }
        />
      ))}
      {pagination}
      {evaluatorManager && (
        <Form
          label="Asignar evaluador al proyecto"
          submit={assignEvaluator.mutate}
          busy={assignEvaluator.isPending}
          success={assignEvaluator.isSuccess}
          error={assignEvaluator.error}
        >
          <QueryStatus query={evaluators} />
          {evaluators.data && allMembers.data && (
            <Select
              name="evaluator"
              label="Evaluador"
              required
              options={evaluators.data
                .filter(
                  (candidate) => !allMembers.data.some((member) => member.userId === candidate.id),
                )
                .map((candidate) => ({ value: candidate.id, label: candidate.displayName }))}
            />
          )}
        </Form>
      )}
      {manage && (
        <Form
          label="Agregar estudiante"
          submit={add.mutate}
          busy={add.isPending}
          success={add.isSuccess}
          error={add.error}
        >
          <QueryStatus query={allMembers} />
          {allMembers.data ? (
            <StudentSelect exclude={allMembers.data.map((member) => member.userId)} />
          ) : (
            <select required defaultValue="" aria-label="Estudiantes no disponibles">
              <option value="">No disponible</option>
            </select>
          )}
          <StudentPermissions projectPath={path} />
        </Form>
      )}
    </div>
  );
}

function MemberRow({ member, path, edit }: { member: Member; path: string; edit: boolean }) {
  const resource = `${path}/members/${member.userId}`;
  const change = useSave(workKey(path), (form: FormData) =>
    write(
      resource,
      memberSchema,
      'PATCH',
      {
        projectRole: member.projectRole,
        permissions: form.getAll('permissions').map(String),
      },
      member.version,
    ),
  );
  const remove = useSave(workKey(path), () =>
    write(resource, z.undefined(), 'DELETE', undefined, member.version),
  );
  return (
    <article className="rounded-lg border border-line p-4 space-y-3">
      <p className="break-all">
        {member.displayName ?? 'Nombre no disponible'} ·{' '}
        {member.projectRole === 'EVALUATOR' ? 'Evaluador' : member.projectRole} · {member.status}
      </p>
      {edit && (
        <details>
          <summary>Editar colaborador</summary>
          {member.projectRole === 'STUDENT' && (
            <Form
              label="Guardar permisos"
              submit={change.mutate}
              busy={change.isPending}
              error={change.error}
            >
              <StudentPermissions projectPath={path} selected={member.permissions} />
            </Form>
          )}
          <button
            className="btn-secondary mt-3"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Retirar colaborador
          </button>
          {remove.error && <p role="alert">{remove.error.message}</p>}
        </details>
      )}
    </article>
  );
}

function Progress({ path, project, coordinator }: Context) {
  const progress = useQuery({
    queryKey: [...workKey(path), 'progress'],
    queryFn: ({ signal }) =>
      request(
        `${path}/progress`,
        z.object({
          progressPercent: z.number(),
          completedWeight: z.number(),
          totalWeight: z.number(),
          calculationMethod: z.string(),
        }),
        { signal },
      ),
  });
  const history = useCollection(
    path,
    `${path}/history`,
    z.object({ id, toStatus: z.string(), changedAt: z.string(), reason: z.string().nullish() }),
  );
  const refresh = useSave(workKey(path), () =>
    write(
      `${path}/progress/recalculation`,
      z.object({ progressPercent: z.number() }),
      'POST',
      undefined,
      project.version,
    ),
  );
  return (
    <div className="space-y-4">
      <QueryStatus query={progress} />
      {progress.data && (
        <p>
          Avance calculado: {progress.data.progressPercent}% · Peso completado{' '}
          {progress.data.completedWeight} de {progress.data.totalWeight}
        </p>
      )}
      {coordinator && (
        <button
          className="btn-secondary"
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
        >
          Recalcular avance
        </button>
      )}
      {refresh.error && <p role="alert">{refresh.error.message}</p>}
      <h2 className="font-semibold">Historial de estados</h2>
      <QueryStatus query={history.query} />
      <ul>
        {history.query.data?.items.map((item) => (
          <li key={item.id}>
            {new Date(item.changedAt).toLocaleString('es-MX')} · {item.toStatus} {item.reason}
          </li>
        ))}
      </ul>
      {history.pagination}
    </div>
  );
}

function WorkList(props: Context & { type: 'activities' | 'milestones' }) {
  const { path, project, type, grants } = props;
  const activity = type === 'activities';
  const kind = activity ? 'actividad' : 'hito';
  const edit =
    grants.includes(activity ? 'ACTIVITY_WRITE' : 'MILESTONE_WRITE') &&
    ['APPROVED', 'ACTIVE', 'DELAYED'].includes(project.status);
  const [overdue, setOverdue] = useState(false);
  const { query, pagination, reset } = useCollection(path, `${path}/${type}`, workSchema, {
    overdue: overdue ? true : undefined,
  });
  const add = useSave(workKey(path), (form: FormData) =>
    write(`${path}/${type}`, workSchema, 'POST', workInput(form, activity, true), project.version),
  );
  return (
    <div className="space-y-4">
      <label>
        <input
          type="checkbox"
          checked={overdue}
          onChange={(event) => {
            setOverdue(event.target.checked);
            reset();
          }}
        />{' '}
        Mostrar solo vencidos
      </label>
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin resultados.</p>}
      {query.data?.items.map((item) => (
        <WorkRow
          key={`${item.id}:${item.version}`}
          context={props}
          item={item}
          type={type}
          edit={edit}
        />
      ))}
      {pagination}
      {edit && (
        <Form
          submit={add.mutate}
          label={`Crear ${kind}`}
          busy={add.isPending}
          success={add.isSuccess}
          error={add.error}
        >
          <WorkFields activity={activity} assign projectId={project.id} />
        </Form>
      )}
    </div>
  );
}

function workInput(form: FormData, activity: boolean, assign: boolean) {
  return {
    name: field(form, 'name'),
    description: field(form, 'description'),
    deadline: field(form, 'deadline'),
    ...(activity
      ? {
          startDate: field(form, 'start'),
          ...(assign
            ? {
                responsibleUserId: id.parse(field(form, 'responsible')),
                milestoneId: field(form, 'milestone') || null,
              }
            : {}),
        }
      : {}),
  };
}

function WorkFields({
  item,
  activity,
  assign,
  projectId,
}: {
  item?: Work;
  activity: boolean;
  assign: boolean;
  projectId: string;
}) {
  return (
    <>
      <Field name="name" label="Nombre" value={item?.name} required maxLength={250} />
      <Field name="description" label="Descripción" value={item?.description} />
      {activity && (
        <>
          <Field
            name="start"
            label="Fecha de inicio"
            type="date"
            value={item?.startDate}
            required
          />
          {assign && (
            <>
              <ProjectMemberSelect
                projectId={projectId}
                name="responsible"
                label="Miembro responsable"
                value={item?.responsibleUserId}
                required
              />
              <ProjectWorkSelect
                projectId={projectId}
                collection="milestones"
                name="milestone"
                label="Hito (opcional)"
                value={item?.milestoneId}
              />
            </>
          )}
        </>
      )}
      <Field name="deadline" label="Fecha límite" type="date" value={item?.deadline} required />
    </>
  );
}

function WorkRow({
  context,
  item,
  type,
  edit,
}: {
  context: Context;
  item: Work;
  type: 'activities' | 'milestones';
  edit: boolean;
}) {
  const { path, userId, project } = context;
  const resource = `${path}/${type}/${item.id}`;
  const activity = type === 'activities';
  const editable =
    (edit || (activity && item.responsibleUserId === userId)) &&
    ['APPROVED', 'ACTIVE', 'DELAYED'].includes(project.status) &&
    !['CANCELLED', 'COMPLETED'].includes(item.status);
  const patch = useSave(workKey(path), (form: FormData) =>
    write(resource, workSchema, 'PATCH', workInput(form, activity, edit), item.version),
  );
  const move = useSave(workKey(path), (form: FormData) =>
    write(
      `${resource}/transitions`,
      workSchema,
      'POST',
      { targetStatus: field(form, 'status'), reason: field(form, 'reason') },
      item.version,
    ),
  );
  const drop = useSave(workKey(path), () =>
    write(resource, z.undefined(), 'DELETE', undefined, item.version),
  );
  const next = [
    ...(workStates[item.status] ?? []),
    ...(item.status === 'IN_PROGRESS' ? [activity ? 'BLOCKED' : 'DELAYED'] : []),
  ];
  return (
    <article className="space-y-3 rounded-lg border border-line p-4">
      <h2 className="font-semibold">{item.name}</h2>
      <p>
        {item.status} · {item.deadline}
      </p>
      {item.responsibleUserId && (
        <MemberName projectId={project.id} userId={item.responsibleUserId} />
      )}
      {editable && (
        <details>
          <summary>Editar o cambiar estado</summary>
          <Form
            label="Guardar cambios de planificación"
            submit={patch.mutate}
            busy={patch.isPending}
            error={patch.error}
          >
            <WorkFields activity={activity} item={item} assign={edit} projectId={project.id} />
          </Form>
          {next.length > 0 && (
            <Form
              label="Actualizar estado"
              submit={move.mutate}
              busy={move.isPending}
              error={move.error}
            >
              <Select name="status" label="Nuevo estado" options={next} required />
              <Field name="reason" label="Motivo" />
            </Form>
          )}
          {edit && (
            <button
              className="btn-secondary"
              disabled={drop.isPending}
              onClick={() => drop.mutate()}
            >
              Eliminar {activity ? 'actividad' : 'hito'}
            </button>
          )}
          {drop.error && <p role="alert">{drop.error.message}</p>}
        </details>
      )}
      <EvidenceLinks
        path={path}
        resource={resource}
        item={item}
        edit={editable}
        activity={activity}
        projectId={project.id}
      />
    </article>
  );
}

function EvidenceLinks({
  path,
  resource,
  item,
  edit,
  activity,
  projectId,
}: {
  path: string;
  resource: string;
  item: Work;
  edit: boolean;
  activity: boolean;
  projectId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { query, pagination } = useCollection(path, `${resource}/evidence`, evidence, {}, expanded);
  const add = useSave(workKey(path), (form: FormData) =>
    write(
      `${resource}/evidence`,
      evidence,
      'POST',
      {
        documentId: id.parse(field(form, 'document')),
        documentVersion: Number(field(form, 'version')),
        description: field(form, 'description'),
      },
      item.version,
    ),
  );
  const remove = useSave(workKey(path), (value: string) =>
    write(`${resource}/evidence/${value}`, z.undefined(), 'DELETE', undefined, item.version),
  );
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>Evidencias</summary>
      {expanded && <QueryStatus query={query} />}
      <ul>
        {query.data?.items.map((linked) => (
          <li key={linked.id}>
            <Link className="underline" to={`/documentos/${linked.documentId}`}>
              {linked.description || linked.documentId}
            </Link>
            {edit && (
              <button
                className="btn-secondary"
                disabled={remove.isPending}
                onClick={() => remove.mutate(linked.documentId)}
              >
                Desvincular
              </button>
            )}
          </li>
        ))}
      </ul>
      {pagination}
      {remove.error && <p role="alert">{remove.error.message}</p>}
      {edit && (
        <>
          <Link
            className="underline"
            to={`/documentos/subir${params({ projectId, [activity ? 'activityId' : 'milestoneId']: item.id, type: 'EVIDENCE' })}`}
          >
            Cargar archivo de evidencia
          </Link>
          <Form
            label="Vincular evidencia"
            submit={add.mutate}
            busy={add.isPending}
            error={add.error}
          >
            <DocumentSelect
              name="document"
              label="Documento disponible"
              projectId={projectId}
              required
            />
            <Field name="version" label="Versión" value={1} type="number" min={1} required />
            <Field name="description" label="Descripción" maxLength={2000} />
          </Form>
        </>
      )}
    </details>
  );
}

function FinalReport({ path, project, grants, coordinator }: Context) {
  const resource = `${path}/final-report`;
  const query = useQuery({
    queryKey: [...workKey(path), 'final-report'],
    queryFn: async ({ signal }) => {
      try {
        return await request(resource, finalReport, { signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
  const report = query.data;
  const edit = grants.includes('REPORT_WRITE') && !['CANCELLED', 'CLOSED'].includes(project.status);
  const save = useSave(workKey(path), (form: FormData) =>
    write(
      resource,
      finalReport,
      'PUT',
      {
        documentId: id.parse(field(form, 'document')),
        documentVersion: Number(field(form, 'version')),
      },
      report?.version ?? project.version,
    ),
  );
  const submit = useSave(workKey(path), () =>
    write(`${resource}/submission`, finalReport, 'POST', undefined, report?.version),
  );
  const reopen = useSave(workKey(path), (form: FormData) =>
    write(
      `${resource}/reopening`,
      finalReport,
      'POST',
      { reason: field(form, 'reason') },
      report?.version,
    ),
  );
  return (
    <div className="space-y-4">
      <QueryStatus query={query} />
      {report && (
        <p>
          {report.status} ·{' '}
          <Link className="underline" to={`/documentos/${report.documentId}`}>
            Consultar documento
          </Link>
        </p>
      )}
      {query.data === null && <p>Aún no hay informe final asociado.</p>}
      {edit && report?.status !== 'SUBMITTED' && (
        <Link
          className="underline"
          to={`/documentos/subir${params({ projectId: project.id, type: 'FINAL_REPORT' })}`}
        >
          Cargar archivo de informe final
        </Link>
      )}
      {query.isSuccess && edit && report?.status !== 'SUBMITTED' && (
        <Form
          label="Asociar informe final"
          submit={save.mutate}
          busy={save.isPending}
          error={save.error}
        >
          <DocumentSelect
            name="document"
            label="Documento disponible"
            projectId={project.id}
            value={report?.documentId}
            required
          />
          <Field
            name="version"
            label="Versión del documento"
            value={report?.documentVersion ?? 1}
            type="number"
            min={1}
            required
          />
        </Form>
      )}
      {report && edit && report.status !== 'SUBMITTED' && (
        <button className="btn-primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
          Enviar informe final
        </button>
      )}
      {submit.error && <p role="alert">{submit.error.message}</p>}
      {coordinator && report?.status === 'SUBMITTED' && (
        <Form
          label="Reabrir informe"
          submit={reopen.mutate}
          busy={reopen.isPending}
          error={reopen.error}
        >
          <Field name="reason" label="Motivo" required maxLength={2000} />
        </Form>
      )}
    </div>
  );
}

function Publications({ path, project, grants }: Context) {
  const resource = `${path}/publications`;
  const { query, pagination } = useCollection(path, resource, publication);
  const edit =
    grants.includes('PUBLICATION_WRITE') && !['CANCELLED', 'CLOSED'].includes(project.status);
  const types = useQuery({
    queryKey: ['institutional', 'publication-types'],
    enabled: edit,
    queryFn: ({ signal }) =>
      request(
        '/reference/publication-types',
        z.object({ items: z.array(z.object({ code: z.string() })) }),
        { signal },
      ),
  });
  const options = types.data?.items.map(({ code }) => code) ?? [];
  const add = useSave(workKey(path), (form: FormData) =>
    write(resource, publication, 'POST', publicationInput(form), project.version),
  );
  return (
    <div className="space-y-4">
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin publicaciones.</p>}
      {query.data?.items.map((item) => (
        <PublicationRow
          key={`${item.id}:${item.version}`}
          path={path}
          item={item}
          edit={edit}
          options={options}
        />
      ))}
      {pagination}
      {edit && (
        <>
          <QueryStatus query={types} />
          {types.data && (
            <Form
              label="Registrar publicación"
              submit={add.mutate}
              busy={add.isPending}
              error={add.error}
              success={add.isSuccess}
            >
              <PublicationFields options={options} projectId={project.id} />
            </Form>
          )}
        </>
      )}
    </div>
  );
}

function publicationInput(form: FormData) {
  return {
    title: field(form, 'title'),
    type: field(form, 'type'),
    authors: field(form, 'authors')
      .split(';')
      .map((value) => value.trim())
      .filter(Boolean),
    doi: field(form, 'doi') || null,
    publicationDate: field(form, 'date') || null,
    url: field(form, 'url') || null,
    journalOrVenue: field(form, 'venue') || null,
    documentId: field(form, 'document') || null,
  };
}

function PublicationFields({
  item,
  options,
  projectId,
}: {
  item?: z.infer<typeof publication>;
  options: string[];
  projectId?: string;
}) {
  return (
    <>
      <Field name="title" label="Título de la publicación" value={item?.title} required />
      <Select
        name="type"
        label="Tipo de publicación"
        options={options}
        value={item?.publicationType}
        required
      />
      <Field
        name="authors"
        label="Autores separados por punto y coma"
        value={item?.authors.join('; ')}
        required
      />
      <Field name="doi" label="DOI" value={item?.doi} />
      <Field name="date" label="Fecha de publicación" value={item?.publicationDate} type="date" />
      <Field name="url" label="URL de publicación" value={item?.url} type="url" />
      <Field name="venue" label="Revista o evento" value={item?.journalOrVenue} />
      <DocumentSelect
        name="document"
        label="Documento de respaldo"
        projectId={projectId}
        value={item?.documentId}
      />
    </>
  );
}

function PublicationRow({
  path,
  item,
  edit,
  options,
}: {
  path: string;
  item: z.infer<typeof publication>;
  edit: boolean;
  options: string[];
}) {
  const resource = `${path}/publications/${item.id}`;
  const save = useSave(workKey(path), (form: FormData) =>
    write(resource, publication, 'PATCH', publicationInput(form), item.version),
  );
  const remove = useSave(workKey(path), () =>
    write(resource, z.undefined(), 'DELETE', undefined, item.version),
  );
  return (
    <article className="rounded-lg border border-line p-4">
      <h2 className="font-semibold">{item.title}</h2>
      <p>
        {item.publicationType} · {item.authors.join(', ')}
      </p>
      {edit && options.length > 0 && (
        <details>
          <summary>Editar publicación</summary>
          <Form
            label="Guardar publicación"
            submit={save.mutate}
            busy={save.isPending}
            error={save.error}
          >
            <PublicationFields item={item} options={options} projectId={path.split('/')[2]} />
          </Form>
          <button
            className="btn-secondary"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Eliminar publicación
          </button>
          {remove.error && <p role="alert">{remove.error.message}</p>}
        </details>
      )}
    </article>
  );
}
