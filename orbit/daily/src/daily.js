import { dailyCases, dailyById, hasDaily, dailyHistory, dailyLayout, grade, pairId, pairNote, restoreDailyDraft, localDay, recommend, isDay, paymentTiming, paymentModel, simulatePayment } from './daily-model.js';
import { questions } from './pathfinder.js';
import { principles } from './principles.js';
import { dailyConnection } from './daily-connections.js';
import { practiceById } from './practice-model.js';
import { experimentView, experiments } from './daily-experiments.js';

import { cleanDailyDraft, dailyPrefix as prefix } from './daily-transfer.js';
const emptyDraft = () => ({ layout: dailyLayout, opened: [], expanded: [], clue: null, choice: null, retry: null, position: 0 });
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const shortcut = (name, id = '') => '#/' + name + (id ? '/' + id : '');
const dailyLink = (name, label, id = '') => '<a class="daily-link" href="' + shortcut(name, id) + '" data-nav="' + name + (id ? ':' + id : '') + '">' + escape(label) + '</a>';
const action = (name, label, extra = '') => '<button type="button" data-daily="' + name + '" ' + extra + '>' + escape(label) + '</button>';

function recommendationText(pin) {
  if (pin.reason === 'practice') {
    const source = dailyById[pin.source]?.title;
    if (source) return '어제 ‘' + source + '’에서 놓친 ' + (pin.focus === 'action' ? '조치' : '근거') + '를 다른 상황에서 연습해요.';
  }
  return ({
    start: '',
    variety: '추천과 풀이 기록에서 덜 접한 분야를 골랐어요.',
    new: '아직 풀지 않은 사건을 처음 추천해요.',
    unplayed: '전에 추천한 사건이에요. 아직 남긴 판단이 없어요.',
    revisit: '모든 사건에 판단을 남겼어요. 추천이나 풀이 기록이 가장 오래된 사건부터 다시 살펴봐요.',
  })[pin.reason] ?? '';
}

const milliseconds = value => new Intl.NumberFormat('ko-KR').format(value) + 'ms';
const paymentStages = [
  { name: '연결 대기', duration: paymentTiming.wait, css: 'wait' },
  { name: '조회', duration: paymentTiming.query, css: 'query' },
  { name: '변환', duration: paymentTiming.transform, css: 'transform' },
];

function paymentEvidence(option) {
  if (option === 0) {
    return '<figure class="daily-timing"><figcaption>결제 요청부터 완료까지</figcaption><div class="daily-axis"><span>0ms</span><span>'
      + milliseconds(simulatePayment(true).completedAt) + '</span></div><div class="daily-timeline" aria-hidden="true">'
      + paymentStages.map(stage => '<span class="' + stage.css + '" style="flex:' + stage.duration + '"></span>').join('') + '</div><dl>'
      + paymentStages.map(stage => '<div><dt><i class="' + stage.css + '" aria-hidden="true"></i>' + stage.name + '</dt><dd>' + milliseconds(stage.duration) + '</dd></div>').join('')
      + '</dl></figure>';
  }
  if (option === 1) {
    return '<figure class="daily-pool"><figcaption>정산이 사용 중인 DB 연결 8개</figcaption><ol aria-label="연결별 사용 상태">'
      + Array.from({ length: 8 }, (_, i) => '<li><small>' + (i + 1) + '번</small><span>정산</span></li>').join('') + '</ol></figure>';
  }
  return '';
}

