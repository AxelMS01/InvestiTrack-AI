import { z } from 'zod';
import { config } from '../lib/config';
import { accessToken, expireSession, sessionGeneration } from './oidc';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiResponse(path: string, init?: RequestInit): Promise<Response> {
  const generation = sessionGeneration();
  const token = config.demo
    ? undefined
    : await accessToken().catch(() => {
        throw new ApiError(401, 'La sesión expiró. Inicia sesión de nuevo.');
      });
  const headers = new Headers(init?.headers);
  if (typeof init?.body === 'string' && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  const send = (access?: string) => {
    if (access) headers.set('Authorization', `Bearer ${access}`);
    return fetch(`${config.apiUrl}${path}`, {
      ...init,
      credentials: 'omit',
      headers: new Headers(headers),
    });
  };
  const networkFailure = (error: unknown): never => {
    if (init?.signal?.aborted) throw error;
    throw new ApiError(
      0,
      'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
    );
  };
  if (generation !== sessionGeneration()) throw new ApiError(401, 'La sesión cambió.');
  let response = await send(token).catch(networkFailure);
  if (response.status === 401 && token && generation === sessionGeneration()) {
    const updated = await accessToken(token).catch(() => undefined);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (
      updated &&
      generation === sessionGeneration() &&
      (['GET', 'HEAD'].includes(method) || headers.has('Idempotency-Key'))
    ) {
      response = await send(updated).catch(networkFailure);
      if (response.status === 401) expireSession(updated);
    }
  }
  if (generation !== sessionGeneration() && response.ok)
    throw new ApiError(401, 'La sesión cambió.');
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'La sesión expiró o las credenciales son incorrectas. Inicia sesión de nuevo.',
      403: 'No tienes permiso para realizar esta acción.',
      404: 'No se encontró el recurso solicitado.',
      412: 'El registro cambió. Actualiza los datos e inténtalo de nuevo.',
      422: 'Revisa los datos ingresados.',
      503: 'El servicio no está disponible en este momento.',
      429: 'Hay demasiadas solicitudes. Inténtalo en unos momentos.',
      409: 'El registro cambió. Actualiza los datos e inténtalo de nuevo.',
    };
    const problem = response.headers.get('Content-Type')?.includes('application/problem+json')
      ? z
          .object({
            code: z
              .string()
              .regex(/^[A-Z0-9_]{1,80}$/)
              .optional(),
          })
          .safeParse(await response.json().catch(() => undefined))
      : undefined;
    throw new ApiError(
      response.status,
      messages[response.status] ?? 'No fue posible completar la solicitud. Inténtalo de nuevo.',
      problem?.success ? problem.data.code : undefined,
    );
  }
  return response;
}

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await apiResponse(path, init);
  const payload: unknown = response.status === 204 ? undefined : await response.json();
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new Error('El servidor devolvió datos con un formato inesperado.');
  return parsed.data;
}
