-- The desired account state is durable; credentials are never recorded here.
create table keycloak_state_sync (
 user_id uuid primary key references app_user(id),
 desired_active boolean not null,
 last_attempt_at timestamptz,
 attempt_count integer not null default 0
);
-- Record only a logout intent, never a reset password or password hash.
create table keycloak_logout_sync (
 operation_id uuid primary key,
 user_id uuid not null references app_user(id),
 created_at timestamptz not null default current_timestamp,
 last_attempt_at timestamptz
);
