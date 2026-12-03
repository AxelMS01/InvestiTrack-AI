import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

vi.mock('../../api/http-client', () => ({
  request: vi.fn(async (path: string) =>
    path.startsWith('/users')
      ? { items: [{ id: 'user-1', displayName: 'Ana', email: 'ana@example.org', status: 'ACTIVE', roles: ['RESEARCHER'] }] }
      : { items: [] },
  ),
  apiResponse: vi.fn(),
}));

import { InstitutionalUsersPage } from './institutional-pages';

it('distingue la asignación de roles del directorio de usuarios', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><InstitutionalUsersPage roleAssignment /></MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Asignación de roles' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Crear usuario' })).not.toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Administrar roles' })).toHaveAttribute(
    'href', '/usuarios/user-1#roles',
  );
  client.clear();
});
