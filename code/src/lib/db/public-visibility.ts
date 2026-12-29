// Source reads work before and after migration 0023. Reading the whole-row
// field as JSON lets the old schema return NULL for the missing hide column.
export function publicNodeHiddenSql(alias: string) {
  return `((to_jsonb(${alias})->>'public_hidden') is not distinct from 'true')`
}

export function publicNodeEmbargoSql(nodeId: string, date: string) {
  return `exists (
    select from tree publication
    where publication.publish_date > ${date}
      and (publication.root_node_id = ${nodeId} or exists (
        select from tree_occurrence occurrence
         where occurrence.tree_id = publication.id and occurrence.qnode_id = ${nodeId}
      ))
  )`
}

export function publicDailyTreeSql(tree: string, date: string) {
  return `${tree}.author_id is null and not exists (
    select from tree_occurrence o join qnode child on child.id = o.qnode_id
     where o.tree_id = ${tree}.id
       and (child.origin <> 'batch' or child.status <> 'ready'
         or ${publicNodeHiddenSql('child')} or ${publicNodeEmbargoSql('child.id', date)})
  )`
}

export function publicSuggestionVisibleSql(alias: string, date: string) {
  return `(to_jsonb(${alias})->>'withdrawn_target') is distinct from 'true'
    and not exists (
      select from qnode target where target.id = ${alias}.target_node_id
        and (${publicNodeHiddenSql('target')} or ${publicNodeEmbargoSql('target.id', date)})
    )`
}
