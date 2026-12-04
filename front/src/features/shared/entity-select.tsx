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
