import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { request } from '../../api/http-client';
import { downloadExport, id, page, params, write } from '../../api/institutional';
import { CursorNavigation, Field, Form, QueryStatus, Select } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';
import { EntitySelect } from '../shared/entity-select';

const key = ['institutional', 'reporting'] as const;
const deadline = z.object({
  resourceId: id,
  resourceType: z.string(),
  resourceName: z.string(),
  projectId: id,
  projectTitle: z.string(),
  deadline: z.string(),
  deadlineState: z.string(),
});
const dashboard = z.object({
  asOf: z.string().nullish(),
  counts: z.record(z.string(), z.number()),
  projectsByStatus: z.array(z.object({ status: z.string(), count: z.number() })).optional(),
  averageProgressPercent: z.number().optional(),
  upcomingDeadlines: z.array(deadline).optional(),
});
const definition = z.object({ code: z.string(), name: z.string(), description: z.string() });
const job = z.object({
  id,
  status: z.string(),
  reportCode: z.string(),
  expiresAt: z.string().nullish(),
  failureCode: z.string().nullish(),
});
const counts: Record<string, string> = {
  activeProjects: 'Proyectos activos',
  delayedProjects: 'Proyectos retrasados',
  upcomingMilestones: 'Hitos próximos',
  completedMilestones: 'Hitos completados',
  pendingEvaluations: 'Evaluaciones pendientes',
  completedEvaluations: 'Evaluaciones completadas',
};
const states = ['APPROVED', 'ACTIVE', 'DELAYED', 'COMPLETED', 'CLOSED', 'CANCELLED'];

export function ReportingDashboard({ view }: { view: 'researcher' | 'coordinator' | 'evaluator' }) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: [...key, 'dashboard', view, filters],
    queryFn: ({ signal }) =>
      request(`/dashboards/${view}${params(filters)}`, dashboard, { signal }),
    refetchInterval: 15000,
  });
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Indicadores institucionales</h2>
      <Form
        label="Aplicar filtros al panel"
        submit={(data) =>
          setFilters({
            researchArea: field(data, 'area'),
            status: field(data, 'status'),
            from: field(data, 'from'),
            to: field(data, 'to'),
          })
        }
      >
        <Field name="area" label="Código de área" />
        <Select name="status" label="Estado del proyecto" options={states} />
        <Field name="from" label="Desde" type="date" />
        <Field name="to" label="Hasta" type="date" />
      </Form>
      <QueryStatus query={query} />
      {query.data && (
        <>
          {query.data.asOf ? (
            <p className="text-sm text-muted">
              Proyección actualizada {new Date(query.data.asOf).toLocaleString('es-MX')}
            </p>
          ) : (
            <p>Todavía no hay proyecciones disponibles.</p>
          )}
          <dl className="grid gap-3 sm:grid-cols-3">
            {Object.entries(query.data.counts).map(([name, value]) => (
              <div key={name} className="rounded border border-line p-3">
                <dt>{counts[name] ?? name}</dt>
                <dd className="text-xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {query.data.averageProgressPercent !== undefined && (
            <p>
              Avance promedio:{' '}
              {query.data.averageProgressPercent.toLocaleString('es-MX', {
                maximumFractionDigits: 2,
              })}
              %
            </p>
          )}
          {query.data.projectsByStatus && (
            <ul>
              {query.data.projectsByStatus.map((row) => (
                <li key={row.status}>
                  {row.status}: {row.count}
                </li>
              ))}
            </ul>
          )}
          {query.data.upcomingDeadlines && (
            <>
              <h3 className="font-semibold">Fechas próximas y vencidas</h3>
              <DeadlineRows rows={query.data.upcomingDeadlines} />
              <Link className="underline" to="/actividades/calendario">
                Consultar calendario
              </Link>
            </>
          )}
        </>
      )}
    </section>
  );
}

function DeadlineRows({ rows }: { rows: z.infer<typeof deadline>[] }) {
  return rows.length ? (
    <ul className="divide-y divide-line">
      {rows.map((row) => (
        <li key={row.resourceId} className="py-2">
          <Link
            className="underline"
            to={`/proyectos/${row.projectId}/${row.resourceType === 'ACTIVITY' ? 'actividades' : 'hitos'}`}
          >
            {row.resourceName}
          </Link>{' '}
          · {row.projectTitle} · {row.deadline} · {row.deadlineState}
        </li>
      ))}
    </ul>
  ) : (
    <p>Sin fechas para estos filtros.</p>
  );
}

