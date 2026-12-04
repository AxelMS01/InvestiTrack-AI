import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '../../api/http-client';
import { downloadExport, id, page, params, write } from '../../api/institutional';
import { CursorNavigation, Field, Form, QueryStatus, Select } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';
import { EntitySelect, UserSelect } from '../shared/entity-select';

const key = ['institutional', 'audit'] as const;
const job = z.object({ id, status: z.string(), recordCount: z.number().nullish() });
const event = z.object({
  id,
  occurredAt: z.string(),
  action: z.string(),
  outcome: z.string(),
  sourceService: z.string(),
  correlationId: z.string().nullish(),
  actor: z.object({ id: z.string(), type: z.string() }),
  resource: z.object({ id: id.nullish(), type: z.string() }),
});
const filters = [
  { name: 'action', label: 'Acción' },
  { name: 'sourceService', label: 'Servicio' },
  { name: 'from', label: 'Desde', type: 'date' },
  { name: 'to', label: 'Hasta', type: 'date' },
];

export function InstitutionalAuditPage() {
  const [criteria, setCriteria] = useState<Record<string, string>>({});
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const [jobId, setJobId] = useState<string>();
  const query = useQuery({
    queryKey: [...key, criteria, cursors.at(-1)],
    queryFn: ({ signal }) =>
      request(`/audit-events${params({ ...criteria, cursor: cursors.at(-1) })}`, page(event), {
        signal,
      }),
  });
  const detail = useQuery({
    queryKey: [...key, 'detail', selected],
    enabled: Boolean(selected),
    queryFn: ({ signal }) => request(`/audit-events/${selected}`, event, { signal }),
  });
  const currentJob = useQuery({
    queryKey: [...key, 'job', jobId],
    enabled: Boolean(jobId),
    queryFn: ({ signal }) => request(`/audit-export-jobs/${jobId}`, job, { signal }),
    refetchInterval: (value) =>
      ['QUEUED', 'RUNNING'].includes(value.state.data?.status ?? '') ? 3000 : false,
  });
  const exportJob = useSave(key, async () => {
    const created = await write('/audit-export-jobs', job, 'POST', {
      filters: Object.fromEntries(Object.entries(criteria).filter(([, value]) => value)),
    });
    setJobId(created.id);
  });
  const download = useSave(key, (value: string) =>
    downloadExport(`/audit-export-jobs/${value}`, `auditoria-${value}.csv`),
  );
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Auditoría institucional</h1>
      <Form
        label="Buscar en auditoría"
        submit={(form) => {
          setCriteria(
            Object.fromEntries(
              [...filters.map(({ name }) => name), 'outcome', 'actorId', 'projectId'].map(
                (name) => [name, field(form, name)],
              ),
            ),
          );
          setCursors([]);
          setSelected(undefined);
        }}
      >
        <UserSelect name="actorId" label="Persona" />
        <EntitySelect collection="projects" name="projectId" label="Proyecto" />
        {filters.map((item) => (
          <Field key={item.name} {...item} />
        ))}
        <Select name="outcome" label="Resultado" options={['SUCCESS', 'FAILURE', 'DENIED']} />
      </Form>
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin registros para estos filtros.</p>}
      <ul className="divide-y divide-line">
        {query.data?.items.map((row) => (
          <li className="py-3" key={row.id}>
            <button className="underline" onClick={() => setSelected(row.id)}>
              {row.action}
            </button>
            <p>
              {new Date(row.occurredAt).toLocaleString('es-MX')} · {row.sourceService} ·{' '}
              {row.outcome}
            </p>
          </li>
        ))}
      </ul>
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(value) => setCursors([...cursors, value])}
      />
      {selected && (
        <section className="rounded border border-line p-4">
          <h2 className="font-semibold">Detalle del registro</h2>
          <QueryStatus query={detail} />
          {detail.data && (
            <dl>
              <dt>Actor</dt>
              <dd>
                {detail.data.actor.type} · {detail.data.actor.id}
              </dd>
              <dt>Recurso</dt>
              <dd>
                {detail.data.resource.type} {detail.data.resource.id}
              </dd>
              <dt>Correlación</dt>
              <dd>{detail.data.correlationId}</dd>
            </dl>
          )}
        </section>
      )}
      <button
        className="btn-primary"
        disabled={exportJob.isPending}
        onClick={() => exportJob.mutate()}
      >
        Generar exportación de auditoría
      </button>
      {jobId && <QueryStatus query={currentJob} />}
      {currentJob.data && (
        <p>
          Exportación: {currentJob.data.status} {currentJob.data.recordCount ?? ''}
        </p>
      )}
      {jobId && currentJob.data?.status === 'COMPLETED' && (
        <button
          className="btn-secondary"
          disabled={download.isPending}
          onClick={() => download.mutate(jobId)}
        >
          Descargar auditoría CSV
        </button>
      )}
      {(exportJob.error || download.error) && (
        <p role="alert">{(exportJob.error ?? download.error)?.message}</p>
      )}
    </section>
  );
}
