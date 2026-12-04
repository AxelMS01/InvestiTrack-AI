import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

async function login(page: Page, username: string, passwordVariable: string, target?: string) {
  const password = process.env[passwordVariable];
  if (!password) throw new Error(`Falta ${passwordVariable} en .env`);
  await page.goto(target ?? '/login');
  const authorize = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/protocol/openid-connect/auth'),
  );
  await page.getByRole('button', { name: 'Iniciar sesión con Keycloak' }).click();
  const params = new URL((await authorize).url()).searchParams;
  expect(params.get('response_type')).toBe('code');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('code_challenge')).toHaveLength(43);
  const token = page.waitForResponse(
    (response) =>
      response.url().endsWith('/protocol/openid-connect/token') && response.status() === 200,
  );
  const profile = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/me') && response.status() === 200,
  );
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await token;
  const current = (await (await profile).json()) as { id: string };
  if (!target) await expect(page.getByRole('heading', { name: /^Panel de / })).toBeVisible();
  return current;
}

async function logout(page: Page) {
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Iniciar sesión con Keycloak' })).toBeVisible();
}

test('Keycloak, propuesta, evaluación, aprobación y proyecto generado', async ({ page }) => {
  test.setTimeout(300_000);
  const title = 'Propuesta navegador ' + randomUUID();
  await login(page, 'investigador', 'LOCAL_RESEARCHER_PASSWORD');
  await page.getByRole('main').getByRole('link', { name: 'Crear propuesta' }).click();
  for (const [name, value] of [
    ['Título', title],
    ['Resumen', 'Seguimiento reproducible de una propuesta ficticia.'],
    ['Problema de investigación', 'Medir tiempos de respuesta del flujo institucional.'],
    ['Objetivo general', 'Observar el recorrido de una propuesta ficticia.'],
    ['Metodología', 'Registrar evidencias en cada etapa del recorrido.'],
    ['Resultados esperados', 'Una descripción reproducible del recorrido.'],
    ['Duración estimada en meses', '3'],
  ])
    await page.getByLabel(name, { exact: true }).fill(value);
  await page.getByLabel('Área de investigación').selectOption('TECNOLOGIA');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const proposalPath = new URL(page.url()).pathname;
  if (process.env.INVESTITRACK_FULL_E2E === '1') {
    await page.getByRole('link', { name: 'Editar propuesta' }).click();
    await page
      .getByLabel('Objetivos específicos, uno por línea')
      .fill('Medir el tiempo de cada etapa.');
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(page.getByText(/Medir el tiempo de cada etapa/)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Enviar propuesta' }).click();
  await expect(page.getByText('Enviada', { exact: true })).toBeVisible();
  await logout(page);

  await login(page, 'coordinacion', 'LOCAL_COORDINATOR_PASSWORD');
  await page.getByRole('main').getByRole('link', { name: 'Evaluaciones' }).click();
  await page.getByRole('link', { name: title }).click();
  await page
    .getByRole('combobox', { name: 'Evaluador', exact: true })
    .selectOption({ label: 'Evaluador Local' });
  await page.getByRole('button', { name: 'Asignar evaluador' }).click();
  if (process.env.INVESTITRACK_FULL_E2E === '1') {
    await page.getByText('Evaluador Local · ASSIGNED', { exact: true }).click();
    await page
      .getByLabel('Instrucciones de evaluación')
      .fill('Verificar el objetivo y la metodología.');
    const updated = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.url().includes('/evaluator-assignments/'),
    );
    await page.getByRole('button', { name: 'Guardar asignación' }).click();
    expect((await updated).status()).toBe(200);
  }
  await page.getByRole('button', { name: 'Iniciar evaluación' }).click();
  await expect(page.getByText('En evaluación', { exact: true })).toBeVisible();
  await logout(page);

  await login(page, 'evaluador', 'LOCAL_EVALUATOR_PASSWORD');
  await page.getByRole('main').getByRole('link', { name: 'Evaluaciones' }).click();
  await page.getByRole('link', { name: title }).click();
  const scores = page.getByRole('spinbutton');
  await expect(scores.first()).toBeVisible();
  for (const score of await scores.all()) {
    await score.fill((await score.getAttribute('max'))!);
  }
  await page.getByRole('combobox', { name: 'Dictamen', exact: true }).selectOption('APPROVE');
  await page.getByRole('button', { name: 'Enviar evaluación' }).click();
  await expect(page.getByText('Dictamen enviado.', { exact: true })).toBeVisible();
  await logout(page);

  await login(page, 'coordinacion', 'LOCAL_COORDINATOR_PASSWORD');
  await page.getByRole('main').getByRole('link', { name: 'Evaluaciones' }).click();
  await page.getByRole('link', { name: title }).click();
  if (process.env.INVESTITRACK_FULL_E2E === '1') {
    await page.getByRole('button', { name: 'Liberar dictamen' }).click();
    await expect(page.getByText('Dictamen disponible para participantes.')).toBeVisible();
  }
  const plannedEndDate = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('Fin previsto del proyecto').fill(plannedEndDate);
  await page.getByRole('button', { name: 'Aprobar propuesta' }).click();
  await expect(page.getByText('Aprobada', { exact: true })).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('link', { name: /proyecto.*generad/i })
    .click();
  await expect(page).toHaveURL(/\/proyectos(?:\/[0-9a-f-]+)?$/);
  const projectLink = page.getByRole('link', { name: title });
  if (new URL(page.url()).pathname === '/proyectos') {
    await expect(projectLink).toBeVisible({ timeout: 90_000 });
    await projectLink.click();
  }
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(plannedEndDate)).toBeVisible();
  const projectPath = new URL(page.url()).pathname;
  console.log(`Navegador: ${proposalPath} → ${projectPath}`);
  if (process.env.INVESTITRACK_FULL_E2E === '1') {
    await exerciseProject(page, projectPath, plannedEndDate);
  }
  await logout(page);

  await login(page, 'observador', 'LOCAL_OBSERVER_PASSWORD', projectPath);
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
  await expect(page.getByText(/No tienes permiso|No se encontró el recurso/)).toBeVisible();
});

