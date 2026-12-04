import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { request } from '../../api/http-client';
import { entityPath, id, numbered, page, params, write } from '../../api/institutional';
import { useAuth } from '../auth/auth-context';
import { can } from '../auth/model';
import { CursorNavigation, Field, Form, QueryStatus, Select } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';
import { EntitySelect, ProjectWorkSelect } from '../shared/entity-select';

const context = z.object({
  projectId: id.optional(),
  proposalId: id.optional(),
  activityId: id.optional(),
  milestoneId: id.optional(),
});
const document = numbered.extend({
  logicalName: z.string(),
  documentType: z.string(),
  ownerUserId: id,
  classification: z.string(),
  status: z.string(),
  documentVersion: z.number(),
  context,
});
const version = z.object({
  id,
  versionNumber: z.number(),
  originalFileName: z.string(),
  sizeBytes: z.number(),
  scanStatus: z.string(),
  detectedContentType: z.string().nullish(),
});
const types = z.object({
  items: z.array(z.string()),
  formats: z.record(z.string(), z.string()),
  maxBytes: z.number().optional(),
});
const uploadPlan = z.object({
  uploadId: id,
  method: z.literal('PUT'),
});
const storageUrl = z.object({ url: z.url() });
const association = z.object({
  id,
  resourceType: z.string(),
  resourceId: id,
  associationType: z.string(),
});
const key = ['institutional', 'documents'] as const;
const classifications = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'];
type Document = z.infer<typeof document>;

function checkedStorageUrl(value: string) {
  const url = new URL(value);
  if (
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) ||
    url.username ||
    url.password
  ) {
    throw new Error('La URL firmada de almacenamiento no es válida para este entorno.');
  }
  return url;
}

export function InstitutionalDocumentsPage({ evidenceOnly = false }: { evidenceOnly?: boolean }) {
  const { user } = useAuth();
  const [search] = useSearchParams();
  const [filters, setFilters] = useState({
    q: '',
    projectId: search.get('projectId') ?? '',
    proposalId: search.get('proposalId') ?? '',
  });
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: [...key, 'list', filters, evidenceOnly, cursors.at(-1)],
    queryFn: ({ signal }) =>
      request(
        `/documents${params({ ...filters, includeOwnProcessing: true, documentType: evidenceOnly ? 'EVIDENCE' : undefined, cursor: cursors.at(-1) })}`,
        page(document),
        { signal },
      ),
  });
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">
        {evidenceOnly ? 'Evidencias documentales' : 'Documentos'}
      </h1>
      {user && can(user, 'document:upload') && (
        <Link
          className="btn-primary"
          to={`/documentos/subir${evidenceOnly ? '?type=EVIDENCE' : ''}`}
        >
          Cargar documento
        </Link>
      )}
      <Form
        label="Buscar documentos"
        submit={(form) => {
          setFilters({
            q: field(form, 'q'),
            projectId: field(form, 'project'),
            proposalId: field(form, 'proposal'),
          });
          setCursors([]);
        }}
      >
        <Field name="q" label="Nombre del documento" type="search" />
        {user && can(user, 'project:read') && (
          <EntitySelect
            collection="projects"
            name="project"
            label="Proyecto"
            value={filters.projectId}
          />
        )}
        {user && can(user, 'proposal:read') && (
          <EntitySelect
            collection="proposals"
            name="proposal"
            label="Propuesta"
            value={filters.proposalId}
          />
        )}
      </Form>
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin documentos para estos filtros.</p>}
      <ul className="divide-y divide-line">
        {query.data?.items.map((item) => (
          <li className="py-3" key={item.id}>
            <Link className="underline" to={`/documentos/${item.id}`}>
              {item.logicalName}
            </Link>
            <p>
              {item.documentType} · {item.status} · versión {item.documentVersion}
            </p>
          </li>
        ))}
      </ul>
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(cursor) => setCursors([...cursors, cursor])}
      />
    </section>
  );
}

export function InstitutionalDocumentUploadPage() {
  const [search] = useSearchParams();
  return (
    <section className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">Cargar documento</h1>
      <UploadForm initial={Object.fromEntries(search)} />
    </section>
  );
}

