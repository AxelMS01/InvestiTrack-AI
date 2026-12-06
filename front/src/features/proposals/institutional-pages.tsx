import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  institutionalProposalStatus as status,
  workflowApi as api,
  type EvaluationInput,
  type InstitutionalAssignment,
  type InstitutionalEvaluation,
  type InstitutionalProposal,
} from '../../api/institutional-workflow.api';
import { AsyncState, EmptyState } from '../../components/ui';
import { userRoles } from '../../types/user';
import { useAuth } from '../auth/auth-context';
import { CursorNavigation, Field, Form, Select } from '../shared/institutional-ui';
import { field } from '../shared/institutional-forms';
import { ProposalResources } from './institutional-resources';

const proposalKey = (id: string) => ['institutional', 'proposal', id];
const evaluationsKey = (id: string) => ['institutional', 'evaluations', id];
const assignmentsKey = (id: string) => ['institutional', 'assignments', id];
const path = (id: string) => '/propuestas/' + id;

function ErrorMessage({ error }: { error?: Error | null }) {
  return (
    error && (
      <p role="alert" className="field-error">
        {error.message}
      </p>
    )
  );
}

function useAction<T>(write: (values: T) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSettled: () => client.invalidateQueries({ queryKey: ['institutional'] }),
  });
}

export function InstitutionalProposalsPage({ evaluations = false }: { evaluations?: boolean }) {
  const [filters, setFilters] = useState({ q: '', status: '', researchArea: '' });
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: ['institutional', 'proposals', filters, evaluations, cursors.at(-1)],
    queryFn: ({ signal }) =>
      api.proposalPage(
        {
          ...filters,
          status:
            filters.status ||
            (evaluations
              ? 'SUBMITTED,UNDER_REVIEW,APPROVED,REJECTED,CHANGES_REQUESTED'
              : undefined),
          cursor: cursors.at(-1),
        },
        signal,
      ),
  });
  const { user } = useAuth();
  const proposals = query.data?.items;
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">{evaluations ? 'Evaluaciones' : 'Propuestas'}</h1>
      <Form
        label="Buscar propuestas"
        submit={(form) => {
          setFilters({
            q: field(form, 'q'),
            status: field(form, 'status'),
            researchArea: field(form, 'area'),
          });
          setCursors([]);
        }}
      >
        <Field name="q" label="Título o descripción" type="search" />
        <Select
          name="status"
          label="Estado de propuesta"
          options={Object.entries(status).map(([value, label]) => ({ value, label }))}
        />
        <Field name="area" label="Código de área" />
      </Form>
      {!evaluations && user && userRoles(user).includes('researcher') && (
        <Link className="btn-primary" to="/propuestas/nueva">
          Crear propuesta
        </Link>
      )}
      {(query.isPending || query.error) && (
        <AsyncState
          loading={query.isPending}
          error={query.error ?? undefined}
          retry={() => void query.refetch()}
        />
      )}
      {proposals?.length === 0 && (
        <EmptyState
          title="Sin propuestas disponibles"
          description="Las propuestas a las que tienes acceso aparecerán aquí."
        />
      )}
      <ul className="space-y-3">
        {proposals?.map((proposal) => (
          <li key={proposal.id} className="rounded-xl border border-line p-4">
            <Link className="font-semibold underline" to={path(proposal.id)}>
              {proposal.title}
            </Link>
            <p className="text-sm text-muted">{status[proposal.status]}</p>
          </li>
        ))}
      </ul>
      <CursorNavigation
        previous={Boolean(cursors.length)}
        next={query.data?.page.nextCursor}
        goBack={() => setCursors(cursors.slice(0, -1))}
        goNext={(cursor) => setCursors([...cursors, cursor])}
      />
    </section>
  );
}

const fields = [
  ['title', 'Título'],
  ['abstract', 'Resumen'],
  ['researchProblem', 'Problema de investigación'],
  ['objective', 'Objetivo general'],
  ['methodology', 'Metodología'],
  ['expectedResults', 'Resultados esperados'],
] as const;

