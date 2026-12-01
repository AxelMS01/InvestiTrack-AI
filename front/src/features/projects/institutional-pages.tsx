import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { workflowApi } from '../../api/institutional-workflow.api';
import { AsyncState, EmptyState } from '../../components/ui';
import { ProjectWorkspaceLinks } from './institutional-workspace';
import { CursorNavigation, Field, Form, Select } from '../shared/institutional-ui';
import { field } from '../shared/institutional-forms';

const projectStatus: Record<string, string> = {
  APPROVED: 'Aprobado',
  ACTIVE: 'En ejecución',
  DELAYED: 'Atrasado',
  COMPLETED: 'Finalizado',
  CLOSED: 'Cerrado',
  CANCELLED: 'Cancelado',
};

export function InstitutionalProjectsPage({ openSection }: { openSection?: string } = {}) {
  const [filters, setFilters] = useState({ q: '', status: '' });
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: ['institutional', 'projects', filters, cursors.at(-1)],
    queryFn: ({ signal }) =>
      workflowApi.projectPage({ ...filters, cursor: cursors.at(-1) }, signal),
    refetchInterval: 5000,
  });
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Proyectos</h1>
      <Form
        label="Buscar proyectos"
        submit={(form) => {
          setFilters({ q: field(form, 'q'), status: field(form, 'status') });
          setCursors([]);
        }}
      >
        <Field name="q" label="Título del proyecto" type="search" />
        <Select
          name="status"
          label="Estado del proyecto"
          options={Object.entries(projectStatus).map(([value, label]) => ({ value, label }))}
        />
      </Form>
      {(query.isPending || query.error) && (
        <AsyncState
          loading={query.isPending}
          error={query.error ?? undefined}
          retry={() => void query.refetch()}
        />
      )}
      {query.data?.items.length === 0 && (
        <EmptyState
          title="Sin proyectos disponibles"
          description="Los proyectos aparecen después de que se procesa la aprobación de una propuesta."
        />
      )}
      <ul className="space-y-3">
        {query.data?.items.map((project) => (
          <li key={project.id} className="rounded-xl border border-line p-4">
            <Link
              className="font-semibold underline"
              to={'/proyectos/' + project.id + (openSection ? `/${openSection}` : '')}
            >
              {project.title}
            </Link>
            <p className="text-sm text-muted">{projectStatus[project.status] ?? project.status}</p>
          </li>
        ))}
      </ul>
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.page.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(cursor) => setCursors([...cursors, cursor])}
      />
    </section>
  );
}

export function InstitutionalProjectDetailPage() {
  const id = useParams().id ?? '';
  const query = useQuery({
    queryKey: ['institutional', 'project', id],
    queryFn: ({ signal }) => workflowApi.project(id, signal),
  });
  const project = query.data;
  if (!project)
    return (
      <AsyncState
        loading={query.isPending}
        error={query.error ?? undefined}
        retry={() => void query.refetch()}
      />
    );
  return (
    <section className="space-y-5">
      <Link className="underline" to="/proyectos">
        Proyectos
      </Link>
      <h1 className="text-2xl font-semibold">{project.title}</h1>
      <ProjectWorkspaceLinks project={project.id} />
      <Link className="underline" to={`/documentos?projectId=${project.id}`}>
        Documentos del proyecto
      </Link>
      <p>{project.abstractText}</p>
      <dl className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
        <div>
          <dt className="field-label">Estado</dt>
          <dd>{projectStatus[project.status] ?? project.status}</dd>
        </div>
        <div>
          <dt className="field-label">Folio</dt>
          <dd className="break-all">{project.projectNumber}</dd>
        </div>
        <div>
          <dt className="field-label">Fin previsto</dt>
          <dd>{project.plannedEndDate}</dd>
        </div>
        <div>
          <dt className="field-label">Avance</dt>
          <dd>{project.progressPercent}%</dd>
        </div>
      </dl>
    </section>
  );
}