async function exerciseProject(page: Page, projectPath: string, plannedEndDate: string) {
  const projectId = projectPath.split('/').at(-1)!;
  const nav = page.getByRole('navigation', { name: 'Operaciones del proyecto' });
  await nav.getByRole('link', { name: 'Configuración' }).click();
  const start = page.getByLabel('Inicio', { exact: true });
  if (!(await start.inputValue())) {
    await start.fill(new Date().toISOString().slice(0, 10));
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/projects/${projectId}`) &&
        response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Guardar proyecto' }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByRole('button', { name: 'Guardar proyecto' })).toBeEnabled();
  }
  await page.getByRole('combobox', { name: 'Estado de destino' }).selectOption('ACTIVE');
  await page.getByRole('button', { name: 'Cambiar estado del proyecto' }).click();
  await expect(page.getByText('Estado: ACTIVE')).toBeVisible();
  await nav.getByRole('link', { name: 'Colaboradores' }).click();
  await expect(page.getByText(/PRINCIPAL_RESEARCHER/)).toBeVisible();
  const responsible = (await page.getByText(/PRINCIPAL_RESEARCHER/).innerText()).split(' · ')[0]!;
  const student = page.getByRole('combobox', { name: 'Estudiante' });
  await expect(student.locator('option').nth(1)).toBeAttached();
  const studentName = (await student.locator('option').nth(1).textContent())!.trim();
  await student.selectOption({ label: studentName });
  await page.getByRole('checkbox', { name: 'Gestionar actividades' }).check();
  await page.getByRole('button', { name: 'Agregar estudiante' }).click();
  const collaborator = page.locator('article').filter({ hasText: studentName });
  await expect(collaborator).toContainText('STUDENT', { timeout: 30_000 });
  await collaborator.getByText('Editar colaborador').click();
  await expect(collaborator.getByRole('checkbox', { name: 'Gestionar actividades' })).toBeChecked();
  await collaborator.getByRole('button', { name: 'Retirar colaborador' }).click();
  await expect(collaborator).toHaveCount(0, { timeout: 30_000 });
  const encoded = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVQIHWP4DwABAQEAG7buVgAAAABJRU5ErkJggg==',
    'base64',
  );

  await nav.getByRole('link', { name: 'Hitos' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Hito institucional de prueba');
  await page.getByLabel('Fecha límite').fill(plannedEndDate);
  await page.getByRole('button', { name: 'Crear hito' }).click();
  await expect(page.getByRole('heading', { name: 'Hito institucional de prueba' })).toBeVisible();
  const milestone = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Hito institucional de prueba' }) });
  for (const state of ['IN_PROGRESS', 'COMPLETED']) {
    await milestone.getByText('Editar o cambiar estado').click();
    await milestone.getByRole('combobox', { name: 'Nuevo estado' }).selectOption(state);
    await milestone.getByRole('button', { name: 'Actualizar estado' }).click();
    await expect(milestone.getByText(new RegExp(`^${state} ·`))).toBeVisible();
  }

  await nav.getByRole('link', { name: 'Actividades' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Actividad institucional de prueba');
  await page.getByLabel('Fecha de inicio').fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel('Fecha límite').fill(plannedEndDate);
  await page.getByLabel('Miembro responsable').selectOption({ label: responsible });
  await page.getByRole('button', { name: 'Crear actividad' }).click();
  const activity = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Actividad institucional de prueba' }) });
  await expect(activity).toContainText(responsible);
  await activity.getByText('Editar o cambiar estado').click();
  await activity.getByRole('combobox', { name: 'Nuevo estado' }).selectOption('IN_PROGRESS');
  await activity.getByRole('button', { name: 'Actualizar estado' }).click();
  await expect(activity.getByText(/^IN_PROGRESS ·/)).toBeVisible();
  if (process.env.INVESTITRACK_TEST_DOCUMENT_SCAN === '1') {
    await activity.getByText('Evidencias', { exact: true }).click();
    await activity.getByRole('link', { name: 'Cargar archivo de evidencia' }).click();
    await page
      .getByLabel('Archivo', { exact: true })
      .setInputFiles({ name: 'evidencia.png', mimeType: 'image/png', buffer: encoded });
    await page.getByRole('button', { name: 'Cargar archivo' }).click();
    await expect(page.getByRole('heading', { name: 'evidencia.png' })).toBeVisible({
      timeout: 45_000,
    });
    const docId = new URL(page.url()).pathname.split('/').at(-1)!;
    await expect(page.getByRole('button', { name: 'Descargar versión 1' })).toBeVisible({
      timeout: 90_000,
    });
    await page.getByRole('button', { name: 'Ver versión 1' }).click();
    await expect(page.getByRole('img', { name: 'evidencia.png' })).toBeVisible();
    await page.getByRole('link', { name: 'Proyecto asociado' }).click();
    await nav.getByRole('link', { name: 'Actividades' }).click();
    await activity.getByText('Evidencias', { exact: true }).click();
    await activity.getByLabel('Documento disponible').selectOption(docId);
    await activity
      .getByRole('textbox', { name: 'Descripción', exact: true })
      .fill('Evidencia institucional de prueba');
    const linked = page.waitForResponse(
      (response) => response.url().endsWith('/evidence') && response.request().method() === 'POST',
    );
    await activity.getByRole('button', { name: 'Vincular evidencia' }).click();
    expect((await linked).status()).toBe(201);
    const evidenceSummary = activity.getByText('Evidencias', { exact: true });
    await expect(evidenceSummary.locator('..')).not.toHaveAttribute('open', '');
    await evidenceSummary.click();
    await expect(
      activity.getByRole('link', { name: 'Evidencia institucional de prueba' }),
    ).toBeVisible();
    console.log(`Evidencia del navegador: ${docId}`);
  }
  await activity.getByText('Editar o cambiar estado').click();
  await activity.getByRole('combobox', { name: 'Nuevo estado' }).selectOption('COMPLETED');
  await activity.getByRole('button', { name: 'Actualizar estado' }).click();
  await expect(activity.getByText(/^COMPLETED ·/)).toBeVisible();
  await nav.getByRole('link', { name: 'Avance e historial' }).click();
  await expect(page.getByText(/Avance calculado: 100%/)).toBeVisible();
  await nav.getByRole('link', { name: 'Publicaciones' }).click();
  await page.getByLabel('Título de la publicación').fill('Publicación de prueba institucional');
  await page.getByRole('combobox', { name: 'Tipo de publicación' }).selectOption('DATASET');
  await page.getByLabel('Autores separados por punto y coma').fill('Autora Ficticia');
  await page.getByRole('button', { name: 'Registrar publicación' }).click();
  await expect(
    page.getByRole('heading', { name: 'Publicación de prueba institucional' }),
  ).toBeVisible();

  if (process.env.INVESTITRACK_TEST_DOCUMENT_SCAN === '1') {
    await nav.getByRole('link', { name: 'Informe final' }).click();
    await page.getByRole('link', { name: 'Cargar archivo de informe final' }).click();
    await page
      .getByLabel('Archivo', { exact: true })
      .setInputFiles({ name: 'informe.png', mimeType: 'image/png', buffer: encoded });
    await page.getByRole('button', { name: 'Cargar archivo' }).click();
    await expect(page.getByRole('heading', { name: 'informe.png' })).toBeVisible({
      timeout: 45_000,
    });
    const docId = new URL(page.url()).pathname.split('/').at(-1)!;
    const download = page.getByRole('button', { name: 'Descargar versión 1' });
    await expect(download).toBeVisible({ timeout: 90_000 });
    const downloaded = page.waitForEvent('download');
    await download.click();
    expect((await downloaded).suggestedFilename()).toBe('informe.png');
    console.log(`Informe descargado: ${docId}`);
    await page.getByRole('link', { name: 'Proyecto asociado' }).click();
    await nav.getByRole('link', { name: 'Informe final' }).click();
    await page.getByLabel('Documento disponible').selectOption(docId);
    await page.getByRole('button', { name: 'Asociar informe final' }).click();
    await page.getByRole('button', { name: 'Enviar informe final' }).click();
    await expect(page.getByText(/SUBMITTED/)).toBeVisible();
    await nav.getByRole('link', { name: 'Configuración' }).click();
    for (const state of ['COMPLETED', 'CLOSED']) {
      await page.getByRole('combobox', { name: 'Estado de destino' }).selectOption(state);
      await page.getByRole('button', { name: 'Cambiar estado del proyecto' }).click();
      await expect(page.getByText(`Estado: ${state}`)).toBeVisible();
    }
  }

  await page
    .getByRole('complementary', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Reportes', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'Reporte', exact: true })
    .selectOption('PROJECT_PORTFOLIO_STATUS');
  await page.getByLabel('ID de proyecto (opcional)').fill(projectId);
  const job = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/report-jobs') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Generar CSV' }).click();
  const created = await job;
  expect(created.status()).toBe(202);
  const { id } = (await created.json()) as { id: string };
  await expect(page.getByText('Cambios guardados.', { exact: true })).toBeVisible();
  const report = page
    .getByRole('listitem')
    .filter({ hasText: 'PROJECT_PORTFOLIO_STATUS' })
    .first()
    .getByRole('button', { name: 'Descargar reporte CSV' });
  await expect(report).toBeVisible({ timeout: 45_000 });
  const csv = page.waitForEvent('download');
  await report.click();
  expect((await csv).suggestedFilename()).toBe(`reporte-${id}.csv`);
}

test('Administración, auditoría y actualización de permisos con una sesión activa', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  test.skip(process.env.INVESTITRACK_FULL_E2E !== '1', 'Usa el Compose de validación aislado');
  await login(page, 'admin', 'LOCAL_ADMIN_PASSWORD');
  await page.getByRole('link', { name: 'Perfil', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Permisos de mi sesión' })).toBeVisible();
  await page
    .getByRole('complementary', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Inicio', exact: true })
    .click();
  await page.getByRole('main').getByRole('link', { name: 'Usuarios', exact: true }).click();
  await page.getByRole('link', { name: 'Crear usuario' }).click();
  await page.getByLabel('Sujeto de Keycloak').fill(randomUUID());
  await page.getByLabel('Nombre', { exact: true }).fill('Cuenta ficticia de prueba');
  await page.getByLabel('Correo', { exact: true }).fill(`prueba-${randomUUID()}@investitrack.test`);
  await page.locator('input[name="roles"][value="RESEARCHER"]').check();
  await page.getByRole('button', { name: 'Registrar usuario' }).click();
  await expect(page.getByRole('heading', { name: 'Administrar usuario' })).toBeVisible();
  await page.getByLabel('Nombre', { exact: true }).fill('Cuenta ficticia actualizada');
  const patched = page.waitForResponse(
    (response) =>
      /\/api\/v1\/users\/[a-f0-9-]+$/.test(response.url()) &&
      response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Guardar perfil' }).click();
  expect((await patched).status()).toBe(200);
  await expect(page.getByRole('button', { name: 'Desactivar cuenta' })).toBeEnabled();
  await page.getByLabel('Motivo de desactivación').fill('Validación institucional');
  await page.getByRole('button', { name: 'Desactivar cuenta' }).click();
  await expect(page.getByText(/ · Desactivada/)).toBeVisible();
  await page.getByRole('button', { name: 'Activar cuenta' }).click();
  await expect(page.getByText(/ · Activa/)).toBeVisible();
  await page.getByRole('link', { name: 'Auditoría', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Auditoría institucional' })).toBeVisible();
  await page.getByRole('button', { name: 'Generar exportación de auditoría' }).click();
  const download = page.getByRole('button', { name: 'Descargar auditoría CSV' });
  await expect(download).toBeVisible({ timeout: 45_000 });
  const csv = page.waitForEvent('download');
  await download.click();
  expect((await csv).suggestedFilename()).toMatch(/^auditoria-.*\.csv$/);

  const observer = await browser.newPage();
  try {
    await observer.clock.install();
    await login(observer, 'observador', 'LOCAL_OBSERVER_PASSWORD');
    const navigation = observer.getByRole('complementary', { name: 'Navegación principal' });
    await expect(navigation.getByRole('link', { name: 'Auditoría', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Usuarios', exact: true }).click();
    await page.getByLabel('Nombre, correo o identificador').fill('Observador Local');
    await page.getByRole('button', { name: 'Buscar usuarios' }).click();
    await page.getByRole('link', { name: 'Observador Local', exact: true }).click();
    const auditRole = page.locator('input[name="roles"][value="AUDITOR"]');
    const cause = page.getByLabel('Motivo del cambio de roles');
    await auditRole.check();
    await cause.fill('Prueba de actualización de permisos');
    await page.getByRole('button', { name: 'Guardar roles' }).click();
    await expect(cause).toHaveValue('');
    await observer.clock.fastForward(31_000);
    await expect(navigation.getByRole('link', { name: 'Auditoría', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    const refreshed = observer.waitForResponse(
      (response) =>
        response.url().endsWith('/protocol/openid-connect/token') &&
        response.status() === 200 &&
        (response.request().postData()?.includes('grant_type=refresh_token') ?? false),
    );
    await observer.clock.fastForward(285_000);
    await refreshed;

    await auditRole.uncheck();
    await cause.fill('Fin de la prueba de permisos');
    await page.getByRole('button', { name: 'Guardar roles' }).click();
    await expect(cause).toHaveValue('');
    await observer.clock.fastForward(31_000);
    await expect(navigation.getByRole('link', { name: 'Auditoría', exact: true })).toHaveCount(0, {
      timeout: 15_000,
    });
    await logout(observer);
  } finally {
    await observer.close();
  }
  await logout(page);
});
