export function validReadingPoint(value) {
  return value && typeof value.id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value.id)
    && [value.top, value.width, value.height].every(Number.isFinite)
    && Math.abs(value.top) <= 10000 && value.width > 0 && value.height > 0;
}

export function findReadingPoint(root) {
  const controls = root.querySelectorAll('h1[id], h2[id], h3[id], input[id], textarea[id], select[id], button[id], summary[id]');
  let nearest;
  for (const node of controls) {
    const { top, bottom } = node.getBoundingClientRect();
    if (bottom <= 0 || top >= innerHeight || !node.id) continue;
    if (node === document.activeElement) return { id: node.id, top, width: innerWidth, height: innerHeight };
    if (!nearest || Math.abs(top) < Math.abs(nearest.top)) nearest = { id: node.id, top, width: innerWidth, height: innerHeight };
  }
  return nearest;
}

export function restoreReadingPoint(root, position, point) {
  window.scrollTo(0, position ?? 0);
  if (!validReadingPoint(point) || point.width === innerWidth && point.height === innerHeight) return;
  const target = root.querySelector('#' + CSS.escape(point.id));
  if (!target?.getClientRects().length) return;
  const top = Math.min(Math.max(point.top, 8), innerHeight - Math.min(target.offsetHeight, 64) - 8);
  window.scrollBy(0, target.getBoundingClientRect().top - top);
}
