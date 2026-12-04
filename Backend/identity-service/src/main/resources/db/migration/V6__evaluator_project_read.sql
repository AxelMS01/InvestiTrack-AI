insert into role_permission (role_id, permission_id)
select r.id, p.id from app_role r cross join app_permission p
where r.code = 'EVALUATOR' and p.code = 'project:read'
on conflict do nothing;

update identity_policy set version = version + 1 where id = 1;
