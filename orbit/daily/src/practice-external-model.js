import { validPlan } from './practice-model.js';

const publicOverview = {
  '10-04': ['공통 준비 뒤 추천과 재고 조회가 함께 진행돼요. 두 조회가 모두 끝나야 첫 화면을 보여 줘요.', '병렬 호출과 첫 화면'],
  '14-08': ['기호가 있는 상품 번호와 기호가 없는 번호를 검색해요. 이름 검색에서는 단어 검색을 유지해요.', '상품 번호 검색'],
};

const own = Object.hasOwn;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnly = (value, names) => isObject(value) && Object.keys(value).every(key => names.includes(key));

function checksum(text) {
  let value = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) value = BigInt.asUintN(64, (value ^ BigInt(byte)) * 0x100000001b3n);
  return value.toString(16).padStart(16, '0').toUpperCase();
}

function describeField(field) {
  const { key, label, options, min, max, step } = field;
  if (options) return key + ' (' + label + ') ' + options.map(([value, name]) => JSON.stringify(value) + ' = ' + name).join(', ');
  const unit = key === 'start' ? '정오 기준 분, 음수는 정오 전 · ' : '';
  return key + ' (' + label + ') ' + unit + min + '~' + max + ' 정수, 간격 ' + step;
}

export function externalQuestion(incident, condition, selected) {
  const sources = incident.sources(incident.input[condition]);
  const chosen = sources.flatMap((source, index) => selected.includes(index) ? [source] : []);
  const [brief, title] = publicOverview[incident.id] ?? [incident.brief, incident.title];
  const expected = incident.metrics[0];
  const publicText = [
    'Orbit 실전 ' + incident.id + ' · ' + title,
    brief,
    '목표 · ' + incident.goal,
    '계산 규칙 · ' + incident.formula,
    '조치의 허용 값 · ' + incident.fields.map(describeField).join(' / '),
    '자료 제목 · ' + sources.map(source => source.label).join(' / '),
    '이 질문에 넣은 자료 · ' + (chosen.length ? chosen.map(source => source.label + ' [' + source.rows.map(({ label, value }) => label + ' = ' + value).join(' / ') + ']').join(' / ') : '없음'),
    '공개된 내용으로 판단할 수 있으면 허용된 조치 하나를 제안하세요. 판단에 필요한 자료가 빠져 있으면 아직 공유하지 않은 제목 하나를 정확히 요청하세요.',
    'JSON 객체 하나만 답하세요. 조치가 있으면 “표식”과 “조치”를 넣고 각 필드는 위의 값 그대로 쓰세요.',
    '예상 수치를 적으려면 “예상”에 “항목” ' + JSON.stringify(expected) + '과 “값”에 단위 없는 숫자를 넣으세요. 예상은 생략할 수 있어요.',
    '자료가 필요하면 “조치”나 “예상” 대신 “자료요청”에 위 자료 제목 하나만 넣으세요.',
  ].join('\n');
  const tag = incident.id + '/' + checksum(publicText);
  const example = Object.fromEntries(incident.fields.map(field => [field.key, field.options?.[0][0] ?? field.min]));
  return {
    title, tag, sources, selected: chosen.map(source => source.label),
    prompt: publicText + '\n이 질문의 표식 · ' + tag + '\n형식 예시 (조치 값은 형식 설명용) · '
      + JSON.stringify({ 표식: tag, 조치: example }),
  };
}

function duplicateKeys(json) {
  const levels = [];
  for (const item of json.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    if (item[0] === '{') levels.push(new Set());
    else if (item[0] === '}') levels.pop();
    else if (json.slice(item.index + item[0].length).trimStart().startsWith(':')) {
      const key = JSON.parse(item[0]);
      if (levels.at(-1)?.has(key)) return true;
      levels.at(-1)?.add(key);
    }
  }
  return false;
}

export function parseExternalReply(incident, question, raw) {
  if (typeof raw !== 'string' || raw.length > 4000 || !raw.trim()) return { error: 'empty' };
  const json = raw.trim().replace(/^```(?:json)?\s*\n([\s\S]+?)\n```$/i, '$1');
  let value;
  try { value = JSON.parse(json); }
  catch { return { error: 'format' }; }
  if (!hasOnly(value, ['표식', '조치', '예상', '자료요청']) || duplicateKeys(json) || typeof value.표식 !== 'string') {
    return { error: 'format' };
  }
  if (value.표식 !== question.tag) return { error: 'stale' };
  if (own(value, '자료요청')) {
    if (own(value, '조치') || own(value, '예상') || typeof value.자료요청 !== 'string'
      || !question.sources.some(source => source.label === value.자료요청) || question.selected.includes(value.자료요청)) {
      return { error: 'source' };
    }
    return { request: value.자료요청 };
  }
  if (!hasOnly(value.조치, incident.fields.map(field => field.key)) || !validPlan(incident, value.조치)) {
    return { error: 'plan' };
  }
  if (own(value, '예상') && (!hasOnly(value.예상, ['항목', '값']) || value.예상.항목 !== incident.metrics[0]
    || typeof value.예상.값 !== 'number' || !Number.isFinite(value.예상.값) || value.예상.값 < 0 || value.예상.값 > 1e9)) {
    return { error: 'expected' };
  }
  return { plan: value.조치, prediction: value.예상?.값 };
}
