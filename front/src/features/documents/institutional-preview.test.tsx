import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { InstitutionalDocumentDetailPage } from './institutional-pages';
import { request } from '../../api/http-client';
import { write } from '../../api/institutional';

vi.mock('../../api/http-client', () => ({ request: vi.fn() }));
vi.mock('../../api/institutional', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/institutional')>()),
  write: vi.fn(),
}));
vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ user: { id: 'reviewer', roles: ['EVALUATOR'] } }),
}));

afterEach(() => vi.unstubAllGlobals());

it('permite al evaluador abrir un PDF limpio con una URL autorizada y libera la vista previa', async () => {
  const documentId = '11111111-1111-4111-8111-111111111111';
  vi.mocked(request).mockImplementation(async (path) => {
    if (path.endsWith('/versions'))
      return {
        items: [
          {
            id: documentId,
            versionNumber: 1,
            originalFileName: 'entrega.pdf',
            sizeBytes: 20,
            scanStatus: 'CLEAN',
            detectedContentType: 'application/pdf',
          },
        ],
      } as never;
    if (path.endsWith('/associations')) return { items: [] } as never;
    return {
      id: documentId,
      version: 1,
      logicalName: 'Entrega',
      documentType: 'EVIDENCE',
      ownerUserId: 'student',
      classification: 'INTERNAL',
      status: 'AVAILABLE',
      documentVersion: 1,
      context: {},
    } as never;
  });
  vi.mocked(write).mockResolvedValue({ url: 'https://files.example.test/authorized' } as never);
  const create = vi.fn(() => 'blob:test-pdf');
  const revoke = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }),
      }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/documentos/${documentId}`]}>
        <Routes>
          <Route path="/documentos/:id" element={<InstitutionalDocumentDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Ver versión 1' }));
  const preview = await screen.findByLabelText('Vista previa de entrega.pdf');
  await waitFor(() => expect(preview).toHaveAttribute('data', 'blob:test-pdf'));
  expect(write).toHaveBeenCalledWith(
    `/documents/${documentId}/versions/1/download-authorization`,
    expect.anything(),
    'POST',
  );
  await user.click(screen.getByRole('button', { name: 'Cerrar vista previa' }));
  expect(revoke).toHaveBeenCalledWith('blob:test-pdf');
});
