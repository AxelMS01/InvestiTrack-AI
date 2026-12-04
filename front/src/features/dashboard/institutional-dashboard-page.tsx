import { Link } from 'react-router-dom';
import type { Role } from '../../types/user';
import { useAuth } from '../auth/auth-context';
import { can } from '../auth/model';
import { ReportingDashboard } from '../reports/institutional-pages';

export function InstitutionalDashboardPage({ roleOverride }: { roleOverride?: Role }) {
  const { user, workspace } = useAuth();
  const role = roleOverride ?? workspace;
  if (!user || !role) return null;
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Panel de {user.name}</h1>
      <div className="flex flex-wrap gap-3">
        {role !== 'reviewer' && can(role, 'proposal:read') && (
          <Link className="btn-secondary" to="/propuestas">
            Propuestas
          </Link>
        )}
        {can(role, 'proposal:create') && (
          <Link className="btn-primary" to="/propuestas/nueva">
            Crear propuesta
          </Link>
        )}
        {can(role, 'evaluation:read') && (
          <Link className="btn-secondary" to="/evaluaciones">
            Evaluaciones
          </Link>
        )}
        {can(role, 'project:read') && (
          <Link className="btn-secondary" to="/proyectos">
            Proyectos
          </Link>
        )}
        {can(role, 'user:read') && (
          <Link className="btn-secondary" to="/usuarios">
            Usuarios
          </Link>
        )}
      </div>
      {role === 'coordinator' && <ReportingDashboard view="coordinator" />}
      {(role === 'researcher' || role === 'student') && <ReportingDashboard view="researcher" />}
      {role === 'reviewer' && <ReportingDashboard view="evaluator" />}
      {can(role, 'audit:read') && (
        <Link className="btn-secondary" to="/administracion/auditoria">
          Auditoría
        </Link>
      )}
    </section>
  );
}
