set local lock_timeout = '5s';

alter table qnode_suggestion add column withdrawn_target boolean not null default false;
create index qnode_suggestion_target_idx on qnode_suggestion(target_node_id)
  where target_node_id is not null;

create function guard_public_derived_write() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  protected boolean;
  old_pair boolean := false;
  new_pair boolean := false;
begin
  -- Classify endpoints after locking them, including rows that are still private.
  if tg_table_name = 'qnode_suggestion' then
    if tg_op = 'UPDATE' and new.target_node_id is distinct from old.target_node_id and (
      select coalesce(bool_or(public_hidden), false)
      from (select public_hidden from qnode where id = old.target_node_id for share) target
    ) then
      new.withdrawn_target := true;
    end if;
    select coalesce(bool_or(origin = 'batch'), false) into protected
      from (
        select origin from qnode
        where case tg_op when 'INSERT' then id = new.qnode_id
          when 'DELETE' then id = old.qnode_id
          else id in (old.qnode_id, new.qnode_id) end
        order by id for share
      ) parents;
  elsif tg_table_name = 'qnode' then
    protected := old.public_hidden is distinct from new.public_hidden
      or (old.embedding is distinct from new.embedding and (old.origin = 'batch' or new.origin = 'batch'));
  elsif tg_table_name = 'qedge' then
    if tg_op <> 'INSERT' then
      select count(*) filter (where origin = 'batch') = 2 into old_pair
        from (select origin from qnode where id in (old.parent_id, old.child_id) order by id for share) endpoints;
    end if;
    if tg_op <> 'DELETE' then
      select count(*) filter (where origin = 'batch') = 2 into new_pair
        from (select origin from qnode where id in (new.parent_id, new.child_id) order by id for share) endpoints;
    end if;
    protected := old_pair or new_pair;
  elsif tg_table_name = 'semantic_relation' then
    if tg_op <> 'INSERT' and old.active then
      select count(*) filter (where origin = 'batch') = 2 into old_pair
        from (select origin from qnode where id in (old.from_id, old.to_id) order by id for share) endpoints;
    end if;
    if tg_op <> 'DELETE' and new.active then
      select count(*) filter (where origin = 'batch') = 2 into new_pair
        from (select origin from qnode where id in (new.from_id, new.to_id) order by id for share) endpoints;
    end if;
    protected := old_pair or new_pair;
  end if;

  if protected and current_setting('starskein.public_content_writer', true) is distinct from 'on'
     and (select guarded from public_content_control for share) then
    raise exception 'Public content writes require the publication workflow';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

-- The existing foreign key clears the target after deletion. Preserve its
-- withdrawal separately so the original suggestion text does not reappear.
create function retire_deleted_suggestion_target() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update qnode_suggestion set withdrawn_target = true
    where target_node_id = old.id and not withdrawn_target;
  return old;
end
$$;

create trigger retire_deleted_suggestion_target before delete on qnode
  for each row execute function retire_deleted_suggestion_target();
drop trigger protect_public_suggestion on qnode_suggestion;
create trigger protect_public_suggestion before insert or delete or update of
  id, qnode_id, text, position, target_node_id, withdrawn_target
  on qnode_suggestion for each row execute function guard_public_derived_write();
create trigger guard_public_node_visibility_and_embedding before update of public_hidden, embedding
  on qnode for each row execute function guard_public_derived_write();
drop trigger protect_public_walked_edge on qedge;
create trigger protect_public_walked_edge before insert or update of parent_id, child_id or delete
  on qedge for each row execute function guard_public_derived_write();
drop trigger protect_public_relation on semantic_relation;
create trigger protect_public_relation before insert or update of reason, active, votes, from_id, to_id, kind or delete
  on semantic_relation for each row execute function guard_public_derived_write();
