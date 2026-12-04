// Browser smoke test: real UI, AI service, Keycloak-signed synthetic token and Gemini.
// The OIDC token response and non-AI application APIs are simulated locally.
const { chromium } = require('../../front/node_modules/playwright');

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => sessionStorage.setItem('investitrack.oidc',
      JSON.stringify({ state: 'test-state', verifier: 'synthetic-verifier', from: '/asistente' })));
    await page.route('**/protocol/openid-connect/token', async route => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ access_token: process.env.ISOLATED_AI_USER_TOKEN,
        refresh_token: 'synthetic-refresh', expires_in: 300 }),
    }));
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/v1/ai/')) {
        try {
          const response = await route.fetch({ url: 'http://127.0.0.1:28086' + url.pathname + url.search,
            timeout: 120000 });
          return route.fulfill({ response });
        } catch (error) {
          console.error('Synthetic AI request failed:', error.name,
            'connectionRefused=', String(error.message).includes('ECONNREFUSED'),
            'timeout=', String(error.message).includes('Timeout'));
          return route.abort();
        }
      }
      let body;
      if (url.pathname === '/api/v1/me') body = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        displayName: 'Usuario sintético', email: 'synthetic@example.invalid', status: 'ACTIVE' };
      else if (url.pathname === '/api/v1/me/permissions') body = {
        userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', roles: ['RESEARCHER'],
        permissions: ['AI_ASK', 'DOCUMENT_READ'], identityVersion: 1, policyVersion: '1',
      };
      else body = { items: [], pageInfo: { limit: 25, nextCursor: null, hasMore: false } };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto('http://127.0.0.1:28080/auth/callback?code=synthetic&state=test-state');
    await page.getByRole('button', { name: 'Nueva conversación' }).click();
    await page.waitForFunction(() => document.querySelector('#assistant-conversation')?.value, null, { timeout: 15000 });
    await page.getByLabel('Tu pregunta').fill(
      'Usa getDocumentIndexingContent para leer el documento sintético 11111111-1111-4111-8111-111111111111 versión 1 y dime su código exacto.');
    await page.getByRole('button', { name: 'Enviar pregunta' }).click();
    await page.getByText('LUCERO-792', { exact: false }).last().waitFor({ timeout: 120000 });
    await page.getByText('Documento sintético', { exact: false }).last().waitFor({ timeout: 15000 });
    console.log('isolated_browser_real_gemini_answer_and_synthetic_source', true);
  } catch (error) {
    const pages = browser.contexts().flatMap(context => context.pages());
    if (pages[0]) console.error('Synthetic page path:', new URL(pages[0].url()).pathname,
      'visible text:', (await pages[0].locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1200));
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('Isolated browser verification failed:', error.name); process.exitCode = 1; });
