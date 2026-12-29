set local lock_timeout = '5s';

alter table qnode add column public_hidden boolean not null default false;

create table public_content_control (
  singleton boolean primary key default true check (singleton),
  guarded boolean not null default false
);
insert into public_content_control default values;

create table public_content_withdrawal (question text primary key);
alter table public_content_control enable row level security;
alter table public_content_withdrawal enable row level security;

create function protect_public_content() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  protected boolean;
begin
  if tg_table_name = 'qnode' and tg_op = 'UPDATE' then
    if old.origin = 'batch' and new.origin <> 'batch' then
      new.public_hidden := true;
    end if;
  end if;

  if tg_op = 'TRUNCATE' then
    protected := true;
  elsif tg_table_name = 'qnode' then
    protected := (tg_op <> 'INSERT' and old.origin = 'batch')
              or (tg_op <> 'DELETE' and new.origin = 'batch');
  elsif tg_table_name = 'tree' then
    protected := (tg_op <> 'INSERT' and old.kind = 'daily')
              or (tg_op <> 'DELETE' and new.kind = 'daily');
  elsif tg_table_name = 'qnode_suggestion' then
    protected := exists (
      select from qnode where origin = 'batch'
        and case tg_op when 'INSERT' then id = new.qnode_id
          when 'DELETE' then id = old.qnode_id
          else id in (old.qnode_id, new.qnode_id) end
    );
  elsif tg_table_name = 'tree_occurrence' then
    protected := exists (
      select from tree where kind = 'daily'
        and case tg_op when 'INSERT' then id = new.tree_id
          when 'DELETE' then id = old.tree_id
          else id in (old.tree_id, new.tree_id) end
    );
  elsif tg_table_name = 'semantic_relation' then
    protected := exists (select from qnode where origin = 'batch' and id = old.from_id)
             and exists (select from qnode where origin = 'batch' and id = old.to_id);
  elsif tg_table_name = 'qedge' then
    protected := exists (select from qnode where origin = 'batch' and id = old.parent_id)
             and exists (select from qnode where origin = 'batch' and id = old.child_id);
  else
    protected := true;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'qnode' then
    protected := protected or new.id is distinct from old.id or new.number is distinct from old.number;
  elsif tg_op = 'UPDATE' and tg_table_name = 'tree' then
    protected := protected or new.slug is distinct from old.slug;
  end if;

  if tg_op = 'INSERT' and tg_table_name in ('qnode', 'tree') and not protected
     and current_setting('starskein.direct_link_writer', true) is distinct from 'on'
     and current_setting('starskein.public_content_writer', true) is distinct from 'on'
     and (select guarded from public_content_control for share) then
    raise exception 'Direct links require the registration workflow';
  end if;

  if protected and current_setting('starskein.public_content_writer', true) is distinct from 'on'
     and (select guarded from public_content_control for share) then
    raise exception 'Public content writes require the publication workflow';
  end if;
  if tg_op = 'TRUNCATE' then return null; end if;
  if tg_op = 'DELETE' then
    if tg_table_name = 'qnode' then
      if old.origin = 'batch' then
        insert into public_content_withdrawal(question) values (old.normalized_question) on conflict do nothing;
      end if;
    end if;
    return old;
  end if;
  return new;
end
$$;

create trigger protect_public_qnode before insert or delete or update of
  id, origin, status, public_hidden, body, identity_scope, normalized_question, primary_category,
  number, tags, level, created_at on qnode for each row execute function protect_public_content();
create trigger protect_public_tree before insert or delete or update of
  slug, title, kind, root_node_id, category, author_id, summary, published_at, publish_date
  on tree for each row execute function protect_public_content();
create trigger protect_public_suggestion before insert or delete or update of
  id, qnode_id, text, position on qnode_suggestion for each row execute function protect_public_content();
create trigger protect_public_occurrence before insert or delete or update on tree_occurrence
  for each row execute function protect_public_content();

-- These derived discovery changes are refreshed by publication. Guard revocations
-- separately because their old projected reason or folded link may be sensitive.
create trigger protect_public_equivalence before insert or update or delete on qnode_equivalence
  for each row execute function protect_public_content();
create trigger protect_public_walked_edge before update or delete on qedge
  for each row execute function protect_public_content();
create trigger protect_public_relation before update of reason, active, votes, from_id, to_id or delete on semantic_relation
  for each row when (old.active)
  execute function protect_public_content();

do $$
declare
  item text;
begin
  foreach item in array array['qnode', 'tree', 'qnode_suggestion', 'tree_occurrence', 'qnode_equivalence', 'qedge', 'semantic_relation']
  loop
    execute format('create trigger protect_public_truncate before truncate on %I for each statement execute function protect_public_content()', item);
  end loop;
end
$$;
