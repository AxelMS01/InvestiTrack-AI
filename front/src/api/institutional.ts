import { z } from 'zod';
import { apiResponse, request } from './http-client';
import { downloadBlob } from '../lib/download';

export const id = z.uuid();
export const numbered = z.object({ id, version: z.number().int().nonnegative() });
export const entityPath = (collection: string, value: string) => `${collection}/${id.parse(value)}`;

export function params(values: Record<string, string | number | boolean | undefined | null>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  return query.size ? `?${query}` : '';
}

export function page<T>(schema: z.ZodType<T>) {
  return z.union([
    z
      .object({
        items: z.array(schema),
        page: z.object({ nextCursor: z.string().nullish() }),
        asOf: z.string().nullish(),
      })
      .transform(({ items, page, asOf }) => ({ items, nextCursor: page.nextCursor, asOf })),
    z.object({
      items: z.array(schema),
      nextCursor: z.string().nullish(),
      asOf: z.string().nullish(),
    }),
  ]);
}

export function write<T>(
  path: string,
  schema: z.ZodType<T>,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: object,
  version?: number,
) {
  const headers: Record<string, string> = {};
  if (version !== undefined) headers['If-Match'] = `"${version}"`;
  if (method === 'POST') headers['Idempotency-Key'] = crypto.randomUUID();
  return request(path, schema, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function downloadExport(path: string, filename: string) {
  const authorization = await write(
    `${path}/download-authorization`,
    z.object({ url: z.string() }),
    'POST',
  );
  const url = new URL(authorization.url, location.origin);
  const token = url.searchParams.get('token');
  if (url.origin !== location.origin || url.pathname !== `/api/v1${path}/content` || !token) {
    throw new Error('La autorización de descarga no corresponde a esta exportación.');
  }
  const result = await apiResponse(`${path}/content${params({ token })}`);
  downloadBlob(await result.blob(), filename);
}
