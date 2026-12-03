import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ user: null, retry: vi.fn() }) }));
vi.mock('../../api/http-client', () => ({
  request: vi.fn(async (path: string) => path === '/roles'
    ? { items: [] }
    : { id: '9c94dff2-b1e3-452d-8870-7f0d48960f00', version: 1, displayName: 'Test',
        email: 'test@example.invalid', status: 'ACTIVE', roles: ['RESEARCHER'], capabilities: [] }),
  apiResponse: vi.fn(),
}));
vi.mock('../../api/institutional', async (original) => ({
  ...(await original<typeof import('../../api/institutional')>()),
  write: vi.fn().mockResolvedValue(undefined),
}));

import { write } from '../../api/institutional';
import { InstitutionalAccountPage } from './institutional-pages';

it('confirma la contraseña temporal y la elimina del formulario después de guardarla', async () => {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/usuarios/9c94dff2-b1e3-452d-8870-7f0d48960f00']}>
    <Routes><Route path="/usuarios/:id" element={<InstitutionalAccountPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
  await screen.findByLabelText('Contraseña temporal');
  await user.type(screen.getByLabelText('Contraseña temporal'), 'temporary123');
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'different123');
  await user.click(screen.getByRole('button', { name: 'Restablecer contraseña' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden');
  expect(write).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Confirmar contraseña'));
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'temporary123');
  await user.click(screen.getByRole('button', { name: 'Restablecer contraseña' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Contraseña temporal actualizada');
  expect(screen.queryByLabelText('Contraseña temporal')).not.toBeInTheDocument();
  expect(write).toHaveBeenCalledWith('/users/9c94dff2-b1e3-452d-8870-7f0d48960f00/password-reset',
    expect.anything(), 'POST', { temporaryPassword: 'temporary123' }, 1);
  client.clear();
});
