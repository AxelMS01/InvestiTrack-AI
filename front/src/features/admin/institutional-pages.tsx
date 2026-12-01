import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { request } from '../../api/http-client';
import { entityPath, numbered, page, params, write } from '../../api/institutional';
import { useAuth } from '../auth/auth-context';
import { CursorNavigation, Field, Form, QueryStatus, Select } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';

const account = numbered.extend({
  displayName: z.string(),
  email: z.string(),
  status: z.enum(['ACTIVE', 'DEACTIVATED', 'PENDING']),
  roles: z.array(z.string()),
  capabilities: z.array(z.string()),
  institutionalId: z.string().nullish(),
});
const role = z.object({ code: z.string(), name: z.string(), assignable: z.boolean() });
type Account = z.infer<typeof account>;
const usersKey = ['institutional', 'users'] as const;
const roleKey = ['institutional', 'roles'] as const;
const statuses = [
  { value: 'ACTIVE', label: 'Activa' },
  { value: 'DEACTIVATED', label: 'Desactivada' },
  { value: 'PENDING', label: 'Pendiente' },
];

export function InstitutionalUsersPage() {
  const [filters, setFilters] = useState({ q: '', status: '', role: '' });
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useQuery({
    queryKey: [...usersKey, 'list', filters, cursors.at(-1)],
    queryFn: ({ signal }) =>
      request(`/users${params({ ...filters, cursor: cursors.at(-1) })}`, page(account), { signal }),
  });
  const roles = useQuery({
    queryKey: roleKey,
    queryFn: ({ signal }) => request('/roles', page(role), { signal }),
  });
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Usuarios</h1>
      <Link className="btn-primary" to="/usuarios/nuevo">
        Crear usuario
      </Link>
      <Form
        label="Buscar usuarios"
        submit={(form) => {
          setFilters({
            q: field(form, 'q'),
            status: field(form, 'status'),
            role: field(form, 'role'),
          });
          setCursors([]);
        }}
      >
        <Field name="q" label="Nombre, correo o identificador" type="search" />
        <Select name="status" label="Estado" options={statuses} />
        <Select
          name="role"
          label="Rol"
          options={roles.data?.items.map(({ code, name }) => ({ value: code, label: name })) ?? []}
        />
      </Form>
      <QueryStatus query={roles} />
      <QueryStatus query={query} />
      {query.data?.items.length === 0 && <p>Sin usuarios para estos filtros.</p>}
      <ul className="divide-y divide-line">
        {query.data?.items.map((user) => (
          <li className="py-3" key={user.id}>
            <Link className="font-semibold underline" to={`/usuarios/${user.id}`}>
              {user.displayName}
            </Link>
            <p>
              {user.email} · {statuses.find(({ value }) => value === user.status)?.label}
            </p>
            <p>{user.roles.join(', ') || 'Sin roles'}</p>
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

export function InstitutionalCreateUserPage() {
  const go = useNavigate();
  const roles = useQuery({
    queryKey: roleKey,
    queryFn: ({ signal }) => request('/roles', page(role), { signal }),
  });
  const create = useSave(usersKey, async (form: FormData) => {
    const user = await write('/users', account, 'POST', {
      identitySubject: field(form, 'subject'),
      email: field(form, 'email'),
      displayName: field(form, 'name'),
      institutionalId: field(form, 'institutionalId') || null,
      roles: form.getAll('roles').map(String),
      status: field(form, 'status'),
    });
    await go(`/usuarios/${user.id}`);
  });
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Crear usuario</h1>
      <p>Usa el identificador de sujeto de una cuenta aprovisionada en Keycloak.</p>
      <QueryStatus query={roles} />
      <Form
        label="Registrar usuario"
        submit={create.mutate}
        busy={create.isPending}
        error={create.error}
      >
        <Field name="subject" label="Sujeto de Keycloak" required maxLength={255} />
        <Field name="name" label="Nombre" required maxLength={250} />
        <Field name="email" label="Correo" required type="email" />
        <Field name="institutionalId" label="Identificador institucional" maxLength={100} />
        <Select
          name="status"
          label="Estado inicial"
          options={statuses.filter(({ value }) => value !== 'DEACTIVATED')}
          required
          value="ACTIVE"
        />
        <RoleChoices roles={roles.data?.items ?? []} selected={[]} />
      </Form>
    </section>
  );
}

function RoleChoices({ roles, selected }: { roles: z.infer<typeof role>[]; selected: string[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="font-semibold">Roles</legend>
      {roles
        .filter(({ assignable }) => assignable)
        .map(({ code, name }) => (
          <label key={code} className="block">
            <input
              type="checkbox"
              name="roles"
              value={code}
              defaultChecked={selected.includes(code)}
            />{' '}
            {name}
          </label>
        ))}
    </fieldset>
  );
}

export function InstitutionalAccountPage({ self = false }: { self?: boolean }) {
  const userId = useParams().id ?? '';
  const path = self ? '/me' : entityPath('/users', userId);
  const query = useQuery({
    queryKey: [...usersKey, path],
    queryFn: ({ signal }) => request(path, account, { signal }),
  });
  const { user, retry } = useAuth();
  return (
    <section className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">{self ? 'Perfil' : 'Administrar usuario'}</h1>
      <QueryStatus query={query} />
      {query.data && (
        <AccountForm
          key={query.data.version}
          item={query.data}
          path={path}
          self={self}
          afterSave={retry}
        />
      )}
      {self && user?.serverPermissions && (
        <section>
          <h2 className="font-semibold">Permisos de mi sesión</h2>
          <ul>
            {user.serverPermissions.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

function AccountForm({
  item,
  path,
  self,
  afterSave,
}: {
  item: Account;
  path: string;
  self: boolean;
  afterSave: () => void;
}) {
  const roles = useQuery({
    queryKey: roleKey,
    enabled: !self,
    queryFn: ({ signal }) => request('/roles', page(role), { signal }),
  });
  const save = useSave(usersKey, async (form: FormData) => {
    await write(
      path,
      account,
      'PATCH',
      {
        displayName: field(form, 'name'),
        ...(self
          ? {}
          : {
              email: field(form, 'email'),
              institutionalId: field(form, 'institutionalId') || undefined,
            }),
      },
      item.version,
    );
    if (self) afterSave();
  });
  const change = useSave(usersKey, async (form: FormData) => {
    const activate = item.status !== 'ACTIVE';
    await write(
      `${path}/deactivation`,
      account,
      activate ? 'DELETE' : 'POST',
      activate ? undefined : { reason: field(form, 'reason') },
      item.version,
    );
  });
  const assign = useSave(usersKey, async (form: FormData) => {
    const retained = item.roles.filter(
      (code) => !roles.data?.items.some((value) => value.code === code && value.assignable),
    );
    await write(
      `${path}/roles`,
      account,
      'PUT',
      { roles: [...retained, ...form.getAll('roles').map(String)], reason: field(form, 'reason') },
      item.version,
    );
  });
  const busy = save.isPending || change.isPending || assign.isPending;
  return (
    <div className="space-y-5">
      <p>
        {item.email} · {statuses.find(({ value }) => value === item.status)?.label}
      </p>
      <fieldset className="space-y-5" disabled={busy}>
        <Form label="Guardar perfil" submit={save.mutate} busy={busy} error={save.error}>
          <Field name="name" label="Nombre" value={item.displayName} required maxLength={250} />
          {!self && (
            <>
              <Field name="email" label="Correo" value={item.email} type="email" required />
              <Field
                name="institutionalId"
                label="Identificador institucional"
                value={item.institutionalId}
                maxLength={100}
              />
            </>
          )}
        </Form>
        {!self && (
          <>
            <Form
              label={item.status === 'ACTIVE' ? 'Desactivar cuenta' : 'Activar cuenta'}
              submit={change.mutate}
              busy={change.isPending}
              error={change.error}
            >
              {item.status === 'ACTIVE' && (
                <Field name="reason" label="Motivo de desactivación" required maxLength={2000} />
              )}
            </Form>
            <QueryStatus query={roles} />
            {roles.data && (
              <Form
                label="Guardar roles"
                submit={assign.mutate}
                busy={assign.isPending}
                error={assign.error}
              >
                <RoleChoices roles={roles.data.items} selected={item.roles} />
                <Field name="reason" label="Motivo del cambio de roles" required maxLength={2000} />
              </Form>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
