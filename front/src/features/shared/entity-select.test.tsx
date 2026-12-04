import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  EntitySelect,
  ProjectWorkSelect,
  StudentSelect,
  ProjectMemberSelect,
} from './entity-select';
import { request } from '../../api/http-client';

vi.mock('../../api/http-client', () => ({ request: vi.fn() }));

it('muestra nombres de todas las paginas autorizadas y conserva el identificador como valor', async () => {
  vi.mocked(request)
    .mockResolvedValueOnce({
      items: [{ id: 'a', title: 'Investigacion marina' }],
      page: { hasMore: true, nextCursor: 'next' },
    })
    .mockResolvedValueOnce({
      items: [{ id: 'b', title: 'Proyecto forestal' }],
      page: { hasMore: false, nextCursor: null },
    });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form aria-label="filtro">
        <EntitySelect collection="projects" name="project" label="Proyecto" />
      </form>
    </QueryClientProvider>,
  );
  const select = await screen.findByLabelText('Proyecto');
  expect(screen.getByRole('option', { name: 'Investigacion marina' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Proyecto forestal' })).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(
    '/projects?limit=100&cursor=next',
    expect.anything(),
    expect.anything(),
  );
  await userEvent.selectOptions(select, 'b');
  expect(
    new FormData(screen.getByRole('form', { name: 'filtro' }) as HTMLFormElement).get('project'),
  ).toBe('b');
  client.clear();
});

it('conserva el hito anterior si no aparece en la lista autorizada', async () => {
  vi.mocked(request)
    .mockReset()
    .mockResolvedValueOnce({ items: [], page: { hasMore: false, nextCursor: null } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form aria-label="actividad">
        <ProjectWorkSelect
          projectId="project"
          collection="milestones"
          name="milestone"
          label="Hito"
          value="previous"
        />
      </form>
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('option', { name: 'Hito anterior no disponible' }),
  ).toBeInTheDocument();
  expect(
    new FormData(screen.getByRole('form', { name: 'actividad' }) as HTMLFormElement).get(
      'milestone',
    ),
  ).toBe('previous');
  client.clear();
});

it('muestra estudiantes disponibles por nombre y envia su identificador', async () => {
  vi.mocked(request)
    .mockReset()
    .mockResolvedValueOnce({
      items: [
        { id: 'one', displayName: 'Ana Perez' },
        { id: 'two', displayName: 'Luis Lopez' },
      ],
      page: { hasMore: false, nextCursor: null },
    });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form aria-label="estudiante">
        <StudentSelect exclude={['one']} />
      </form>
    </QueryClientProvider>,
  );
  const option = await screen.findByRole('option', { name: 'Luis Lopez' });
  expect(screen.queryByRole('option', { name: 'Ana Perez' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Estudiante'), option);
  expect(
    new FormData(screen.getByRole('form', { name: 'estudiante' }) as HTMLFormElement).get('user'),
  ).toBe('two');
  expect(request).toHaveBeenCalledWith(
    '/users?role=STUDENT&status=ACTIVE&limit=100',
    expect.anything(),
    expect.anything(),
  );
  client.clear();
});

it('selecciona el miembro responsable conservando el valor de edicion', async () => {
  vi.mocked(request)
    .mockReset()
    .mockResolvedValueOnce({
      items: [
        { userId: 'one', displayName: 'Ana Perez' },
        { userId: 'two', displayName: 'Luis Lopez' },
      ],
      page: { hasMore: false, nextCursor: null },
    });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form aria-label="responsable">
        <ProjectMemberSelect
          projectId="p"
          name="responsible"
          label="Responsable"
          value="two"
          required
        />
      </form>
    </QueryClientProvider>,
  );
  await screen.findByRole('option', { name: 'Luis Lopez' });
  expect(
    new FormData(screen.getByRole('form', { name: 'responsable' }) as HTMLFormElement).get(
      'responsible',
    ),
  ).toBe('two');
  client.clear();
});
