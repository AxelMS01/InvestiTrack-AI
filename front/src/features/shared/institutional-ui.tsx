import { AsyncState } from '../../components/ui';
import type { FormEvent, ReactNode } from 'react';

export function QueryStatus({
  query,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
}) {
  if (!query.isPending && !query.error) return null;
  return (
    <AsyncState
      loading={query.isPending}
      error={query.error ?? undefined}
      retry={() => void query.refetch()}
    />
  );
}

export function Form({
  submit,
  children,
  label,
  busy,
  error,
  success,
}: {
  submit: (data: FormData) => void;
  children: ReactNode;
  label: string;
  busy?: boolean;
  error?: Error | null;
  success?: boolean;
}) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(new FormData(event.currentTarget));
  }
  return (
    <form className="space-y-3" onSubmit={onSubmit}>
      {children}
      {error && (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      )}
      {success && <p role="status">Cambios guardados.</p>}
      <button className="btn-primary" disabled={busy}>
        {label}
      </button>
    </form>
  );
}

export function Field({
  name,
  label,
  value,
  type = 'text',
  required,
  min,
  maxLength,
}: {
  name: string;
  label: string;
  value?: string | number | null;
  type?: string;
  required?: boolean;
  min?: number;
  maxLength?: number;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value ?? ''}
        className="input"
        required={required}
        min={min}
        maxLength={maxLength}
      />
    </label>
  );
}

export function Select({
  name,
  label,
  options,
  value,
  required,
}: {
  name: string;
  label: string;
  options: readonly (string | { value: string; label: string })[];
  value?: string;
  required?: boolean;
}) {
  return (
    <label className="field-label">
      {label}
      <select name={name} defaultValue={value ?? ''} className="input" required={required}>
        <option value="">Selecciona</option>
        {options.map((item) =>
          typeof item === 'string' ? (
            <option key={item}>{item}</option>
          ) : (
            <option value={item.value} key={item.value}>
              {item.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}

export function CursorNavigation({
  previous,
  next,
  goBack,
  goNext,
}: {
  previous: boolean;
  next?: string | null;
  goBack: () => void;
  goNext: (value: string) => void;
}) {
  if (!previous && !next) return null;
  return (
    <nav aria-label="Paginación" className="flex gap-3">
      <button type="button" className="btn-secondary" disabled={!previous} onClick={goBack}>
        Anterior
      </button>
      <button
        type="button"
        className="btn-secondary"
        disabled={!next}
        onClick={() => next && goNext(next)}
      >
        Siguiente
      </button>
    </nav>
  );
}
