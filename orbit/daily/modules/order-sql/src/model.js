export const pageSize = 20;
export const pages = [0, 1, 2];
export const maxSql = 12000;
export const maxRows = 300;
export const runMilliseconds = 3000;

export const firstQuery = `SELECT o.order_id, i.item_no
FROM orders AS o
JOIN order_items AS i
  ON i.order_id = o.order_id
ORDER BY o.order_id, i.item_no
LIMIT :page_size
OFFSET :offset;`;

export const ordersFirstQuery = `WITH page_orders AS (
  SELECT order_id FROM orders ORDER BY order_id LIMIT :page_size OFFSET :offset
)
SELECT o.order_id, i.item_no
FROM page_orders AS o
JOIN order_items AS i ON i.order_id = o.order_id
ORDER BY o.order_id, i.item_no;`;

export function seedSQL(raw) {
  return `CREATE TABLE orders (order_id INTEGER PRIMARY KEY);
CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders(order_id),
  item_no INTEGER NOT NULL,
  PRIMARY KEY (order_id, item_no)
) WITHOUT ROWID;
INSERT INTO orders VALUES ${raw.map(({ orderId }) => '(' + orderId + ')').join(',')};
INSERT INTO order_items VALUES ${raw.flatMap(({ orderId, itemRows }) =>
  Array.from({ length: itemRows }, (_, i) => '(' + orderId + ',' + (i + 1) + ')')).join(',')};\n`;
}

const rowKey = (order, item) => order + '/' + item;

export function audit(raw, results) {
  const ledger = new Map(raw.map(({ orderId, itemRows }) => [orderId, itemRows]));
  const places = new Map();
  const audited = results.map(({ columns, rows, integer }, page) => {
    const expectedOrders = raw.slice(page * pageSize, (page + 1) * pageSize);
    const expected = new Set(expectedOrders.flatMap(({ orderId, itemRows }) =>
      Array.from({ length: itemRows }, (_, i) => rowKey(orderId, i + 1))));
    const shape = columns.length === 2 && columns[0] === 'order_id' && columns[1] === 'item_no';
    const counts = new Map();
    const appeared = new Map();
    let previous = null;
    const duplicates = [];
    const outside = [];
    const invalid = [];
    const sequence = [];
    const marks = rows.map(([order, item], i) => {
      const flags = [];
      if (!shape || !integer[i] || !ledger.has(order) || item < 1 || item > ledger.get(order)) {
        invalid.push(i + 1);
        return ['잘못된 행'];
      }
      const key = rowKey(order, item);
      if (!expected.has(key)) {
        outside.push(i + 1);
        flags.push('다른 쪽 주문');
      }
      if (counts.has(key)) {
        duplicates.push(i + 1);
        flags.push('중복 상품');
      }
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (previous && (order < previous[0] || (order === previous[0] && item < previous[1]))) {
        sequence.push(i + 1);
        flags.push('순서');
      }
      previous = [order, item];
      if (!appeared.has(order)) appeared.set(order, { items: new Set(), indexes: [] });
      const seen = appeared.get(order);
      seen.items.add(item);
      seen.indexes.push(i + 1);
      return flags;
    });
    const missing = expectedOrders.filter(({ orderId, itemRows }) => itemRows > 0 && !appeared.has(orderId)).map(row => row.orderId);
    const clipped = [];
    for (const [order, { items, indexes }] of appeared) {
      if (!places.has(order)) places.set(order, []);
      places.get(order).push({ page, indexes });
      if (items.size === ledger.get(order)) continue;
      const missingItems = Array.from({ length: ledger.get(order) }, (_, i) => i + 1).filter(item => !items.has(item));
      indexes.forEach(i => marks[i - 1].push('상품 잘림'));
      clipped.push({ order, missingItems, indexes });
    }
    const good = shape && [missing, clipped, outside, duplicates, invalid, sequence].every(group => group.length === 0);
    return { page, marks, good, shape, orders: appeared.size, expectedOrders: expectedOrders.length,
      expectedRows: expected.size, missing, clipped, duplicates, outside, invalid, sequence };
  });
  const overlaps = [...places].filter(([, locations]) => locations.length > 1);
  for (const [, locations] of overlaps) for (const { page, indexes } of locations) {
    indexes.forEach(i => audited[page].marks[i - 1].push('여러 쪽에 걸침'));
  }
  return { pages: audited, overlaps, good: audited.every(page => page.good) };
}
