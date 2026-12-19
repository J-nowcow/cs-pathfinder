import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const names = [
  'DB 연결과 자원 분리', '쿼리와 인덱스', '동시성과 데이터 정합성', '캐시와 무효화',
  '메시지 큐와 작업자', '재시도와 중복 처리', '네트워크와 시간 제한', 'API 계약과 호환성',
  '배포와 변경 관리', '관측과 성능 분석', '웹 렌더링과 화면 상태', '모바일과 오프라인',
  '파일과 데이터 처리', '검색과 페이지 나누기', '분산 처리와 복제', '시간과 예약 작업',
  '메모리와 런타임', '시스템 설계와 비용',
];

const orders = [
  ['recommended', 'alternate1', 'alternate2'], ['recommended', 'alternate2', 'alternate1'],
  ['alternate1', 'recommended', 'alternate2'], ['alternate2', 'recommended', 'alternate1'],
  ['alternate1', 'alternate2', 'recommended'], ['alternate2', 'alternate1', 'recommended'],
];

function ranked(values, seed) {
  return values.map((value, index) => ({ value, rank: createHash('sha256').update(seed + '/' + index).digest('hex') }))
    .sort((a, b) => a.rank.localeCompare(b.rank)).map(entry => entry.value);
}

function firstAt(values, first) {
  const loc = values.indexOf(first);
  [values[0], values[loc]] = [values[loc], values[0]];
  return values;
}

function placement(id, sourceClue) {
  const [area, row] = id.split('-').map(Number);
  const choiceBlock = Math.floor((row - 1) / 6);
  const choiceDeck = ranked(orders, 'choice/' + area + '/' + choiceBlock);
  if (area === 1 && choiceBlock === 0) firstAt(choiceDeck, orders[0]);
  const evidenceBlock = Math.floor((row - 1) / 3);
  const evidenceDeck = ranked([0, 1, 2], 'clue/' + area + '/' + evidenceBlock);
  if (area === 1 && evidenceBlock === 0) firstAt(evidenceDeck, 1);
  const areaDeck = ranked([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], 'clue/v3/' + area);
  if (area === 1) firstAt(areaDeck, 1);
  const observationsAt = target => {
    if (id === '01-01') return [0, 1, 2];
    const order = ranked([0, 1, 2].filter(i => i !== sourceClue), 'observations/' + id);
    order.splice(target, 0, sourceClue);
    return order;
  };
  return {
    order: choiceDeck[(row - 1) % 6],
    observationOrder: observationsAt(areaDeck[row - 1]),
    previousObservationOrder: observationsAt(evidenceDeck[(row - 1) % 3]),
  };
}

export async function loadManuscripts(directory, { complete = false } = {}) {
  const files = await readdir(directory).catch(error => {
    if (error.code === 'ENOENT' && !complete) return [];
    throw error;
  });
  const data = [];
  const titles = new Set();
  const situations = new Set();
  const ids = new Set();
  for (const file of files.filter(file => file.endsWith('.md')).sort()) {
    const path = join(directory, file);
    const number = file.slice(0, -3);
    const group = names[Number(number) - 1];
    const require = (condition, message) => {
      if (!condition) throw new Error(file + ' ' + message);
    };
    require(/^\d{2}$/.test(number) && group, '분야 파일 이름을 확인하세요.');
    const lines = (await readFile(path, 'utf8')).replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
    require(lines[0]?.trim() === '# ' + number + ' ' + group && lines[1]?.trim() === '', '첫 줄과 빈 줄을 확인하세요.');
    const fields = line => {
      const row = line.trim();
      if (!row.startsWith('|') || !row.endsWith('|')) return [];
      return row.slice(1, -1).split('|').map(value => value.trim());
    };
    require(lines.length >= 5 && fields(lines[2]).length === 14
      && fields(lines[3]).length === 14 && fields(lines[3]).every(value => /^:?-{3,}:?$/.test(value)),
    'Markdown 표의 머리글과 구분선을 확인하세요.');
    for (const [i, line] of lines.slice(4).entries()) {
      if (!line.trim()) continue;
      const cells = fields(line);
      require(cells.length === 14 && cells.every(Boolean), (i + 5) + '행에서 값 14개를 확인하세요.');
      const [id, title, situation, ...rest] = cells;
      require(new RegExp('^' + number + '-(?:0[1-9]|1[0-2])$').test(id) && !ids.has(id), id + '의 ID를 확인하세요.');
      const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
      require(!titles.has(normalize(title)) && !situations.has(normalize(situation)), id + '의 제목 또는 상황이 중복됩니다.');
      const observations = rest.slice(0, 3).map(value => {
        const separator = value.indexOf('=');
        const name = value.slice(0, separator).trim();
        const detail = value.slice(separator + 1).trim();
        require(separator > 0 && name && detail, id + '의 관찰 제목과 자료를 확인하세요.');
        return { name, detail };
      });
      require(new Set(observations.map(o => normalize(o.name))).size === 3, id + '의 관찰 제목이 중복됩니다.');
      const [clue, recommended, explanation, alternate1, feedback1, alternate2, feedback2, keyword] = rest.slice(3);
      require(/^[1-3]$/.test(clue), id + '의 결정적 근거는 1~3이어야 합니다.');
      require(new Set([recommended, alternate1, alternate2].map(normalize)).size === 3, id + '의 조치가 중복됩니다.');
      require(!/[\x00-\x1f]/.test(keyword) && /[\p{L}\p{N}]/u.test(keyword), id + '의 탐색어를 확인하세요.');
      const choices = {
        recommended: { label: recommended, feedback: explanation },
        alternate1: { label: alternate1, feedback: feedback1 },
        alternate2: { label: alternate2, feedback: feedback2 },
      };
      const sourceClue = Number(clue) - 1;
      const { order, observationOrder, previousObservationOrder } = placement(id, sourceClue);
      data.push({ id, group, title, situation, observations: observationOrder.map(i => observations[i]), observationOrder, previousObservationOrder,
        clue: observationOrder.indexOf(sourceClue), choices: order.map(key => choices[key]), choiceOrder: order, answer: order.indexOf('recommended'), keyword });
      ids.add(id);
      titles.add(normalize(title));
      situations.add(normalize(situation));
    }
  }
  if (complete) {
    for (let group = 1; group <= names.length; group++) {
      for (let row = 1; row <= 12; row++) {
        const id = [group, row].map(n => String(n).padStart(2, '0')).join('-');
        if (!ids.has(id)) throw new Error(id + ' 원고가 필요합니다.');
      }
    }
  }
  return data.sort((a, b) => a.id.localeCompare(b.id));
}
