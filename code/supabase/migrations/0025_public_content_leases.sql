set local lock_timeout = '5s';

alter table public_content_control
  add column lease_writers_only boolean not null default false;

-- Legacy publication writers fence Redis but commit without draining reader
-- leases. Once leases are enabled, reject those transactions in PostgreSQL.
create function protect_public_lease_writes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if current_setting('starskein.public_content_writer', true) = 'on'
     and current_setting('starskein.public_content_lease_writer', true) is distinct from 'on'
     and (select lease_writers_only from public_content_control for share) then
    raise exception 'Public content leases require an updated publication writer';
  end if;
  return null;
end
$$;

do $$
declare
  item text;
begin
  foreach item in array array['qnode', 'tree', 'qnode_suggestion', 'tree_occurrence',
                             'qnode_equivalence', 'qedge', 'semantic_relation']
  loop
    execute format('create trigger protect_public_lease_writes
      before insert or update or delete or truncate on %I
      for each statement execute function protect_public_lease_writes()', item);
  end loop;
end
$$;
