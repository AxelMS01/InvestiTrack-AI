import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { request } from './http-client';

afterEach(() => vi.unstubAllGlobals());
describe('Contrato HTTP', () => {
  it('rechaza una respuesta exitosa con estructura inválida', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ name: 42 }))));
    await expect(request('/example', z.object({ name: z.string() }))).rejects.toThrow(
      'formato inesperado',
    );
  });
  it('conserva el código de acceso denegado sin revelar mensajes internos', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('internal database info', { status: 403 })),
    );
    await expect(request('/example', z.unknown())).rejects.toMatchObject({
      status: 403,
      message: 'No tienes permiso para realizar esta acción.',
    });
  });
  it('admite respuestas sin cuerpo al cerrar sesión', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(
      request('/auth/logout', z.undefined(), { method: 'POST' }),
    ).resolves.toBeUndefined();
  });
  it('explica los conflictos de identidad sin mostrar detalles internos', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ code: 'IDENTITY_CONFLICT', detail: 'información interna' }),
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          ),
        ),
    );
    await expect(request('/users', z.unknown())).rejects.toMatchObject({
      status: 409,
      code: 'IDENTITY_CONFLICT',
      message:
        'Ya existe una cuenta o perfil con ese usuario, correo o identificador institucional.',
    });
  });
});
