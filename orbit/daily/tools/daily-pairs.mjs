import { readFile } from 'node:fs/promises';
import { principles } from '../src/principles.js';

const questionIndex = new URL('../examples/pathfinder-index.json', import.meta.url);

export async function loadPairs(path, incidents, { complete = false } = {}) {
  const raw = await readFile(path, 'utf8').catch(error => {
    if (error.code === 'ENOENT' && !complete) return '';
    throw error;
  });
  if (!raw.trim()) {
    if (complete) throw new Error('원리연결.md에 짝 원리 표가 필요합니다.');
    return {};
  }
  const titles = JSON.parse(await readFile(questionIndex, 'utf8'));
  const questionIds = new Set(titles.map(question => question.id));
  const active = new Set(incidents.map(incident => incident.id));
  const rows = raw.replace(/^\uFEFF/, '').split(/\r?\n/).map((line, i) => ({ line: line.trim(), number: i + 1 }))
    .filter(row => row.line.includes('|'));
  const cells = line => line.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'));
  const identifier = value => value.replace(/^`([^`]+)`$/, '$1');
  if (rows.length < 2 || cells(rows[0].line).length !== 5 || cells(rows[1].line).length !== 5
    || !cells(rows[1].line).every(cell => /^:?-{3,}:?$/.test(cell)))
    throw new Error('원리연결.md의 머리글과 구분선은 각각 5열이어야 합니다.');

  const pairs = {};
  for (const row of rows.slice(2)) {
    const values = cells(row.line);
    if (values.length !== 5 || values.some(value => !value))
      throw new Error('원리연결.md ' + row.number + '행에서 값 5개를 확인하세요.');
    const [firstCell, title, explanation, prompt, targetCell] = values;
    const first = identifier(firstCell);
    const target = identifier(targetCell);
    if (!/^(?:0[1-9]|1[0-8])-(?:01|03|05|07|09|11)$/.test(first) || Object.hasOwn(pairs, first))
      throw new Error('원리연결.md에서 중복되었거나 짝의 첫 사건이 아닌 ID ' + first + '를 확인하세요.');
    const second = first.slice(0, 3) + String(Number(first.slice(3)) + 1).padStart(2, '0');
    if (!active.has(first) || !active.has(second))
      throw new Error('원리연결.md의 ' + first + '와 ' + second + '에 해당하는 원고가 필요합니다.');
    const link = target === '-' ? null : questionIds.has(target) ? { name: 'indexed', id: target }
      : Object.hasOwn(principles, target) ? { name: 'principle', id: target } : undefined;
    if (link === undefined) throw new Error('원리연결.md ' + row.number + '행의 질문 또는 원리 ID를 확인하세요.');
    pairs[first] = { title, explanation, prompt, link };
  }
  if (complete && Object.keys(pairs).length !== 108) throw new Error('원리연결.md에서 108쌍을 확인하세요.');
  return pairs;
}