export function InstitutionalProposalForm({ editing = false }: { editing?: boolean }) {
  const id = useParams().id ?? '';
  const navigate = useNavigate();
  const areas = useQuery({
    queryKey: ['institutional', 'areas'],
    queryFn: ({ signal }) => api.areas(signal),
  });
  const current = useQuery({
    queryKey: proposalKey(id),
    queryFn: ({ signal }) => api.proposal(id, signal),
    enabled: editing,
  });
  const save = useAction(async (form: FormData) => {
    const value = (name: string) => String(form.get(name) ?? '').trim();
    const existing = current.data;
    const saved = await api.saveProposal(
      {
        title: value('title'),
        abstract: value('abstract'),
        researchProblem: value('researchProblem'),
        objectives: [
          { type: 'GENERAL', description: value('objective') },
          ...value('specific')
            .split('\n')
            .map((text) => text.trim())
            .filter(Boolean)
            .map((description) => ({ type: 'SPECIFIC' as const, description })),
        ],
        methodology: value('methodology'),
        expectedResults: value('expectedResults'),
        researchAreaCode: value('researchAreaCode'),
        estimatedDurationMonths: Number(value('duration')),
      },
      existing,
    );
    await navigate(path(saved.id));
  });
  const item = current.data;
  const error = areas.error ?? (editing ? current.error : null);
  if (areas.isPending || (editing && current.isPending) || error) {
    return (
      <AsyncState
        loading={!error}
        error={error ?? undefined}
        retry={() => {
          void areas.refetch();
          if (editing) void current.refetch();
        }}
      />
    );
  }
  if (areas.data?.length === 0)
    return (
      <EmptyState
        title="No hay áreas de investigación activas"
        description="Solicita a la administración que habilite el catálogo."
      />
    );
  if (editing && (!item || !['DRAFT', 'CHANGES_REQUESTED'].includes(item.status))) {
    return (
      <EmptyState
        title="La propuesta no admite cambios en su estado actual"
        description="Puedes consultar la información en el detalle de la propuesta."
      />
    );
  }
  return (
    <section className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">{editing ? 'Editar propuesta' : 'Crear propuesta'}</h1>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(new FormData(event.currentTarget));
        }}
      >
        {fields.map(([name, label]) => (
          <label key={name} className="field-label">
            {label}
            {name === 'title' ? (
              <input
                name={name}
                className="input"
                required
                maxLength={500}
                defaultValue={item?.title}
              />
            ) : (
              <textarea
                name={name}
                className="input"
                rows={3}
                required
                maxLength={10000}
                defaultValue={
                  (name === 'objective'
                    ? item?.objectives.find((objective) => objective.type === 'GENERAL')
                        ?.description
                    : item?.[name]) ?? ''
                }
              />
            )}
          </label>
        ))}
        <label className="field-label">
          Objetivos específicos, uno por línea
          <textarea
            name="specific"
            className="input"
            rows={3}
            defaultValue={item?.objectives
              .filter(({ type }) => type === 'SPECIFIC')
              .map(({ description }) => description)
              .join('\n')}
          />
        </label>
        <label className="field-label">
          Área de investigación
          <select
            className="input"
            name="researchAreaCode"
            defaultValue={item?.researchAreaCode ?? ''}
            required
          >
            <option value="">Selecciona un área</option>
            {areas.data?.map((area) => (
              <option key={area.code} value={area.code}>
                {area.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Duración estimada en meses
          <input
            className="input"
            type="number"
            name="duration"
            min={1}
            defaultValue={item?.estimatedDurationMonths ?? ''}
            required
          />
        </label>
        <ErrorMessage error={save.error ?? undefined} />
        <button className="btn-primary" disabled={save.isPending}>
          Guardar borrador
        </button>
      </form>
    </section>
  );
}

export function InstitutionalProposalPage({ history = false }: { history?: boolean }) {
  const id = useParams().id ?? '';
  const { user } = useAuth();
  const query = useQuery({
    queryKey: proposalKey(id),
    queryFn: ({ signal }) => api.proposal(id, signal),
  });
  const events = useQuery({
    queryKey: ['institutional', 'history', id],
    queryFn: ({ signal }) => api.history(id, signal),
    enabled: history,
  });
  const action = useAction((target: 'SUBMITTED' | 'CANCELLED') =>
    api.transition(query.data!, target),
  );
  const item = query.data;
  if (!item)
    return (
      <AsyncState
        loading={query.isPending}
        error={query.error ?? undefined}
        retry={() => void query.refetch()}
      />
    );
  const roles = user ? userRoles(user) : [];
  const editable = Boolean(
    user &&
    roles.includes('researcher') &&
    item.researcherIds.includes(user.id) &&
    ['DRAFT', 'CHANGES_REQUESTED'].includes(item.status),
  );
  return (
    <section className="space-y-5">
      <Link className="underline" to="/propuestas">
        Propuestas
      </Link>
      <h1 className="text-2xl font-semibold">{item.title}</h1>
      <p>{status[item.status]}</p>
      {history ? (
        <>
          <Link className="underline" to={path(id)}>
            Volver a la propuesta
          </Link>
          {(events.isPending || events.error) && (
            <AsyncState
              loading={events.isPending}
              error={events.error ?? undefined}
              retry={() => void events.refetch()}
            />
          )}
          <ul>
            {events.data?.map((entry) => (
              <li key={entry.id}>
                {new Date(entry.occurredAt).toLocaleString('es-MX')} · {entry.eventType}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <dl className="space-y-3">
            {(
              [
                ['Resumen', item.abstract],
                ['Planteamiento del problema', item.researchProblem],
                ['Metodolog?a', item.methodology],
                ['Resultados esperados', item.expectedResults],
                [
                  'Duraci?n estimada',
                  item.estimatedDurationMonths == null
                    ? null
                    : `${item.estimatedDurationMonths} meses`,
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="font-semibold">{label}</dt>
                <dd className="whitespace-pre-wrap">{value || 'No especificado'}</dd>
              </div>
            ))}
          </dl>
          <ul>
            {item.objectives.map((objective, index) => (
              <li key={index}>
                {objective.type === 'GENERAL' ? 'General' : 'Específico'} · {objective.description}
              </li>
            ))}
          </ul>
          <ProposalResources item={item} editable={editable && user?.id === item.ownerUserId} />
          <Link className="underline" to={path(id) + '/historial'}>
            Historial
          </Link>
          {editable && (
            <div className="flex flex-wrap gap-3">
              <Link className="btn-secondary" to={path(id) + '/editar'}>
                Editar propuesta
              </Link>
              <button
                className="btn-primary"
                disabled={action.isPending}
                onClick={() => action.mutate('SUBMITTED')}
              >
                Enviar propuesta
              </button>
              <button
                className="btn-secondary"
                disabled={action.isPending}
                onClick={() => action.mutate('CANCELLED')}
              >
                Cancelar propuesta
              </button>
            </div>
          )}
          <ErrorMessage error={action.error ?? undefined} />
          {roles.includes('coordinator') && user && item.status !== 'DRAFT' && (
            <Coordination key={item.id} item={item} coordinatorId={user.id} />
          )}
          {!roles.includes('coordinator') &&
            roles.includes('researcher') &&
            ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'UNDER_REVIEW'].includes(item.status) && (
              <ReleasedEvaluations proposal={id} />
            )}
          {roles.includes('reviewer') && user && item.status === 'UNDER_REVIEW' && (
            <Review key={item.id} item={item} userId={user.id} />
          )}
          {item.status === 'APPROVED' && (
            <p>
              {item.projectId ? (
                <Link className="underline" to={'/proyectos/' + item.projectId}>
                  Ver proyecto generado
                </Link>
              ) : (
                'Proyecto pendiente de generaci?n. Vuelve a consultar m?s tarde.'
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Coordination({
  item,
  coordinatorId,
}: {
  item: InstitutionalProposal;
  coordinatorId: string;
}) {
  const canAssign = ['SUBMITTED', 'UNDER_REVIEW'].includes(item.status);
  const assignments = useQuery({
    queryKey: assignmentsKey(item.id),
    queryFn: ({ signal }) => api.assignments(item.id, signal),
  });
  const evaluators = useQuery({
    queryKey: ['institutional', 'evaluators'],
    queryFn: ({ signal }) => api.evaluators(signal),
    enabled: canAssign,
  });
  const evaluations = useQuery({
    queryKey: evaluationsKey(item.id),
    queryFn: ({ signal }) => api.evaluations(item.id, signal),
    enabled: item.status !== 'SUBMITTED',
  });
  const assign = useAction((evaluatorId: string) => api.assign(item, evaluatorId));
  const editAssignment = useAction(
    ({ assignment, form }: { assignment: InstitutionalAssignment; form: FormData }) =>
      api.updateAssignment(item.id, assignment, {
        dueDate: field(form, 'dueDate') || undefined,
        instructions: field(form, 'instructions'),
      }),
  );
  const revoke = useAction((assignment: InstitutionalAssignment) =>
    api.revokeAssignment(item.id, assignment),
  );
  const start = useAction(() => api.transition(item, 'UNDER_REVIEW'));
  const cancel = useAction((form: FormData) =>
    api.transition(item, 'CANCELLED', undefined, field(form, 'reason') || undefined),
  );
  const approve = useAction((form: FormData) =>
    api.transition(
      item,
      'APPROVED',
      {
        coordinatorId,
        startDate: String(form.get('start') || '') || null,
        plannedEndDate: String(form.get('end') || ''),
      },
      field(form, 'reason'),
    ),
  );
  const decide = useAction((form: FormData) =>
    api.transition(
      item,
      field(form, 'decision') === 'REJECTED' ? 'REJECTED' : 'CHANGES_REQUESTED',
      undefined,
      field(form, 'reason'),
    ),
  );
  const release = useAction((current: InstitutionalEvaluation) =>
    api.releaseEvaluation(item.id, current),
  );
  const active =
    assignments.data?.filter(({ status }) => !['REVOKED', 'DECLINED'].includes(status)) ?? [];
  const busy =
    assign.isPending ||
    start.isPending ||
    cancel.isPending ||
    editAssignment.isPending ||
    revoke.isPending ||
    approve.isPending ||
    decide.isPending ||
    release.isPending;
  return (
    <div className="space-y-4 rounded-xl border border-line p-4">
      <h2 className="font-semibold">Evaluación de la propuesta</h2>
      {(assignments.isPending || assignments.error) && (
        <AsyncState
          loading={assignments.isPending}
          error={assignments.error ?? undefined}
          retry={() => void assignments.refetch()}
        />
      )}
      {canAssign && (
        <>
          {(evaluators.isPending || evaluators.error) && (
            <AsyncState
              loading={evaluators.isPending}
              error={evaluators.error ?? undefined}
              retry={() => void evaluators.refetch()}
            />
          )}
          {evaluators.data && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                assign.mutate(String(new FormData(event.currentTarget).get('evaluator')));
              }}
            >
              <label className="field-label">
                Evaluador
                <select className="input" name="evaluator" required defaultValue="">
                  <option value="">Selecciona un evaluador</option>
                  {evaluators.data
                    .filter(
                      (user) =>
                        !item.researcherIds.includes(user.id) &&
                        !active.some((entry) => entry.evaluatorId === user.id),
                    )
                    .map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.displayName}
                      </option>
                    ))}
                </select>
              </label>
              <button className="btn-secondary" disabled={busy}>
                Asignar evaluador
              </button>
            </form>
          )}
          <p>Asignaciones activas: {active.length}</p>
          {active.map((value) => (
            <AssignmentRow
              key={`${value.id}:${value.version}`}
              assignment={value}
              name={evaluators.data?.find(({ id }) => id === value.evaluatorId)?.displayName}
              busy={busy}
              save={(form) => editAssignment.mutate({ assignment: value, form })}
              revoke={() => revoke.mutate(value)}
            />
          ))}
          {item.status === 'SUBMITTED' && (
            <>
              <button className="btn-primary" disabled={busy} onClick={() => start.mutate()}>
                Iniciar evaluación
              </button>
              <details>
                <summary>Cancelar propuesta enviada</summary>
                <Form
                  label="Confirmar cancelación"
                  submit={cancel.mutate}
                  busy={busy}
                  error={cancel.error}
                >
                  <Field name="reason" label="Motivo de cancelación" maxLength={2000} />
                </Form>
              </details>
            </>
          )}
        </>
      )}
      {item.status !== 'SUBMITTED' && (
        <>
          {(evaluations.isPending || evaluations.error) && (
            <AsyncState
              loading={evaluations.isPending}
              error={evaluations.error ?? undefined}
              retry={() => void evaluations.refetch()}
            />
          )}
          <ul className="space-y-2">
            {evaluations.data?.map((evaluation) => (
              <li key={evaluation.id} className="rounded-lg border border-line p-3">
                <EvaluationSummary evaluation={evaluation} />
                {evaluation.status === 'SUBMITTED' && (
                  <button
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => release.mutate(evaluation)}
                  >
                    Liberar dictamen
                  </button>
                )}
              </li>
            ))}
          </ul>
          {item.status === 'UNDER_REVIEW' && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                approve.mutate(new FormData(event.currentTarget));
              }}
            >
              <label className="field-label">
                Inicio del proyecto (opcional)
                <input className="input" type="date" name="start" />
              </label>
              <label className="field-label">
                Fin previsto del proyecto
                <input className="input" type="date" name="end" required />
              </label>
              <Field name="reason" label="Justificación de aprobación" maxLength={2000} />
              <button className="btn-primary" disabled={busy}>
                Aprobar propuesta
              </button>
            </form>
          )}
          {item.status === 'UNDER_REVIEW' && (
            <Form
              label="Registrar decisión sin aprobación"
              submit={decide.mutate}
              busy={busy}
              error={decide.error}
            >
              <Select
                name="decision"
                label="Decisión"
                options={[
                  { value: 'CHANGES_REQUESTED', label: 'Solicitar cambios' },
                  { value: 'REJECTED', label: 'Rechazar' },
                ]}
                required
              />
              <Field name="reason" label="Motivo de la decisión" required maxLength={2000} />
            </Form>
          )}
        </>
      )}
      <ErrorMessage
        error={
          assign.error ??
          start.error ??
          approve.error ??
          release.error ??
          editAssignment.error ??
          revoke.error
        }
      />
    </div>
  );
}

function AssignmentRow({
  assignment,
  name,
  busy,
  save,
  revoke,
}: {
  assignment: InstitutionalAssignment;
  name?: string;
  busy: boolean;
  save: (form: FormData) => void;
  revoke: () => void;
}) {
  return (
    <details className="rounded border border-line p-3">
      <summary>
        {name ?? 'Usuario no disponible'} · {assignment.status}
      </summary>
      {['ASSIGNED', 'ACCEPTED'].includes(assignment.status) && (
        <Form label="Guardar asignación" submit={save} busy={busy}>
          <Field
            name="dueDate"
            label="Fecha límite del dictamen"
            type="date"
            value={assignment.dueDate}
          />
          <Field
            name="instructions"
            label="Instrucciones de evaluación"
            value={assignment.instructions}
            maxLength={5000}
          />
        </Form>
      )}
      {!['COMPLETED', 'REVOKED'].includes(assignment.status) && (
        <button className="btn-secondary" disabled={busy} onClick={revoke}>
          Retirar asignación
        </button>
      )}
    </details>
  );
}

function EvaluationSummary({ evaluation }: { evaluation: InstitutionalEvaluation }) {
  return (
    <>
      <p>{evaluationDecision[evaluation.decision ?? ''] || 'Evaluación en curso'}</p>
      {evaluation.status === 'RELEASED' && <p>Dictamen disponible para participantes.</p>}
      {evaluation.criteria.map((criterion) => (
        <p key={criterion.criterionCode}>
          {criterion.criterionCode}: {criterion.score}
          {criterion.comment && ` · ${criterion.comment}`}
        </p>
      ))}
      <p>{evaluation.observations}</p>
      <p>{evaluation.recommendations}</p>
    </>
  );
}

function ReleasedEvaluations({ proposal }: { proposal: string }) {
  const query = useQuery({
    queryKey: evaluationsKey(proposal),
    queryFn: ({ signal }) => api.evaluations(proposal, signal),
  });
  if (query.isPending || query.error)
    return (
      <AsyncState
        loading={query.isPending}
        error={query.error ?? undefined}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Dictámenes disponibles</h2>
      <ul>
        {query.data.map((item) => (
          <li key={item.id}>
            <EvaluationSummary evaluation={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const evaluationDecision: Record<string, string> = {
  APPROVE: 'Recomendar aprobación',
  REQUEST_CHANGES: 'Solicitar cambios',
  REJECT: 'Recomendar rechazo',
};

function Review({ item, userId }: { item: InstitutionalProposal; userId: string }) {
  const assignments = useQuery({
    queryKey: assignmentsKey(item.id),
    queryFn: ({ signal }) => api.assignments(item.id, signal),
  });
  const criteria = useQuery({
    queryKey: ['institutional', 'criteria'],
    queryFn: ({ signal }) => api.criteria(signal),
  });
  const evaluations = useQuery({
    queryKey: evaluationsKey(item.id),
    queryFn: ({ signal }) => api.evaluations(item.id, signal),
  });
  const [draft, setDraft] = useState<InstitutionalEvaluation>();
  const current =
    evaluations.data?.find((evaluation) => evaluation.evaluatorId === userId) ?? draft;
  const save = useAction(async (form: FormData) => {
    const decision = String(form.get('decision'));
    if (decision !== 'APPROVE' && decision !== 'REQUEST_CHANGES' && decision !== 'REJECT') {
      throw new Error('Selecciona un dictamen.');
    }
    const body: EvaluationInput = {
      decision,
      observations: String(form.get('observations') ?? ''),
      recommendations: String(form.get('recommendations') ?? ''),
      criteria: (criteria.data ?? []).map(({ code }) => ({
        criterionCode: code,
        score: Number(form.get(code)),
        comment: field(form, `comment-${code}`) || null,
      })),
    };
    const saved = await api.saveEvaluation(item.id, body, current);
    setDraft(saved);
    await api.submitEvaluation(item.id, saved);
  });
  const error = assignments.error ?? criteria.error ?? evaluations.error;
  if (error || criteria.isPending || evaluations.isPending || assignments.isPending) {
    return (
      <AsyncState
        loading={!error}
        error={error ?? undefined}
        retry={() => {
          void assignments.refetch();
          void criteria.refetch();
          void evaluations.refetch();
        }}
      />
    );
  }
  if (current && current.status !== 'DRAFT') return <p>Dictamen enviado.</p>;
  if (
    !assignments.data?.some(
      (entry) => entry.evaluatorId === userId && ['ASSIGNED', 'ACCEPTED'].includes(entry.status),
    )
  ) {
    return (
      <EmptyState
        title="No tienes una asignación activa para esta propuesta"
        description="La coordinación administra las asignaciones de evaluación."
      />
    );
  }
  if (!criteria.data?.length)
    return (
      <EmptyState
        title="No hay criterios de evaluación activos"
        description="Solicita a la administración que habilite la rúbrica."
      />
    );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }
  return (
    <form className="space-y-4 rounded-xl border border-line p-4" onSubmit={submit}>
      <h2 className="font-semibold">Dictamen de evaluación</h2>
      {criteria.data.map((criterion) => (
        <label key={criterion.code} className="field-label">
          {criterion.name} ({criterion.minimumScore}–{criterion.maximumScore})
          <input
            className="input"
            name={criterion.code}
            type="number"
            step="0.01"
            min={criterion.minimumScore}
            max={criterion.maximumScore}
            required
            defaultValue={
              current?.criteria.find((entry) => entry.criterionCode === criterion.code)?.score
            }
          />
        </label>
      ))}
      {criteria.data.map((criterion) => (
        <Field
          key={criterion.code}
          name={`comment-${criterion.code}`}
          label={`Comentario de ${criterion.name}`}
          value={
            current?.criteria.find(({ criterionCode }) => criterionCode === criterion.code)?.comment
          }
          maxLength={2000}
        />
      ))}
      <label className="field-label">
        Dictamen
        <select className="input" name="decision" defaultValue={current?.decision ?? ''} required>
          <option value="">Selecciona un dictamen</option>
          {Object.entries(evaluationDecision).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field-label">
        Observaciones
        <textarea
          name="observations"
          className="input"
          rows={3}
          defaultValue={current?.observations ?? ''}
        />
      </label>
      <label className="field-label">
        Recomendaciones
        <textarea
          name="recommendations"
          className="input"
          rows={3}
          defaultValue={current?.recommendations ?? ''}
        />
      </label>
      <ErrorMessage error={save.error ?? undefined} />
      <button className="btn-primary" disabled={save.isPending}>
        Enviar evaluación
      </button>
    </form>
  );
}
