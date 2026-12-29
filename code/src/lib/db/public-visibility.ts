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
