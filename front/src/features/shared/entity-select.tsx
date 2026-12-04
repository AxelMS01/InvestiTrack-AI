import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { id } from '../../api/institutional';
import { readAll } from '../../api/institutional-workflow.api';
import { QueryStatus, Select } from './institutional-ui';

const namedEntity = z.object({ id, title: z.string() });

/** Lists only resources returned by the authenticated caller's existing API scope. */
export function EntitySelect({
  collection,
  name,
  label,
  value,
  required,
}: {
  collection: 'projects' | 'proposals';
  name: string;
  label: string;
  value?: string;
  required?: boolean;
}) {
  const query = useQuery({
    queryKey: ['institutional', 'selector', collection],
    queryFn: ({ signal }) => readAll(`/${collection}?limit=100`, namedEntity, signal),
  });
  return (
    <>
      <QueryStatus query={query} />
      {query.data ? (
        <Select
          name={name}
          label={label}
          value={value}
          required={required}
          options={[
            ...(value && !query.data.some((row) => row.id === value)
              ? [{ value, label: 'Seleccion anterior no disponible' }]
              : []),
            ...query.data.map(({ id, title }) => ({ value: id, label: title })),
          ]}
        />
      ) : value ? (
        <input type="hidden" name={name} value={value} />
      ) : null}
    </>
  );
}

const namedWork = z.object({ id, name: z.string() });

export function ProjectWorkSelect({
  projectId,
  collection,
  name,
  label,
  value,
}: {
  projectId: string;
  collection: 'activities' | 'milestones';
  name: string;
  label: string;
  value?: string | null;
}) {
  const query = useQuery({
    queryKey: ['institutional', 'selector', 'project-work', projectId, collection],
    queryFn: ({ signal }) =>
      readAll(
        `/projects/${encodeURIComponent(projectId)}/${collection}?limit=100`,
        namedWork,
        signal,
      ),
  });
  return (
    <>
      <QueryStatus query={query} />
      {query.data ? (
        <Select
          name={name}
          label={label}
          value={value ?? undefined}
          options={[
            ...(value && !query.data.some((row) => row.id === value)
              ? [{ value, label: 'Hito anterior no disponible' }]
              : []),
            ...query.data.map((row) => ({ value: row.id, label: row.name })),
          ]}
        />
      ) : value ? (
        <input type="hidden" name={name} value={value} />
      ) : null}
    </>
  );
}

/** Documents returned by the caller's existing authorization scope. */
export function DocumentSelect({
  name,
  label,
  value,
  required,
  projectId,
  proposalId,
  multiple,
}: {
  name: string;
  label: string;
  value?: string | string[] | null;
  required?: boolean;
  projectId?: string;
  proposalId?: string;
  multiple?: boolean;
}) {
  const query = useQuery({
    queryKey: ['institutional', 'selector', 'documents', projectId, proposalId],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ limit: '100' });
      if (projectId) params.set('projectId', projectId);
      if (proposalId) params.set('proposalId', proposalId);
      return readAll(`/documents?${params}`, z.object({ id, logicalName: z.string() }), signal);
    },
  });
  const selected = Array.isArray(value) ? value : value ? [value] : [];
  return (
    <>
      <QueryStatus query={query} />
      {!query.data && (
        <label className="field-label">
          {label}
          <select className="input" required defaultValue="" aria-label={label}>
            <option value="">Documentos no disponibles</option>
          </select>
        </label>
      )}
      {query.data && (
        <label className="field-label">
          {label}
          <select
            name={name}
            className="input"
            multiple={multiple}
            required={required}
            defaultValue={multiple ? selected : (selected[0] ?? '')}
          >
            {!multiple && <option value="">Selecciona</option>}
            {selected
              .filter((v) => !query.data.some((row) => row.id === v))
              .map((v) => (
                <option key={v} value={v}>
                  Documento anterior no disponible
                </option>
              ))}
            {query.data.map((row) => (
              <option key={row.id} value={row.id}>
                {row.logicalName}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

export function StudentSelect({
  name = 'user',
  label = 'Estudiante',
  required = true,
  exclude = [],
}: {
  name?: string;
  label?: string;
  required?: boolean;
  exclude?: string[];
}) {
  const query = useQuery({
    queryKey: ['institutional', 'selector', 'active-students'],
    queryFn: ({ signal }) =>
      readAll(
        '/users?role=STUDENT&status=ACTIVE&limit=100',
        z.object({ id, displayName: z.string() }),
        signal,
      ),
  });
  return (
    <>
      <QueryStatus query={query} />
      <Select
        name={name}
        label={label}
        required={required}
        options={(query.data ?? [])
          .filter((person) => !exclude.includes(person.id))
          .map((person) => ({ value: person.id, label: person.displayName }))}
      />
    </>
  );
}

export function ProjectMemberSelect({
  projectId,
  name,
  label,
  value,
  required,
}: {
  projectId: string;
  name: string;
  label: string;
  value?: string | null;
  required?: boolean;
}) {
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
    <>
      <QueryStatus query={query} />
      {query.data ? (
        <Select
          key="loaded"
          name={name}
          label={label}
          required={required}
          value={value ?? undefined}
          options={query.data.map((person) => ({
            value: person.userId,
            label: person.displayName,
          }))}
        />
      ) : (
        <Select name={name} label={label} required options={[]} />
      )}
    </>
  );
}

export function UserSelect({ name, label }: { name: string; label: string }) {
  const query = useQuery({
    queryKey: ['institutional', 'selector', 'active-users'],
    queryFn: ({ signal }) =>
      readAll('/users?status=ACTIVE&limit=100', z.object({ id, displayName: z.string() }), signal),
  });
  return (
    <>
      <QueryStatus query={query} />
      <Select
        name={name}
        label={label}
        options={(query.data ?? []).map((person) => ({
          value: person.id,
          label: person.displayName,
        }))}
      />
    </>
  );
}