function paymentExperiment(work) {
  const plans = [
    { id: 'hold', label: '파일을 기다리며 연결을 잡는다', hold: true },
    { id: 'defer', label: '파일이 온 뒤 연결을 빌린다', hold: false },
  ];
  const fileAt = Number.isInteger(work.fileAt) && work.fileAt >= paymentModel.minFileAt && work.fileAt <= paymentModel.maxFileAt
    ? work.fileAt : paymentModel.fileAt;
  return '<section class="daily-experiment" aria-labelledby="daily-experiment-title"><h2 id="daily-experiment-title">정산이 연결을 빌리는 시점 바꾸기</h2>'
    + '<p>연결은 8개예요. 첫 조건에서는 정산 8건이 0ms에 연결을 모두 빌리고 파일을 기다려요. 두 조건 모두 파일이 도착하면 정산 SQL을 10ms씩 실행해요.</p>'
    + '<p>결제는 0ms에 도착해요. 동시에 연결을 빌리려 하면 정산이 우선이에요. 결제 요청은 8ms 동안 조회한 뒤 연결을 돌려줘요. 이어서 2ms 동안 결과를 변환해요.</p>'
    + '<label class="daily-file" for="daily-file-at">정산 파일 도착 시각 <input type="number" id="daily-file-at" min="'
    + paymentModel.minFileAt + '" max="' + paymentModel.maxFileAt + '" step="1" value="' + fileAt + '" aria-describedby="daily-file-range"> ms</label>'
    + '<small id="daily-file-range">0~2,000ms</small><p id="daily-file-error" class="err" role="status" hidden>0~2,000 사이의 정수를 입력하세요.</p>'
    + '<table><caption class="visually-hidden">두 조건에서 계산한 결제와 정산 시간</caption><thead><tr><th scope="col">정산의 연결 사용</th>'
    + '<th scope="col">결제 대기</th><th scope="col">결제 완료</th><th scope="col">마지막 정산 완료</th></tr></thead><tbody>'
    + plans.map(plan => {
      const evaluated = work.simulated?.find(run => run?.plan === plan.id
        && Number.isInteger(run.fileAt) && run.fileAt >= paymentModel.minFileAt && run.fileAt <= paymentModel.maxFileAt);
      const result = evaluated && simulatePayment(plan.hold, evaluated.fileAt);
      return '<tr><th scope="row">' + action('simulate', plan.label + ' · 실행',
        'class="daily-link" data-plan="' + plan.id + '"') + '</th><td>' + (result ? milliseconds(result.wait) : '—')
        + '</td><td>' + (result ? milliseconds(result.completedAt) : '—') + '</td><td>'
        + (result ? milliseconds(result.finalSettlementAt) : '—') + '</td></tr>';
    }).join('') + '</tbody></table></section>';
}

function linkedTitle(name, id) {
  return name === 'principle' ? principles[id].name : questions[id].title;
}

function pairedReview(incident) {
  const peer = dailyById[pairId(incident.id)];
  if (!peer) return '';
  const note = pairNote(incident.id);
  return '<details class="daily-pair" id="daily-pair"><summary>원리와 짝 사건</summary>'
    + (note ? '<h3>' + escape(note.title) + '</h3><p>' + escape(note.explanation) + '</p>'
      + '<p><strong>두 번째 상황에서 생각해 볼 질문</strong><br>' + escape(note.prompt) + '</p>'
      + (note.link ? '<a class="daily-link" data-daily="pair-resource" href="' + shortcut(note.link.name, note.link.id) + '">'
        + escape(linkedTitle(note.link.name, note.link.id)) + ' →</a>' : '') : '')
    + '<a class="daily-link" href="' + shortcut('daily', peer.id) + '" data-daily="pair">짝 사건 · ' + escape(peer.title)
    + ' →</a></details>';
}

function verdict(incident, row, heading) {
  const result = grade(incident, row.data);
  const selected = incident.choices[row.data.choice];
  const clue = incident.observations[incident.clue];
  const marked = incident.observations[row.data.clue];
  return '<div class="daily-verdict"><h3>' + heading + '</h3><dl><div><dt>고른 조치</dt><dd><strong>'
    + (result.action ? '목표에 맞는 조치예요.' : '이 조치로는 목표를 이루기 어려워요.') + '</strong><span>' + escape(selected.label) + '</span>'
    + '<p>' + escape(selected.feedback) + '</p></dd></div><div><dt>표시한 근거</dt><dd><strong>'
    + (result.evidence ? '결정적인 근거를 찾았어요.' : '결정적인 근거는 ‘' + escape(clue.name) + '’에 있어요.') + '</strong>'
    + (result.evidence ? '' : '<p>' + (marked ? '내가 표시한 자료 · ' + escape(marked.name) : '표시한 자료가 없어요.') + '</p>')
    + '<p>' + escape(clue.detail) + '</p></dd></div></dl>'
    + (result.action ? '' : '<details><summary>권장 조치와 적용 후 확인할 점</summary><p><strong>'
      + escape(incident.choices[incident.answer].label) + '</strong></p><p>' + escape(incident.choices[incident.answer].feedback) + '</p></details>') + '</div>';
}