function UploadForm({ item, initial = {} }: { item?: Document; initial?: Record<string, string> }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const selectedContext = context.safeParse(initial);
  const fixedContext = selectedContext.success ? selectedContext.data : undefined;
  const fixedOwner = fixedContext?.projectId || fixedContext?.proposalId;
  const ownerQuery = useQuery({
    queryKey: [...key, 'upload-owner', fixedContext?.projectId, fixedContext?.proposalId],
    enabled: Boolean(!item && fixedOwner),
    queryFn: ({ signal }) =>
      request(
        fixedContext?.projectId
          ? `/projects/${fixedContext.projectId}`
          : `/proposals/${fixedContext?.proposalId}`,
        z.object({ title: z.string() }),
        { signal },
      ),
  });
  const childId = fixedContext?.activityId || fixedContext?.milestoneId;
  const childQuery = useQuery({
    queryKey: [...key, 'upload-work', fixedContext?.projectId, childId],
    enabled: Boolean(!item && fixedContext?.projectId && childId),
    queryFn: ({ signal }) =>
      request(
        `/projects/${fixedContext?.projectId}/${fixedContext?.activityId ? 'activities' : 'milestones'}/${childId}`,
        z.object({ name: z.string() }),
        { signal },
      ),
  });
  const contextReady =
    selectedContext.success &&
    (!fixedOwner || Boolean(ownerQuery.data)) &&
    (!childId || Boolean(fixedContext?.projectId && childQuery.data));
  const catalog = useQuery({
    queryKey: [...key, 'types'],
    queryFn: ({ signal }) => request('/reference/document-types', types, { signal }),
  });
  const upload = useSave(key, async (form: FormData) => {
    const file = form.get('file');
    if (!(file instanceof File) || !file.size || !catalog.data)
      throw new Error('Selecciona un archivo.');
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
    const contentType = catalog.data.formats[extension];
    if (!contentType) throw new Error('El formato del archivo no está permitido.');
    if (catalog.data.maxBytes !== undefined && file.size > catalog.data.maxBytes)
      throw new Error('El archivo supera el límite permitido.');
    const owner =
      item?.context ??
      context.parse(
        Object.fromEntries(
          ['projectId', 'proposalId', 'activityId', 'milestoneId'].flatMap((name) =>
            field(form, name) ? [[name, field(form, name)]] : [],
          ),
        ),
      );
    if (Boolean(owner.projectId) === Boolean(owner.proposalId))
      throw new Error('Indica exactamente un proyecto o una propuesta.');
    const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(bytes), (value) =>
      value.toString(16).padStart(2, '0'),
    ).join('');
    const created = await write(
      item ? `/documents/${item.id}/versions` : '/document-uploads',
      uploadPlan,
      'POST',
      {
        fileName: file.name,
        contentType,
        sizeBytes: file.size,
        sha256,
        context: owner,
        documentType: item?.documentType ?? field(form, 'type'),
        classification: item?.classification ?? field(form, 'classification'),
      },
      item?.version,
    );
    try {
      const completed = await request(
        `/document-uploads/${created.uploadId}/content`,
        z.object({ documentId: id }),
        {
          method: created.method,
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        },
      );
      await navigate(`/documentos/${completed.documentId}`);
    } catch {
      await write(`/document-uploads/${created.uploadId}`, z.undefined(), 'DELETE').catch(
        () => undefined,
      );
      throw new Error('No se pudo cargar el documento. Intenta con una carga nueva.');
    }
  });
  return (
    <>
      <QueryStatus query={catalog} />
      {catalog.data && (
        <Form
          label={item ? 'Cargar nueva versión' : 'Cargar archivo'}
          submit={upload.mutate}
          busy={upload.isPending || (!item && !contextReady)}
          error={upload.error}
          success={upload.isSuccess}
        >
          {!item && (
            <>
              {!selectedContext.success && (
                <p role="alert">El contexto del documento no es v?lido.</p>
              )}
              {fixedOwner ? (
                <>
                  <QueryStatus query={ownerQuery} />
                  {ownerQuery.data && (
                    <p>
                      {fixedContext?.projectId ? 'Proyecto' : 'Propuesta'}: {ownerQuery.data.title}
                    </p>
                  )}
                  <input type="hidden" name="projectId" value={fixedContext?.projectId ?? ''} />
                  <input type="hidden" name="proposalId" value={fixedContext?.proposalId ?? ''} />
                </>
              ) : (
                <>
                  {user && can(user, 'project:read') && (
                    <EntitySelect collection="projects" name="projectId" label="Proyecto" />
                  )}
                  {user && can(user, 'proposal:read') && (
                    <EntitySelect collection="proposals" name="proposalId" label="Propuesta" />
                  )}
                </>
              )}
              {childId && (
                <>
                  <QueryStatus query={childQuery} />
                  {childQuery.data && (
                    <p>
                      {fixedContext?.activityId ? 'Actividad' : 'Hito'}: {childQuery.data.name}
                    </p>
                  )}
                </>
              )}
              <input type="hidden" name="activityId" value={fixedContext?.activityId ?? ''} />
              <input type="hidden" name="milestoneId" value={fixedContext?.milestoneId ?? ''} />
              <Select
                name="type"
                label="Tipo de documento"
                options={catalog.data.items}
                value={initial.type}
                required
              />
              <Select
                name="classification"
                label="Clasificación"
                options={classifications}
                value="INTERNAL"
                required
              />
            </>
          )}
          <label className="field-label">
            Archivo
            <input
              name="file"
              className="input"
              type="file"
              accept={Object.keys(catalog.data.formats)
                .map((value) => `.${value}`)
                .join(',')}
              required
            />
          </label>
          {catalog.data.maxBytes && (
            <p>Límite por archivo: {catalog.data.maxBytes / 1000000} MB.</p>
          )}
        </Form>
      )}
    </>
  );
}

