import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

vi.mock('../../api/http-client', () => ({
  request: vi
    .fn()
    .mockResolvedValue({ items: [{ code: 'RESEARCHER', name: 'Investigador', assignable: true }] }),
  apiResponse: vi.fn(),
}));
vi.mock('../../api/institutional', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/institutional')>()),
  write: vi.fn().mockResolvedValue({ id: '123', version: 1 }),
}));

import { write } from '../../api/institutional';
import { InstitutionalCreateUserPage } from './institutional-pages';

it('valida la confirmación y registra sin solicitar sujeto', async () => {
  const user = userEvent.setup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <InstitutionalCreateUserPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('option', { name: 'Investigador' });
  expect(screen.queryByLabelText('Sujeto de Keycloak')).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Nombre de usuario'), 'researcher');
  await user.type(screen.getByLabelText('Nombre', { exact: true }), 'Investigadora');
  await user.type(screen.getByLabelText('Correo', { exact: true }), 'user@example.org');
  await user.selectOptions(screen.getByLabelText('Rol'), 'RESEARCHER');
  await user.type(screen.getByLabelText('Contraseña temporal'), 'temporary123');
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'different123');
  await user.click(screen.getByRole('button', { name: 'Registrar usuario' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden');
  expect(write).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Confirmar contraseña'));
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'temporary123');
  await user.click(screen.getByRole('button', { name: 'Registrar usuario' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    'La cuenta y el perfil se registraron',
  );
  expect(write).toHaveBeenCalledWith(
    '/users',
    expect.anything(),
    'POST',
    expect.objectContaining({
      username: 'researcher',
      temporaryPassword: 'temporary123',
      roles: ['RESEARCHER'],
    }),
  );
  client.clear();
});
