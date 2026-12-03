import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiResponse } from './http-client';
import {
  accessToken,
  completeLogin,
  expireSession,
  sessionExpiredEvent,
  sessionRenewedEvent,
} from './oidc';

vi.mock('../lib/config', () => ({ config: { demo: false, apiUrl: '/api/v1' } }));

function response(token: string, lifetime = 100) {
  return new Response(
    JSON.stringify({
      access_token: token,
      refresh_token: `${token}-refresh`,
      expires_in: lifetime,
    }),
    { status: 200 },
  );
}

function prepareLogin() {
  sessionStorage.setItem(
    'investitrack.oidc',
    JSON.stringify({ state: 'test-state', verifier: 'test-verifier', from: '/perfil' }),
  );
  history.replaceState({}, '', '/auth/callback?code=test-code&state=test-state');
}

async function signIn(fetchMock: ReturnType<typeof vi.fn>) {
  prepareLogin();
  fetchMock.mockResolvedValueOnce(response('old'));
  await expect(completeLogin()).resolves.toBe('/perfil');
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  expireSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  history.replaceState({}, '', '/');
});

describe('Sesión Keycloak con PKCE', () => {
  it('renueva un access token vencido y actualiza los permisos por evento', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    const renewed = vi.fn();
    window.addEventListener(sessionRenewedEvent, renewed, { once: true });
    fetchMock.mockResolvedValueOnce(response('new'));
    vi.setSystemTime(Date.now() + 101000);
    await expect(accessToken()).resolves.toBe('new');
    expect(renewed).toHaveBeenCalledOnce();
    expect((fetchMock.mock.calls[1]?.[1]?.body as URLSearchParams).get('refresh_token')).toBe(
      'old-refresh',
    );
    expect(localStorage.getItem('investitrack.oidc')).toBeNull();
  });

  it.each([400, 401])('expira la sesión al rechazar refresh con HTTP %s', async (status) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    const expired = vi.fn();
    window.addEventListener(sessionExpiredEvent, expired, { once: true });
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    await expect(accessToken('old')).rejects.toThrow('Keycloak rechazó');
    await expect(accessToken()).resolves.toBeUndefined();
    expect(expired).toHaveBeenCalledOnce();
  });

  it('comparte una sola renovación entre solicitudes concurrentes', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    fetchMock.mockResolvedValueOnce(response('new'));
    const first = accessToken('old');
    const second = accessToken('old');
    await expect(Promise.all([first, second])).resolves.toEqual(['new', 'new']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('descarta una renovación que termina después de finalizar la sesión', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    let done!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        done = resolve;
      }),
    );
    const renewing = accessToken('old');
    expireSession();
    done(response('late'));
    await expect(renewing).resolves.toBeUndefined();
    await expect(accessToken()).resolves.toBeUndefined();
  });

  it('renueva una vez ante 401 y conserva una sesión ante 403', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(response('new'))
      .mockResolvedValueOnce(response('resource'));
    await expect(apiResponse('/me')).resolves.toMatchObject({ status: 200 });
    const headers = fetchMock.mock.calls[3]?.[1]?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer new');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(apiResponse('/users')).rejects.toMatchObject({ status: 403 });
    await expect(accessToken()).resolves.toBe('new');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('no vuelve a ejecutar una mutación sin idempotencia después de un 401', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await signIn(fetchMock);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(response('new'));
    await expect(
      apiResponse('/me', { method: 'PATCH', body: JSON.stringify({}) }),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await expect(accessToken()).resolves.toBe('new');
  });

  it('rechaza la devolución PKCE con un estado diferente', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    prepareLogin();
    history.replaceState({}, '', '/auth/callback?code=test-code&state=wrong');
    await expect(completeLogin()).rejects.toThrow('verificar');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('investitrack.oidc')).toBeNull();
    expect(location.search).toBe('');
  });
});
