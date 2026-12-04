import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { request } from '../../api/http-client';
import { id, page, params, write } from '../../api/institutional';
import type { InstitutionalProposal } from '../../api/institutional-workflow.api';
import { Field, Form, QueryStatus } from '../shared/institutional-ui';
import { field, useSave } from '../shared/institutional-forms';
import { DocumentSelect, StudentSelect } from '../shared/entity-select';

const researcher = z.object({
  userId: id,
  proposalRole: z.string(),
  responsibility: z.string().nullish(),
});

export function ProposalResources({
  item,
  editable,
}: {
  item: InstitutionalProposal;
  editable: boolean;
}) {
  const path = `/proposals/${item.id}`;
  const key = ['institutional', 'proposal', item.id] as const;
  const members = useQuery({
    queryKey: [...key, 'researchers'],
    queryFn: ({ signal }) => request(`${path}/researchers?limit=100`, page(researcher), { signal }),
  });
  const mutation = useSave(key, ({ form, user }: { form: FormData; user?: string }) =>
    write(
      user ? `${path}/researchers/${user}` : `${path}/researchers`,
      researcher,
      user ? 'PATCH' : 'POST',
      {
        userId: user ?? id.parse(field(form, 'user')),
        proposalRole: user
          ? members.data?.items.find((entry) => entry.userId === user)?.proposalRole
          : 'STUDENT',
        responsibility: field(form, 'responsibility'),
      },
      item.version,
    ),
  );
  const remove = useSave(key, (user: string) =>
    write(`${path}/researchers/${user}`, z.undefined(), 'DELETE', undefined, item.version),
  );
  const documents = useSave(key, (form: FormData) =>
    write(
      path,
      z.object({ id }),
      'PATCH',
      {
        supportingDocumentIds: form.getAll('documents').map((value) => id.parse(value)),
      },
      item.version,
    ),
  );
  return (
    <section className="space-y-4 rounded border border-line p-4">
      <h2 className="font-semibold">Investigadores participantes</h2>
      <QueryStatus query={members} />
      {members.data?.items.map((member) => (
        <article className="space-y-2" key={member.userId}>
          <p className="break-all">
            {member.userId} · {member.proposalRole} {member.responsibility}
          </p>
          {editable && member.userId !== item.ownerUserId && (
            <details>
              <summary>Editar participación</summary>
              <Form
                label="Guardar participante"
                submit={(form) => mutation.mutate({ form, user: member.userId })}
                busy={mutation.isPending}
                error={mutation.error}
              >
                <Field
                  name="responsibility"
                  label="Responsabilidad"
                  value={member.responsibility}
                  maxLength={2000}
                />
              </Form>
              <button
                className="btn-secondary"
                disabled={remove.isPending}
                onClick={() => remove.mutate(member.userId)}
              >
                Retirar participante
              </button>
            </details>
          )}
        </article>
      ))}
      {remove.error && <p role="alert">{remove.error.message}</p>}
      {editable && (
        <Form
          label="Agregar participante"
          submit={(form) => mutation.mutate({ form })}
          busy={mutation.isPending}
          error={mutation.error}
        >
          <StudentSelect />
          <Field name="responsibility" label="Responsabilidad" maxLength={2000} />
        </Form>
      )}
      <h2 className="font-semibold">Documentación asociada</h2>
      <ul>
        {item.supportingDocumentIds.map((value) => (
          <li key={value}>
            <Link className="underline" to={`/documentos/${value}`}>
              {value}
            </Link>
          </li>
        ))}
      </ul>
      {editable && (
        <>
          <Link
            className="underline"
            to={`/documentos/subir${params({ proposalId: item.id, type: 'RESEARCH_PROTOCOL' })}`}
          >
            Cargar protocolo o documento de respaldo
          </Link>
          <Form
            label="Guardar documentos de respaldo"
            submit={documents.mutate}
            busy={documents.isPending}
            error={documents.error}
          >
            <DocumentSelect
              name="documents"
              label="Documentos de respaldo"
              proposalId={item.id}
              value={item.supportingDocumentIds}
              multiple
            />
          </Form>
        </>
      )}
    </section>
  );
}