export function InstitutionalDocumentDetailPage() {
  const path = entityPath('/documents', useParams().id ?? '');
  const query = useQuery({
    queryKey: [...key, path],
    queryFn: ({ signal }) => request(path, document, { signal }),
    refetchInterval: (value) => (value.state.data?.status === 'PROCESSING' ? 5000 : false),
  });
  return (
    <section className="space-y-5">
      <QueryStatus query={query} />
      {query.data && <DocumentDetails key={query.data.version} item={query.data} path={path} />}
    </section>
  );
}

function DocumentDetails({ item, path }: { item: Document; path: string }) {
  const { user } = useAuth();
  const [preview, setPreview] = useState<{ blob: Blob; title: string }>();
  const owns = user?.id === item.ownerUserId || user?.roles?.includes('ADMIN');
  const versions = useQuery({
    queryKey: [...key, path, 'versions', item.version, item.status],
    queryFn: ({ signal }) =>
      request(`${path}/versions`, z.object({ items: z.array(version) }), { signal }),
    refetchInterval: (query) =>
      query.state.data?.items.some((row) => row.scanStatus === 'PENDING') ? 5000 : false,
  });
  const metadata = useSave(key, (form: FormData) =>
    write(
      path,
      document,
      'PATCH',
      { logicalName: field(form, 'name'), classification: field(form, 'classification') },
      item.version,
    ),
  );
  const remove = useSave(key, () => write(path, z.undefined(), 'DELETE', undefined, item.version));
  const restore = useSave(key, () =>
    write(`${path}/restoration`, document, 'POST', undefined, item.version),
  );
  const signedUrl = async (number: number) => {
    const result = await write(
      `${path}/versions/${number}/download-authorization`,
      storageUrl,
      'POST',
    );
    return checkedStorageUrl(result.url);
  };
  const download = useSave([], async (number: number) => {
    const anchor = window.document.createElement('a');
    anchor.href = (await signedUrl(number)).href;
    anchor.referrerPolicy = 'no-referrer';
    anchor.click();
  });
  const view = useSave([], async (row: z.infer<typeof version>) => {
    const response = await fetch(await signedUrl(row.versionNumber), {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('No se pudo abrir el archivo en MinIO.');
    const blob = await response.blob();
    if (blob.type !== row.detectedContentType)
      throw new Error('El formato recibido no coincide con el documento.');
    setPreview({ blob, title: row.originalFileName });
  });
  return (
    <div className="space-y-5">
      <Link className="underline" to="/documentos">
        Documentos
      </Link>
      <h1 className="text-2xl font-semibold">{item.logicalName}</h1>
      <p>
        {item.documentType} · {item.classification} · {item.status}
      </p>
      {item.status === 'PROCESSING' && (
        <p role="status">El archivo se ha almacenado y espera el análisis de seguridad.</p>
      )}
      {item.context.projectId && (
        <Link className="underline" to={`/proyectos/${item.context.projectId}`}>
          Proyecto asociado
        </Link>
      )}
      {item.context.proposalId && (
        <Link className="underline" to={`/propuestas/${item.context.proposalId}`}>
          Propuesta asociada
        </Link>
      )}
      {owns && item.status !== 'DELETED' && (
        <details>
          <summary>Editar metadatos</summary>
          <Form
            label="Guardar metadatos"
            submit={metadata.mutate}
            busy={metadata.isPending}
            error={metadata.error}
          >
            <Field
              name="name"
              label="Nombre del documento"
              value={item.logicalName}
              required
              maxLength={500}
            />
            <Select
              name="classification"
              label="Clasificación"
              options={classifications}
              value={item.classification}
              required
            />
          </Form>
        </details>
      )}
      {owns && item.status !== 'DELETED' && (
        <button
          className="btn-secondary"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          Eliminar documento
        </button>
      )}
      {owns && item.status === 'DELETED' && (
        <button
          className="btn-secondary"
          disabled={restore.isPending}
          onClick={() => restore.mutate()}
        >
          Restaurar documento
        </button>
      )}
      {remove.error && <p role="alert">{remove.error.message}</p>}
      {restore.error && <p role="alert">{restore.error.message}</p>}
      <h2 className="font-semibold">Versiones</h2>
      <QueryStatus query={versions} />
      <ul>
        {versions.data?.items.map((row) => (
          <li key={row.id} className="flex flex-wrap gap-3 py-2">
            <span>
              v{row.versionNumber} · {row.originalFileName} · {row.sizeBytes} bytes ·{' '}
              {row.scanStatus}
            </span>
            {item.status !== 'DELETED' && row.scanStatus === 'CLEAN' && (
              <>
                <button
                  className="btn-secondary"
                  disabled={download.isPending}
                  onClick={() => download.mutate(row.versionNumber)}
                >
                  Descargar versión {row.versionNumber}
                </button>
                {['application/pdf', 'image/png', 'image/jpeg'].includes(
                  row.detectedContentType ?? '',
                ) && (
                  <button
                    className="btn-secondary"
                    disabled={view.isPending}
                    onClick={() => view.mutate(row)}
                  >
                    Ver versión {row.versionNumber}
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {download.error && <p role="alert">{download.error.message}</p>}
      {view.error && <p role="alert">{view.error.message}</p>}
      {preview && (
        <DocumentPreview
          blob={preview.blob}
          title={preview.title}
          close={() => setPreview(undefined)}
        />
      )}
      {owns && item.status !== 'DELETED' && (
        <details>
          <summary>Nueva versión</summary>
          <UploadForm item={item} />
        </details>
      )}
      <DocumentAssociations
        item={item}
        path={path}
        edit={Boolean(owns && item.status !== 'DELETED')}
      />
    </div>
  );
}

function DocumentPreview({ blob, title, close }: { blob: Blob; title: string; close: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const pdf = useRef<HTMLObjectElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (image.current) image.current.src = url;
    if (pdf.current) pdf.current.data = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Vista previa</h2>
      <button className="btn-secondary" onClick={close}>
        Cerrar vista previa
      </button>
      {blob.type === 'application/pdf' ? (
        <object
          ref={pdf}
          type="application/pdf"
          aria-label={`Vista previa de ${title}`}
          className="h-[60vh] min-h-64 w-full rounded border border-line"
        >
          <p>Este navegador no puede mostrar el PDF. Descarga el archivo para consultarlo.</p>
        </object>
      ) : (
        <img ref={image} className="max-h-96 max-w-full" alt={title} />
      )}
    </section>
  );
}

function DocumentAssociations({
  item,
  path,
  edit,
}: {
  item: Document;
  path: string;
  edit: boolean;
}) {
  const query = useQuery({
    queryKey: [...key, path, 'associations'],
    queryFn: ({ signal }) =>
      request(`${path}/associations`, z.object({ items: z.array(association) }), { signal }),
  });
  const add = useSave(key, (form: FormData) =>
    write(
      `${path}/associations`,
      association,
      'POST',
      {
        associationType: 'SUPPORTING',
        context: context.parse({
          ...item.context,
          activityId: field(form, 'activity') || undefined,
          milestoneId: field(form, 'milestone') || undefined,
        }),
      },
      item.version,
    ),
  );
  const remove = useSave(key, (value: string) =>
    write(`${path}/associations/${value}`, z.undefined(), 'DELETE', undefined, item.version),
  );
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Asociaciones</h2>
      <QueryStatus query={query} />
      <ul>
        {query.data?.items.map((row) => (
          <li key={row.id} className="flex flex-wrap gap-2">
            <span>
              {row.resourceType} · {row.resourceId} · {row.associationType}
            </span>
            {edit && (
              <button
                className="btn-secondary"
                disabled={remove.isPending}
                onClick={() => remove.mutate(row.id)}
              >
                Quitar asociación
              </button>
            )}
          </li>
        ))}
      </ul>
      {remove.error && <p role="alert">{remove.error.message}</p>}
      {edit && item.context.projectId && (
        <Form label="Agregar asociación" submit={add.mutate} busy={add.isPending} error={add.error}>
          <ProjectWorkSelect
            projectId={item.context.projectId}
            collection="activities"
            name="activity"
            label="Actividad"
          />
          <ProjectWorkSelect
            projectId={item.context.projectId}
            collection="milestones"
            name="milestone"
            label="Hito"
          />
        </Form>
      )}
    </section>
  );
}
