set local lock_timeout = '5s';

alter table public_content_control
  add column direct_link_index boolean not null default false,
  add constraint public_direct_link_index_requires_leases
    check (not direct_link_index or (guarded and lease_writers_only));

-- A stale positive still goes through SQL. Guard operations that can make an
-- absent address readable, including a direct node restored by an operator.
create function protect_direct_link_index() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if current_setting('starskein.direct_link_index_writer', true) = 'on'
     or current_setting('starskein.public_content_lease_writer', true) = 'on' then
    return new;
  end if;
  if tg_table_name = 'qnode' then
    if new.origin <> 'on_demand' or new.public_hidden then return new; end if;
    if tg_op = 'UPDATE' and old.origin = new.origin and not old.public_hidden
       and old.id = new.id and old.number is not distinct from new.number then return new; end if;
  else
    if new.kind <> 'shared' then return new; end if;
    if tg_op = 'UPDATE' and old.kind = new.kind and old.slug = new.slug then return new; end if;
  end if;
  if (select direct_link_index from public_content_control for share) then
    raise exception 'Direct link index requires an updated publication writer';
  end if;
  return new;
end
$$;

create trigger protect_direct_node_index before insert or update of origin, public_hidden, id, number
  on qnode for each row execute function protect_direct_link_index();
create trigger protect_direct_tree_index before insert or update of kind, slug
  on tree for each row execute function protect_direct_link_index();