export function createDaily({ records, record, notify, repaint, connect, current, markWork }) {
  const memory = new Map();
  const pending = new Set();
  let busy = false;
  let readFailed = false;

  function read(key) {
    if (pending.has(key)) return memory.get(key);
    try {
      const item = JSON.parse(localStorage.getItem(prefix + key));
      if (item === null) memory.delete(key);
      else memory.set(key, item);
      return item;
    } catch (error) {
      if (error instanceof SyntaxError) {
        memory.delete(key);
        return null;
      }
      readFailed = true;
      return memory.get(key) ?? null;
    }
  }
  function write(key, item) {
    memory.set(key, item);
    try {
      localStorage.setItem(prefix + key, JSON.stringify(item));
      pending.delete(key);
    } catch {
      pending.add(key);
    }
  }
  function pins() {
    const keys = new Set(memory.keys());
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(prefix + 'day.')) keys.add(key.slice(prefix.length));
      }
    } catch {
      readFailed = true;
    }
    return Object.fromEntries([...keys].filter(key => key.startsWith('day.') && isDay(key.slice(4)))
      .map(key => [key.slice(4), read(key)]).filter(([, value]) =>
        value && hasDaily(value.id) && ['start', 'practice', 'variety', 'new', 'unplayed', 'revisit'].includes(value.reason)
        && (value.reason !== 'practice' || hasDaily(value.source) && ['action', 'evidence'].includes(value.focus))));
  }
  function today(date = new Date()) {
    const day = localDay(date);
    const load = () => {
      const saved = pins();
      const pin = recommend({ cases: dailyCases, events: records(), pins: saved, day });
      if (!saved[day] && pin) write('day.' + day, pin);
      return { day, pin };
    };
    return navigator.locks ? navigator.locks.request('orbit.paths.archive', load).catch(load) : Promise.resolve(load());
  }
  function draft(id) {
    const saved = cleanDailyDraft(id, read('draft.' + id));
    return saved ? restoreDailyDraft(dailyById[id], saved) : emptyDraft();
  }
  function update(id, patch, edited = true) {
    const before = draft(id);
    const changed = Object.entries(patch).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]));
    if (changed) write('draft.' + id, { ...before, ...patch, ...(edited ? { updated: Date.now() } : {}) });
  }
  function view(id, patch) {
    if (hasDaily(id)) update(id, patch, false);
  }
  function position(id, value) {
    if (hasDaily(id) && Math.abs(draft(id).position - value) > 1) view(id, { position: value });
  }
  function storageNotice() {
    return pending.size || readFailed ? '<aside class="daily-warning" role="status">브라우저에 저장하지 못한 내용이 있어요. 이 화면에서 이어갈 수 있어요. '
      + action('save', '다시 저장') + '</aside>' : '';
  }
  const allAttempts = () => dailyHistory(records());
  const incidentId = route => route.name === 'today' ? route.dailyPin?.id : route.name === 'daily' ? route.id : null;

  function controls(incident, work, shown, active) {
    const observations = incident.observations.map(({ name, detail }, i) => {
      const opened = work.opened.includes(i);
      const expanded = work.expanded.includes(i);
      const marked = work.clue === i;
      return '<li class="daily-observation"><h3><button type="button" id="daily-observation-' + i + '" data-daily="open" data-option="' + i
        + '" aria-expanded="' + expanded + '" aria-controls="daily-data-' + i + '"><span class="daily-chevron" aria-hidden="true"></span>'
        + '<span>' + escape(name) + '</span>' + (marked ? '<small>표시한 근거</small>' : opened ? '<small>열어봄</small>' : '') + '</button></h3>'
        + '<div id="daily-data-' + i + '" class="daily-data"' + (expanded ? '' : ' hidden') + '>'
        + (expanded ? '<p>' + escape(detail) + '</p>' + (incident.id === '01-01' ? paymentEvidence(i) : '') + (active ? action('clue', marked ? '근거 표시 해제' : '결정적 근거로 표시',
          'id="daily-clue-' + i + '" class="daily-mark" data-option="' + i + '" aria-pressed="' + marked + '"') : '') : '') + '</div></li>';
    }).join('');
    return '<section class="daily-evidence" aria-labelledby="daily-evidence"><h2 id="daily-evidence" tabindex="-1">관찰 자료</h2>'
      + (active ? '<p class="daily-evidence-guide">관찰 자료를 열고 조치의 근거 하나를 표시하세요.</p>' : '') + '<ul>' + observations + '</ul></section>'
      + (shown && !active ? '' : '<form id="daily-judgment"><fieldset><legend>무엇을 먼저 하겠어요?</legend>'
        + '<div class="daily-options">' + incident.choices.map(({ label }, i) => '<label><input type="radio" name="daily-choice" id="daily-choice-' + i + '" value="'
          + i + '"' + (work.choice === i ? ' checked' : '') + '><span>' + escape(label) + '</span></label>').join('')
        + '</div></fieldset><button type="submit" class="btn primary" id="daily-submit"' + (work.choice === null || busy ? ' disabled' : '')
        + '>판단 확인</button></form>');
  }
  function caseView(route) {
    const id = incidentId(route);
    const incident = dailyById[id];
    if (!incident) return '<section class="daily-sheet"><h1>' + (route.name === 'today' ? '오늘의 사건' : '사건을 찾을 수 없어요.') + '</h1><p>'
      + (route.name === 'today' ? '이 실행본에는 아직 풀 수 있는 가상 사례가 없어요.' : '사건 탐색에서 다른 사건을 고를 수 있어요.')
      + '</p>' + dailyLink('daily-cases', '사건 탐색') + '</section>';
    const work = draft(id);
    const rows = allAttempts().get(id) ?? [];
    const first = rows[0], last = rows.at(-1);
    const active = !last || work.retry === last.id;
    if (!active) {
      work.opened = [...new Set([...work.opened, ...last.data.opened])];
      work.clue = last.data.clue;
    }
    const onToday = route.name === 'today' && route.dailyDay === localDay();
    const earlier = Boolean(route.fixedDay) || route.name === 'today' && !onToday;
    const routeLink = dailyConnection(incident);
    const sharedLink = pairNote(id)?.link;
    const duplicate = routeLink?.name === sharedLink?.name && routeLink?.id === sharedLink?.id;
    const direct = routeLink && routeLink.name !== 'questions' && (active || !duplicate);
    const search = routeLink?.name === 'questions';
    return '<article class="daily-sheet"><div class="daily-topline"><p><strong id="daily-day-label">' + (onToday ? '오늘의 사건' : earlier ? '이어서 푸는 사건' : '연습 사건') + '</strong> <span>· ' + escape(incident.group)
      + '</span></p><div class="daily-topline-meta"><span class="daily-fiction">가상 사례</span>'

      + '</div></div><h1>' + escape(incident.title) + '</h1>'
      + '<p class="daily-situation">' + escape(incident.situation) + '</p>'
      + (onToday && route.dailyPin.reason !== 'start' ? '<p class="daily-reason">' + escape(recommendationText(route.dailyPin)) + '</p>' : '')
      + (route.name === 'daily' ? '<p class="daily-path"><a class="daily-link" data-nav="daily-cases" href="#/daily-cases">'
        + (route.searchReturn ? '← 검색 결과로' : '← 사건 목록') + '</a></p>' : '')
      + (typeof __ORBIT_PRACTICE__ !== 'undefined' && __ORBIT_PRACTICE__ && Object.hasOwn(practiceById, id)
        ? '<p class="daily-practice"><a id="daily-practice" href="?case=' + id + '" data-do="daily-practice">이 사건의 실전 열기</a><span>실전에서는 자료와 조건을 바꾸어 조치를 검산해요.</span></p>' : '')
      + storageNotice() + controls(incident, work, last, active)
      + (last && !active ? '<section class="daily-result" id="daily-result" tabindex="-1" aria-labelledby="daily-result-title"><h2 id="daily-result-title">판단 복기</h2>'
        + verdict(incident, last, first.id === last.id ? '첫 시도' : '최근 시도')
        + (first.id !== last.id ? '<details class="daily-first"><summary>첫 시도 다시 보기</summary>' + verdict(incident, first, '첫 시도') + '</details>' : '')
        + action('retry', '같은 사건 다시 풀기', 'class="btn"') + '</section>'
        + (id === '01-01' ? paymentExperiment(work) : experimentView(id, work.probe))
        + (id === '02-06' && typeof __ORBIT_PRACTICE__ !== 'undefined' && __ORBIT_PRACTICE__
          ? '<p class="daily-sql-next"><a id="daily-order-sql" class="btn" data-do="daily-sql" href="#/daily/02-06/sql">SQLite에서 첫 쪽의 주문 카드 20개 확인</a><span>주문 48건이 담긴 원장에서 같은 원리를 확인해요.</span></p>' : '')
        + pairedReview(incident)
        : last ? '<details class="daily-first"><summary>첫 시도 보기</summary>' + verdict(incident, first, '첫 시도') + '</details>' : '')
      + '<footer class="daily-footer"><details id="daily-next"><summary>관련 자료와 더 풀기</summary><div class="daily-footer-links">'
      + (direct ? '<a href="' + shortcut(routeLink.name, routeLink.id) + '" class="daily-link" data-daily="related">'
        + (routeLink.name === 'principle' ? 'Orbit 원리 · ' : 'Pathfinder · ') + escape(linkedTitle(routeLink.name, routeLink.id)) + ' →</a>' : '')
      + (search ? '<a href="' + shortcut('questions', encodeURIComponent(routeLink.query)) + '" class="daily-link" data-daily="search">질문 검색 · '
        + escape(routeLink.query) + '</a>' : '')
      + (last && !active ? '<a href="https://www.google.com/search?q=' + encodeURIComponent('"' + incident.keyword + '"')
        + '" target="_blank" rel="noopener noreferrer" class="daily-link daily-web-search" data-daily="web-search"><span>웹에서 검색 · '
        + escape(incident.keyword) + '</span> <small>새 탭 · 인터넷 필요 <span aria-hidden="true">↗</span></small></a>' : '')
      + action('copy', '질문용 사건 복사', 'class="daily-link"')
      + '<a href="' + shortcut('daily', id) + '" class="daily-link" data-daily="copy-link">이 사건 링크 복사</a>'
 + '</div></details></footer></article>';
  }
  function caseRows(route) {
    const attempts = allAttempts();
    const groups = new Map();
    const word = normalize(route.dailyQuery ?? '');
    for (const incident of dailyCases) {
      if (route.dailyGroup && route.dailyGroup !== incident.group) continue;
      if (word && ![incident.title, incident.keyword].some(value => normalize(value).includes(word))) continue;
      const answered = attempts.has(incident.id);
      if (route.dailyFilter === 'unplayed' && answered || route.dailyFilter === 'answered' && !answered) continue;
      if (!groups.has(incident.group)) groups.set(incident.group, []);
      groups.get(incident.group).push({ incident, answered });
    }
    const resultCount = [...groups.values()].reduce((total, rows) => total + rows.length, 0);
    const applied = word || route.dailyGroup || route.dailyFilter;
    return (applied ? '<p class="daily-result-count" role="status">검색 결과 ' + resultCount + '건</p>' : '')
      + ([...groups].map(([group, rows]) => '<section class="daily-group"><h2>' + escape(group) + '</h2><ul>'
      + rows.map(({ incident, answered }) => {
        const saved = draft(incident.id);
        const status = answered ? '복기' : saved.opened.length || saved.choice !== null ? '이어 풀기' : '';
        const hasPractice = typeof __ORBIT_PRACTICE__ !== 'undefined' && __ORBIT_PRACTICE__ && Object.hasOwn(practiceById, incident.id);
        return '<li><a id="daily-case-' + incident.id + '" href="' + shortcut('daily', incident.id) + '" data-nav="daily:' + incident.id + '"><span>'
          + escape(incident.title) + '</span>' + (status ? '<small>' + status + '</small>' : '') + '<span aria-hidden="true">→</span></a>'
          + (hasPractice ? '<a class="daily-row-practice" id="daily-practice-' + incident.id + '" aria-label="' + escape(incident.title) + ' 실전 열기" href="?case=' + incident.id + '" data-do="daily-practice">실전 열기</a>' : '') + '</li>';
      }).join('') + '</ul></section>') .join('') || '<p>조건에 맞는 사건이 없어요.</p>');
  }
  function collection(route) {
    const groups = [...new Set(dailyCases.map(incident => incident.group))];
    const option = (value, label, selected) => '<option value="' + escape(value) + '"' + (value === selected ? ' selected' : '') + '>' + escape(label) + '</option>';
    return '<div class="daily-sheet daily-library"><h1>사건 ' + dailyCases.length + '건</h1>'
      + '<div class="daily-filters"><label>제목·키워드<input type="search" id="daily-search" value="' + escape(route.dailyQuery) + '"></label>'
      + '<label>분야<select id="daily-group">' + option('', '전체 분야', route.dailyGroup) + groups.map(group => option(group, group, route.dailyGroup)).join('') + '</select></label>'
      + '<label>풀이 상태<select id="daily-filter">' + option('', '전체', route.dailyFilter) + option('unplayed', '미풀이', route.dailyFilter)
      + option('answered', '풀이 기록', route.dailyFilter) + '</select></label></div><div id="daily-list">'
      + caseRows(route) + '</div></div>';
  }
  function progress() {
    const attempts = allAttempts();
    return dailyCases.flatMap(incident => {
      const row = attempts.get(incident.id)?.at(-1);
      const saved = draft(incident.id);
      if (!row && !saved.opened.length && saved.choice === null) return [];
      return [{ type: '사건', title: incident.title, href: shortcut('daily', incident.id),
        done: Boolean(row && row.id !== saved.retry), at: Math.max(row?.at ?? 0, saved.updated ?? 0) }];
    });
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify('복사했어요.');
    } catch {
      const dialog = document.createElement('dialog');
      dialog.className = 'daily-copy';
      dialog.innerHTML = '<form method="dialog"><label for="daily-copy-text">복사할 내용</label><textarea id="daily-copy-text" rows="9" readonly></textarea><button class="btn">닫기</button></form>';
      dialog.querySelector('textarea').value = text;
      document.body.append(dialog);
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      dialog.showModal();
      dialog.querySelector('textarea').select();
    }
  }
  function click(event, route) {
    const control = event.target.closest('[data-daily]');
    if (!control || control.dataset.daily === 'web-search' || !incidentId(route)
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    const id = incidentId(route);
    const incident = dailyById[id];
    const work = draft(id);
    const option = Number(control.dataset.option);
    event.preventDefault();
    switch (control.dataset.daily) {
      case 'open': {
        const expanded = work.expanded.includes(option) ? work.expanded.filter(i => i !== option) : [...work.expanded, option];
        markWork(route);
        update(id, { opened: [...new Set([...work.opened, option])], expanded });
        repaint('#daily-observation-' + option);
        break;
      }
      case 'clue':
        markWork(route);
        update(id, { clue: work.clue === option ? null : option });
        repaint('[data-daily="clue"][data-option="' + option + '"]');
        break;
      case 'retry': {
        markWork(route);
        const last = allAttempts().get(id)?.at(-1);
        update(id, { retry: last.id, opened: [...new Set([...work.opened, ...last.data.opened])], clue: null, choice: null });
        repaint('#daily-evidence');
        document.querySelector('#daily-evidence')?.scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'simulate': {
        const plan = control.dataset.plan;
        if (plan !== 'hold' && plan !== 'defer') break;
        const input = document.querySelector('#daily-file-at');
        const fileAt = input.valueAsNumber;
        if (!Number.isInteger(fileAt) || !input.validity.valid) {
          document.querySelector('#daily-file-error').hidden = false;
          input.focus();
          break;
        }
        markWork(route);
        const prior = work.simulated?.filter(run => run?.fileAt === fileAt && run.plan !== plan) ?? [];
        update(id, { fileAt, simulated: [...prior, { plan, fileAt }] });
        repaint('[data-plan="' + plan + '"]');
        const result = simulatePayment(plan === 'hold', fileAt);
        notify('결제 대기 ' + milliseconds(result.wait) + ' · 결제 완료 ' + milliseconds(result.completedAt)
          + ' · 마지막 정산 완료 ' + milliseconds(result.finalSettlementAt), id);
        break;
      }
      case 'related':
      case 'search':
        connect(dailyConnection(incident), control.dataset.daily);
        break;
      case 'pair':
        connect({ name: 'daily', id: pairId(id) }, 'pair');
        break;
      case 'pair-resource':
        connect(pairNote(id).link, 'pair-resource');
        break;
      case 'copy': {
        const last = allAttempts().get(id)?.at(-1);
        const active = !last || work.retry === last.id;
        const choice = active ? work.choice : last.data.choice;
        const opened = active ? work.opened : [...new Set([...work.opened, ...last.data.opened])];
        const notes = opened.map(i => incident.observations[i].name + ' · ' + incident.observations[i].detail);
        void copy(['가상 사례 · ' + incident.title, incident.situation, '검토 가능한 조치\n' + incident.choices.map(o => '• ' + o.label).join('\n'),
          '내 선택 · ' + (incident.choices[choice]?.label ?? '아직 고르지 않음'),
          '열어 본 자료\n' + (notes.join('\n') || '아직 열지 않음'), '이 상황에서 내가 확인한 근거와 판단을 검토해 줘.'].join('\n\n'));
        break;
      }
      case 'copy-link': {
        const link = new URL(location.href);
        link.hash = '/daily/' + id;
        void copy(link.href);
        break;
      }
      case 'save':
        readFailed = false;
        for (const key of pending) write(key, memory.get(key));
        repaint('[data-daily="save"]');
        break;
    }
    return true;
  }
  function choose(event, route) {
    const id = incidentId(route);
    if (!id) return;
    if (event.target.id === 'daily-experiment-value') {
      markWork(route);
      const input = event.target;
      const value = input.valueAsNumber;
      const valid = Number.isInteger(value) && input.validity.valid;
      document.querySelector('#daily-experiment-error').hidden = valid;
      const result = document.querySelector('#daily-experiment-result');
      result.hidden = !valid;
      if (valid) {
        update(id, { probe: value });
        result.innerHTML = experiments[id].result(value);
      }
      return;
    }
    if (event.target.id === 'daily-file-at') {
      markWork(route);
      const input = event.target;
      const fileAt = input.valueAsNumber;
      document.querySelector('#daily-file-error').hidden = true;
      const work = draft(id);
      if (fileAt !== work.fileAt) {
        const table = document.querySelector('.daily-experiment tbody');
        for (const cell of table.querySelectorAll('td')) cell.textContent = '—';
        if (Number.isInteger(fileAt) && input.validity.valid) update(id, { fileAt, simulated: [] });
      }
      return;
    }
    if (event.target.name !== 'daily-choice') return;
    markWork(route);
    update(id, { choice: Number(event.target.value) });
    document.querySelector('#daily-submit').disabled = busy;
    if (pending.size && !document.querySelector('.daily-warning')) repaint('[name="daily-choice"]:checked');
  }
  async function submit(route) {
    const id = incidentId(route);
    if (!hasDaily(id) || busy) return;
    const work = draft(id);
    if (work.choice === null) return;
    busy = true;
    const submitButton = document.querySelector('#daily-submit');
    if (submitButton) submitButton.disabled = true;
    try {
      const save = () => {
        const before = allAttempts().get(id)?.at(-1);
        if (before && before.id !== work.retry) return;
        record('daily-attempt', { layout: dailyLayout, caseId: id, day: localDay(), opened: work.opened, clue: work.clue, choice: work.choice });
        view(id, { retry: null });
      };
      if (navigator.locks) await navigator.locks.request('orbit.paths.archive', save);
      else save();
      if (current() === route) {
        repaint('#daily-result');
        document.querySelector('#daily-result')?.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      notify('판단을 저장하지 못했어요. 지금 고른 조치와 근거는 화면에 남아 있어요. 다시 시도하세요.');
    } finally {
      busy = false;
      const button = document.querySelector('#daily-submit');
      if (button && button.isConnected) button.disabled = document.querySelector('[name="daily-choice"]:checked') === null;
    }
  }
  const title = route => dailyById[incidentId(route)]?.title;
  return { today, draft, position, view, incidentId, title, caseView, collection, caseRows, progress, click, choose, submit };
}