export function InstitutionalDeadlinesPage() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: [...key, 'deadlines', filters, cursors.at(-1)],
    queryFn: ({ signal }) =>
      request(`/deadlines${params({ ...filters, cursor: cursors.at(-1) })}`, page(deadline), {
        signal,
      }),
  });
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Calendario institucional</h1>
      <Form
        label="Filtrar fechas"
        submit={(form) => {
          setFilters({
            state: field(form, 'state'),
            type: field(form, 'type'),
            from: field(form, 'from'),
            to: field(form, 'to'),
          });
          setCursors([]);
        }}
      >
        <Select
          name="state"
          label="Estado de la fecha"
          options={['UPCOMING', 'OVERDUE', 'FUTURE', 'COMPLETED']}
        />
        <Select name="type" label="Tipo de recurso" options={['ACTIVITY', 'MILESTONE']} />
        <Field name="from" label="Desde" type="date" />
        <Field name="to" label="Hasta" type="date" />
      </Form>
      <QueryStatus query={query} />
      {query.data && <DeadlineRows rows={query.data.items} />}
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(value) => setCursors([...cursors, value])}
      />
    </section>
  );
}

export function InstitutionalReportsPage() {
  const definitions = useQuery({
    queryKey: [...key, 'definitions'],
    queryFn: ({ signal }) => request('/report-definitions', page(definition), { signal }),
  });
  const [selected, setSelected] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const jobs = useQuery({
    queryKey: [...key, 'jobs', cursors.at(-1)],
    queryFn: ({ signal }) =>
      request(`/report-jobs${params({ cursor: cursors.at(-1) })}`, page(job), { signal }),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => ['QUEUED', 'RUNNING'].includes(item.status))
        ? 3000
        : false,
  });
  const create = useSave([...key, 'jobs'], (form: FormData) => {
    const parameters: Record<string, string | string[]> = {};
    if (field(form, 'project')) parameters.projectIds = [id.parse(field(form, 'project'))];
    if (selected === 'PROJECT_PORTFOLIO_STATUS') {
      if (field(form, 'status')) parameters.status = [field(form, 'status')];
      if (field(form, 'area')) parameters.researchArea = field(form, 'area');
    } else if (selected === 'PROJECT_DEADLINES') {
      for (const name of ['type', 'state', 'from', 'to'])
        if (field(form, name)) parameters[name] = field(form, name);
    }
    return write('/report-jobs', job, 'POST', { reportCode: selected, format: 'CSV', parameters });
  });
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Reportes institucionales</h1>
      <QueryStatus query={definitions} />
      {definitions.data?.items.length === 0 && (
        <p>Tu cuenta no tiene definiciones de exportación habilitadas.</p>
      )}
      {definitions.data && definitions.data.items.length > 0 && (
        <>
          <label className="field-label">
            Reporte
            <select
              className="input"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Selecciona</option>
              {definitions.data.items.map((value) => (
                <option key={value.code} value={value.code}>
                  {value.name}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <Form
              label="Generar CSV"
              submit={create.mutate}
              busy={create.isPending}
              success={create.isSuccess}
              error={create.error}
            >
              <p>{definitions.data.items.find((value) => value.code === selected)?.description}</p>
              <EntitySelect collection="projects" name="project" label="Proyecto (opcional)" />
              {selected === 'PROJECT_PORTFOLIO_STATUS' && (
                <>
                  <Select name="status" label="Estado del proyecto" options={states} />
                  <Field name="area" label="Código de área" />
                </>
              )}
              {selected === 'PROJECT_DEADLINES' && (
                <>
                  <Select name="type" label="Tipo de recurso" options={['ACTIVITY', 'MILESTONE']} />
                  <Select
                    name="state"
                    label="Estado del plazo"
                    options={['UPCOMING', 'OVERDUE', 'FUTURE', 'COMPLETED']}
                  />
                  <Field name="from" label="Desde" type="date" />
                  <Field name="to" label="Hasta" type="date" />
                </>
              )}
            </Form>
          )}
        </>
      )}
      <h2 className="font-semibold">Solicitudes de exportación</h2>
      <QueryStatus query={jobs} />
      {jobs.data?.items.length === 0 && <p>Sin solicitudes.</p>}
      <ul>
        {jobs.data?.items.map((item) => (
          <ReportJob key={item.id} item={item} />
        ))}
      </ul>
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={jobs.data?.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(value) => setCursors([...cursors, value])}
      />
    </section>
  );
}

function ReportJob({ item }: { item: z.infer<typeof job> }) {
  const path = `/report-jobs/${item.id}`;
  const download = useSave([...key, 'jobs'], () => downloadExport(path, `reporte-${item.id}.csv`));
  const cancel = useSave([...key, 'jobs'], () => write(path, z.undefined(), 'DELETE'));
  return (
    <li className="space-x-3 py-3">
      <span>
        {item.reportCode} · {item.status} {item.failureCode}
      </span>
      {item.status === 'COMPLETED' && (
        <button
          className="btn-secondary"
          disabled={download.isPending}
          onClick={() => download.mutate()}
        >
          Descargar reporte CSV
        </button>
      )}
      {['QUEUED', 'RUNNING'].includes(item.status) && (
        <button
          className="btn-secondary"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate()}
        >
          Cancelar solicitud
        </button>
      )}
      {(download.error || cancel.error) && (
        <p role="alert">{(download.error ?? cancel.error)?.message}</p>
      )}
    </li>
  );
}
