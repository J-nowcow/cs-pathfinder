// Source reads work before and after migration 0023. Reading the whole-row
// field as JSON lets the old schema return NULL for the missing hide column.
export function publicNodeHiddenSql(alias: string) {
  return `((to_jsonb(${alias})->>'public_hidden') is not distinct from 'true')`
}
