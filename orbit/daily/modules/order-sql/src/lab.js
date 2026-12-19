import { audit, firstQuery, ordersFirstQuery, maxSql, pages, runMilliseconds } from './model.js';

const conditions = __ORBIT_SQL_CONDITIONS__.conditions;
const gemini = __ORBIT_SQL_GEMINI__;
const capture = __ORBIT_SQL_CAPTURE__;
const format = 'orbit-sql-draft/1';
const labels = ['다품목', '한 품목', '새 현장 · 마지막 주문 상품 13행', '새 현장 · 마지막 주문 상품 14행', '요구가 바뀌면 · 20번 주문 취소'];
const hints = [
  '같은 주문 번호가 몇 행에 나오는지 1쪽의 마지막 주문에서 세어 보세요.',
  'LIMIT이 적용되는 시점에 한 행이 무엇을 뜻하는지 확인해 보세요.',
  '상품을 붙이기 전에 주문 번호만 모은 결과에 페이지 범위를 적용해 보세요. 마지막에 주문과 상품의 순서를 모두 지정하세요.',
];
const runOwner = source => source === 'orders-first' ? '주문 먼저 조회' : source ? 'Gemini 제안 ' + source : '내 SQL';
const text = (tag, content, className) => {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
};

function table(caption, headings, rows) {
  const wrap = text('div', '', 'osl-table');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', caption);
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const title of headings) {
    const cell = text('th', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of row) line.append(text('td', value == null ? 'NULL' : value));
  }
  wrap.append(table);
  return wrap;
}

function validDraft(value) {
  return value?.format === format && typeof value.sql === 'string' && value.sql.length <= maxSql
    && labels[value.condition] !== undefined && Number.isInteger(value.condition)
    && pages.includes(value.page) && typeof value.opened === 'boolean'
    && !value.sql.includes('\0');
}

function ranges(values) {
  const groups = [];
  for (const value of values) {
    const group = groups.at(-1);
    if (group && group[1] === value - 1) group[1] = value;
    else groups.push([value, value]);
  }
  return groups.map(([start, end]) => start === end ? String(start) : start + '~' + end).join(', ');
}

function traceButton(caption, page, row) {
  const button = text('button', caption);
  button.type = 'button';
  button.dataset.tracePage = String(page);
  if (row) button.dataset.traceRow = String(row);
  return button;
}

function firstDifference(result, page) {
  const checked = result.audit.pages[page];
  const data = result.rows[page];
  const raw = conditions[result.condition].raw;
  const trace = text('div', '', 'osl-first-difference');
  const actions = text('div', '', 'osl-actions');
  if (checked.outside.length) {
    const index = checked.outside[0];
    const [order, item] = data.rows[index - 1];
    const expectedPage = Math.floor(raw.findIndex(row => row.orderId === order) / 20);
    trace.append(text('strong', order + '번은 ' + (expectedPage + 1) + '쪽 주문인데 ' + (page + 1) + '쪽에 들어왔어요.'));
    trace.append(text('p', (page + 1) + '쪽 결과 ' + index + '행에서 상품 ' + item + '번을 확인할 수 있어요.'));
    actions.append(traceButton((page + 1) + '쪽 ' + index + '행 보기', page, index),
      traceButton((expectedPage + 1) + '쪽 계약 보기', expectedPage));
  } else if (checked.clipped.length) {
    const { order, missingItems, indexes } = checked.clipped[0];
    const total = raw.find(row => row.orderId === order).itemRows;
    const retained = total - missingItems.length;
    trace.append(text('strong', order + '번 주문은 상품 ' + total + '행 중 ' + retained + '행만 나왔어요.'));
    trace.append(text('p', (page + 1) + '쪽 결과 ' + ranges(indexes) + '행에서 상품 '
      + ranges([...new Set(indexes.map(i => data.rows[i - 1][1]))]) + '번을 찾았어요. 빠진 상품은 ' + ranges(missingItems) + '번이에요.'));
    actions.append(traceButton((page + 1) + '쪽 ' + indexes[0] + '행 보기', page, indexes[0]));
    for (const neighbor of pages.filter(index => index !== page)) {
      const row = result.rows[neighbor].rows.findIndex(([orderId, item]) => orderId === order && missingItems.includes(item));
      if (row >= 0) actions.append(traceButton((neighbor + 1) + '쪽 ' + (row + 1) + '행에서 이어 보기', neighbor, row + 1));
    }
  } else if (checked.invalid.length || checked.duplicates.length || checked.sequence.length) {
    const index = Math.min(checked.invalid[0] ?? Infinity, checked.duplicates[0] ?? Infinity, checked.sequence[0] ?? Infinity);
    trace.append(text('strong', (page + 1) + '쪽 ' + index + '행 · ' + checked.marks[index - 1].join(' · ')));
    if (checked.sequence.includes(index)) trace.append(text('p', '바로 앞 행과 주문 번호, 상품 번호를 비교해 보세요.'));
    actions.append(traceButton(index + '행 보기', page, index));
  } else {
    return null;
  }
  trace.append(actions);
  return trace;
}

function display(result, page, previous) {
  const data = result.rows[page];
  const checked = result.audit.pages[page];
  const root = document.createDocumentFragment();
  root.append(text('h3', (page + 1) + '쪽 · ' + data.rows.length + '행, 주문 ' + checked.orders + '건'));
  root.append(text('p', '목록 계약 · 주문 자리 ' + checked.expectedOrders + '개 · 상품 ' + checked.expectedRows + '행'));
  if (!checked.shape) root.append(text('p', '결과 열 이름과 순서를 order_id, item_no로 맞춰 주세요.', 'osl-alert'));
  const trace = firstDifference(result, page);
  if (trace) root.append(trace);
  if (previous) root.append(text('p', '같은 SQL · ' + labels[previous.condition] + '에서 '
    + (previous.audit.good ? '세 쪽 통과' : '검산 차이 있음') + ' → 현재 자료에서 '
    + (result.audit.good ? '세 쪽 통과' : '검산 차이 있음') + '. ' + (page + 1) + '쪽에 필요한 상품 '
    + previous.audit.pages[page].expectedRows + ' → ' + checked.expectedRows + '행 · 실제 반환 '
    + previous.rows[page].rows.length + ' → ' + data.rows.length + '행', 'osl-comparison'));
  if (checked.missing.length) {
    const details = document.createElement('details');
    details.append(text('summary', '빠진 주문 ' + ranges(checked.missing) + '번', 'osl-alert'),
      text('p', '이 쪽에 상품이 한 행도 나오지 않은 주문이에요.'),
      text('p', checked.missing.join(', ')));
    root.append(details);
  }
  if (checked.clipped.length) {
    const details = document.createElement('details');
    details.append(text('summary', '상품이 잘린 주문 ' + checked.clipped.length + '건'));
    details.append(table('상품 잘림', ['주문 번호', '빠진 상품 번호', '현재 쪽 결과 행'],
      checked.clipped.map(row => [row.order, row.missingItems.join(', '), row.indexes.join(', ')])));
    root.append(details);
  }
  const overlaps = result.audit.overlaps.filter(([, locations]) => locations.some(location => location.page === page));
  if (overlaps.length) {
    const details = document.createElement('details');
    details.append(text('summary', '여러 쪽에 나온 주문 ' + overlaps.length + '건'));
    details.append(table('여러 쪽에 나온 주문', ['주문 번호', '쪽별 결과 행'], overlaps.map(([order, locations]) => [
      order, locations.map(location => (location.page + 1) + '쪽 ' + location.indexes.join(', ') + '행').join(' · '),
    ])));
    root.append(details);
  }
  root.append(table('조회 표본 · SQLite 반환 행', ['행', ...data.columns, '검산 표식'],
    data.rows.map((row, i) => [i + 1, ...row, checked.marks[i].join(' · ') || '—'])));
  const plan = document.createElement('details');
  plan.append(text('summary', 'SQLite 실행계획과 비용 모형'));
  plan.append(text('p', 'SQLite ' + result.version + '의 EXPLAIN QUERY PLAN이에요. '
    + 'SCAN은 순회, SEARCH는 조건에 맞는 탐색을 뜻해요. 실행계획은 실제로 읽은 행 수를 집계하지 않아요.'));
  plan.append(table('실제 실행계획', ['ID', '부모 ID', '설명'], data.plan.map(row => [row[0], row[1], row[3]])));
  plan.append(text('p', '이 기기의 조회 시간 ' + data.ms.toFixed(2) + 'ms · SQL 준비와 결과 수집 포함. '
    + '자료 준비, 실행계획 조회, 화면 표시는 별도로 진행해요.'));
  if (result.condition < 4) {
    const raw = conditions[result.condition].raw;
    const items = raw.reduce((sum, row) => sum + row.itemRows, 0);
    plan.append(text('p', '본편 비용 모형의 세 쪽 합계예요. 조인 뒤 자르기는 상품 행 ' + Math.min(60, items)
      + '개, 주문부터 자르기는 주문 키 48개와 상품 행 ' + items + '개를 더한 ' + (48 + items)
      + '개로 세어요. 이 수치는 입력한 SQL의 측정값과 별개예요.'));
  }
  root.append(plan);
  return root;
}

// Public interface. The host supplies zero-based condition/page and owns its own journal.
export function createOrderSqlLab({ storageKey = 'orbit.sql.draft.v1' } = {}) {
  let worker;
  let workerReady = false;
  let inFlight;
  let requestId = 0;
  let view;
  let finishClose;
  let draft;
  const views = new Map();
  let mine;
  let comparison;
  let lastMatching;
  let lastShown;
  let hint = 0;
  const $ = selector => view.querySelector(selector);
  const announce = message => { $('.osl-status').textContent = message; };
  const storage = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return validDraft(saved) ? saved : null;
    } catch {
      return null;
    }
  };
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      return true;
    } catch { return false; }
  }
  function killWorker() {
    worker?.terminate();
    worker = undefined;
    workerReady = false;
  }
  function busy(value) {
    for (const control of view.querySelectorAll('[data-run], [data-example], [data-ai], [data-orders-first], .osl-condition, [data-import]')) {
      control.disabled = value;
    }
    $('[data-stop]').disabled = !value;
    $('.osl-editor').readOnly = value;
    view.setAttribute('aria-busy', String(value));
  }
  function stop(message = '') {
    if (!inFlight) return;
    clearTimeout(inFlight.timer);
    inFlight = undefined;
    killWorker();
    busy(false);
    announce(message);
  }
  function receive(event) {
    if (!view?.open || event.currentTarget !== worker || !inFlight) return;
    const { id, results, version, error, ready, fatal } = event.data;
    if (ready) {
      workerReady = true;
      clearTimeout(inFlight.timer);
      inFlight.timer = deadline(runMilliseconds + 650);
      return;
    }
    if (fatal) {
      stop('SQLite를 열지 못했어요. 다시 실행할 수 있어요. ' + fatal);
      return;
    }
    if (id !== inFlight.id) return;
    const task = inFlight;
    clearTimeout(task.timer);
    inFlight = undefined;
    busy(false);
    if (error) {
      killWorker();
      announce('실행 오류 · ' + error);
      return;
    }
    const checked = audit(conditions[task.condition].raw, results);
    const record = { rows: results, audit: checked, condition: task.condition, sql: task.sql, version };
    draft.opened = true;
    persist();
    config();
    if (task.source) {
      comparison = { ...record, source: task.source, page: task.page };
    } else {
      if (mine?.sql === record.sql && mine.condition !== record.condition) lastMatching = mine;
      if (lastMatching?.sql !== record.sql || lastMatching.condition === record.condition) lastMatching = undefined;
      mine = record;
      comparison = undefined;
    }
    paint();
    announce((task.source ? runOwner(task.source) + ' · ' : '') + (checked.good ? '세 쪽이 계약을 충족해요.' : '검산에서 차이를 찾았어요.'));
    if (matchMedia('(max-width: 680px)').matches) $('.osl-results h2').scrollIntoView({ block: 'start' });
  }
  function startWorker() {
    const url = URL.createObjectURL(new Blob([__ORBIT_SQL_WORKER__], { type: 'text/javascript' }));
    try {
      worker = new Worker(url);
      worker.onmessage = receive;
      worker.onerror = event => {
        if (event.currentTarget === worker && view?.open) stop('SQLite 실행 환경을 열지 못했어요. 다시 실행할 수 있어요.');
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const deadline = ms => setTimeout(() => stop('실행 시간 한도에 도달했어요. 쿼리를 고쳐 다시 실행할 수 있어요.'), ms);
  function run(source) {
    if (inFlight) return;
    const sql = source === 'orders-first' ? ordersFirstQuery : source ? gemini[source === 'A' ? 'first' : 'second'] : draft.sql;
    if (!sql.trim()) {
      announce('편집기에 SQL을 입력하세요.');
      $('.osl-editor').focus();
      return;
    }
    const id = ++requestId;
    const { condition } = draft;
    const page = source === 'orders-first' ? 0 : draft.page;
    inFlight = { id, sql, condition, page, source, timer: deadline(workerReady ? runMilliseconds + 650 : 7000) };
    busy(true);
    announce('1~3쪽을 SQLite에서 실행 중이에요.');
    try {
      if (!worker) startWorker();
      worker.postMessage({ id, sql, condition });
    } catch {
      stop('SQLite 실행 환경을 열지 못했어요. 다시 실행할 수 있어요.');
    }
  }
  function config() {
    $('.osl-condition').value = String(draft.condition);
    for (const option of $('.osl-condition').options) option.disabled = Number(option.value) >= 2
      && !draft.opened && Number(option.value) !== draft.condition;
    $('.osl-hint').hidden = !draft.opened;
    $('.osl-ai').hidden = !draft.opened;
    const proposals = $('.osl-ai-list');
    if (draft.opened && !proposals.children.length) {
      for (const source of ['A', 'B']) {
        const button = text('button', '제안 ' + source + ' 따로 실행');
        button.type = 'button';
        button.dataset.ai = source;
        proposals.append(button);
      }
    }
    const raw = conditions[draft.condition].raw;
    $('.osl-ledger').textContent = '원장 행 분포 · 주문 48건 · 상품 ' + raw.reduce((sum, row) => sum + row.itemRows, 0) + '행';
    const sample = $('.osl-preview-table');
    sample.replaceChildren(table('현재 원장의 첫 다섯 주문', ['주문 번호', '상품 행 수'],
      raw.slice(0, 5).map(row => [row.orderId, row.itemRows])));
    $('.osl-terms').textContent = '1쪽 20자리 · 2쪽 20자리 · 3쪽 8자리. 각 주문의 상품을 모두 돌려주세요.';
    $('.osl-changed').hidden = draft.condition !== 4;
  }
  function paint() {
    const whose = $('.osl-whose');
    const output = $('.osl-output');
    const strip = $('.osl-pages');
    const own = mine?.condition === draft.condition && mine.sql === draft.sql ? mine : null;
    const current = comparison ?? own;
    const page = comparison?.page ?? draft.page;
    if (current) lastShown = { record: current, page };
    const previous = $('.osl-previous');
    previous.hidden = !lastShown || Boolean(current);
    if (!previous.hidden) {
      const saved = lastShown.record;
      const savedPage = lastShown.page;
      previous.querySelector('span').textContent = runOwner(saved.source) + ' · ' + labels[saved.condition]
        + ' · ' + (savedPage + 1) + '쪽 ' + saved.rows[savedPage].rows.length + '행, 주문 ' + saved.audit.pages[savedPage].orders + '건';
    }
    const origin = $('.osl-origin');
    origin.hidden = !current || Boolean(comparison);
    if (!origin.hidden) origin.textContent = runOwner(current.source) + ' · ' + labels[current.condition];
    $('.osl-results > h2').textContent = current ? '조회 결과' : '현재 원장';
    $('.osl-preview').hidden = Boolean(current);
    whose.hidden = !comparison;
    $('.osl-editor-label').textContent = comparison ? '내 SQL 초안' : 'SQL 편집기';
    const original = $('.osl-ai-original');
    if (comparison) {
      const geminiRun = comparison.source !== 'orders-first';
      whose.firstElementChild.textContent = runOwner(comparison.source) + ' · ' + labels[comparison.condition];
      whose.querySelector('[data-mine]').textContent = own ? '내 결과로 돌아가기' : '내 SQL로 돌아가기';
      whose.querySelector('[data-run-label]').textContent = geminiRun ? '실행한 제안 SQL' : '실행한 SQL';
      original.hidden = !geminiRun;
      whose.querySelector('pre').textContent = comparison.sql;
      original.querySelector('[data-original-input]').textContent = geminiRun ? capture.input : '';
      original.querySelector('[data-original-response]').textContent = geminiRun ? capture.response : '';
    } else {
      original.open = false;
      original.querySelectorAll('pre').forEach(node => { node.textContent = ''; });
      whose.querySelector('pre').textContent = '';
    }
    $('.osl-intro').hidden = Boolean(current);
    $('.osl-intro').textContent = draft.condition === 0 && draft.sql === firstQuery
      ? '첫 쿼리는 상품 20행을 가져와요. 주문은 몇 건인지 실행해 보세요.'
      : '한 쪽에 주문 자리는 최대 20개예요. SQL을 실행해 실제 상품 행과 주문 수를 비교해 보세요.';
    for (const button of strip.querySelectorAll('button')) {
      const index = Number(button.dataset.page);
      const checked = current?.audit.pages[index];
      button.setAttribute('aria-pressed', String(index === page));
      button.textContent = (index + 1) + '쪽' + (checked ? ' · 주문 ' + checked.orders + '건' : '');
      if (checked) button.append(text('span', checked.good ? '통과' : '차이', 'osl-page-state'));
    }
    output.replaceChildren();
    if (current) output.append(display(current, page, !comparison && lastMatching));
  }
  function useDraft(value) {
    draft = value;
    mine = undefined;
    comparison = undefined;
    lastMatching = undefined;
    $('.osl-editor').value = draft.sql;
    config();
    paint();
  }
  function chooseCondition(condition) {
    draft.condition = condition;
    comparison = undefined;
    config();
    paint();
    announce('자료를 바꿨어요. 같은 SQL을 실행해 비교해 보세요.');
  }
  function close({ restore = true } = {}) {
    if (!view) return;
    if (view.open) view.close();
    finishClose(restore);
  }
  function open({ condition, page, onClose, fromDaily = false, entry = '' } = {}) {
    if (view) return;
    const remembered = views.get(entry);
    const before = remembered?.draft ?? storage() ?? { format, sql: firstQuery, condition: 0, page: 0, opened: false };
    const scroll = window.scrollY;
    const focused = document.activeElement;
    view = document.createElement('dialog');
    view.className = 'orbit-sql';
    if (focused?.matches(':focus-visible')) view.dataset.keyboard = '';
    view.setAttribute('aria-label', '주문 20개가 들어갈 자리 · SQLite 실험');
    // Only static application markup is parsed as HTML.
    view.innerHTML = `<div class="osl-shell">
      <header class="osl-top"><span>Orbit · 주문 조회</span><button type="button" data-close>원래 화면으로</button></header>
      <div class="osl-main">
        <h2 class="osl-title" tabindex="-1">주문 20개가 들어갈 자리</h2>
        <p class="osl-intro"></p>
        <div class="osl-layout">
          <section class="osl-work">
            <label class="osl-label">현장 자료 <select class="osl-condition"></select></label>
            <p class="osl-ledger"></p>
            <details><summary>목록 계약과 열 이름</summary>
              <p class="osl-terms"></p>
              <p><code>orders(order_id)</code><br><code>order_items(order_id, item_no)</code></p>
              <p><code>order_id</code>와 <code>item_no</code>를 이 순서로 반환하세요. 두 열은 정수이며 주문 번호순으로 정렬한 뒤 같은 주문 안에서 상품 번호순으로 정렬하세요.</p>
              <p><code>:page_size</code>는 20, <code>:offset</code>은 0·20·40, <code>:page</code>는 1·2·3이에요. 한 개의 <code>SELECT</code>를 실행해요. <code>WITH</code>도 쓸 수 있어요.</p>
            </details>
            <p class="osl-changed" hidden>취소된 20번 주문도 1쪽에서 한 자리를 차지해요. 20번에는 상품 행이 없어요. 실제 상품만 반환하고 21번 상품은 2쪽에 표시하세요.</p>
            <label class="osl-label osl-code"><span class="osl-editor-label">SQL 편집기</span><textarea class="osl-editor" maxlength="${maxSql}" rows="8" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" dir="ltr"></textarea></label>
            <div class="osl-actions">
              <button type="button" data-run class="osl-primary">세 쪽 실행</button>
              <button type="button" data-stop disabled>중단</button>
              <button type="button" data-example>첫 쿼리 넣기</button>
              ${fromDaily ? '<button type="button" data-orders-first>주문 먼저 조회 실행</button>' : ''}
            </div>
            <p class="osl-help"><span>⌘ 또는 Ctrl + Enter로 실행</span> <span>한 쪽 최대 300행</span> <span>실행 최대 3초</span></p>
            <section class="osl-hint" hidden><button type="button" data-hint>힌트 한 단계 보기</button><ol></ol></section>
            <details class="osl-ai" hidden><summary>Gemini가 제안한 조회문 두 개</summary>
              <p>모든 주문에 상품이 한 행 이상 있는 원장으로 Gemini에 물었어요. 제안은 내 SQL과 따로 실행해요.</p>
              <div class="osl-ai-list osl-actions"></div>
            </details>
            <details class="osl-save"><summary>내 SQL 저장과 열기</summary>
              <p>초안은 이 브라우저에 저장돼요. SQL 전용 파일로도 저장할 수 있어요. 본편 기록 파일에는 SQL이 들어가지 않아요.</p>
              <div class="osl-actions">
                <button type="button" data-save>이 기기에 저장</button>
                <button type="button" data-export>내 SQL 파일 저장</button>
                <button type="button" data-import>내 SQL 파일 열기</button>
              </div>
              <input class="osl-file" type="file" accept=".json,application/json" hidden>
            </details>
          </section>
          <section class="osl-results" aria-label="조회 결과">
            <h2>현재 원장</h2>
            <details class="osl-preview"><summary>주문별 상품 수 · 처음 5건</summary><div class="osl-preview-table"></div></details>
            <div class="osl-whose" hidden><strong></strong><button type="button" data-mine>내 결과로 돌아가기</button>
              <details><summary data-run-label>실행한 SQL</summary><pre></pre></details>
              <details class="osl-ai-original"><summary>Gemini에 보낸 입력과 받은 답변 원문</summary><p>보낸 입력</p><pre data-original-input></pre><p>받은 답변</p><pre data-original-response></pre></details></div>
            <p class="osl-origin" hidden></p>
            <p class="osl-previous" hidden><strong>이전 검산</strong> <span></span></p>
            <div class="osl-pages" role="group" aria-label="결과 쪽"></div>
            <p class="osl-status" role="status" aria-live="polite"></p>
            <div class="osl-output"></div>
          </section>
        </div>
      </div>
    </div>`;
    for (const [index, label] of labels.entries()) $('.osl-condition').append(new Option(label, index));
    for (const pageIndex of pages) {
      const button = text('button', '');
      button.type = 'button';
      button.dataset.page = String(pageIndex);
      $('.osl-pages').append(button);
    }
    $('.osl-preview').open = window.innerWidth > 700;
    // A host can open a fresh stage directly. This does not reveal the stage result.
    draft = remembered ? before : { ...before, condition: labels[condition] === undefined ? before.condition : condition,
      page: pages.includes(page) ? page : before.page };
    $('.osl-editor').value = draft.sql;
    comparison = remembered?.comparison;
    mine = remembered?.mine;
    lastMatching = remembered?.lastMatching;
    lastShown = remembered?.lastShown;
    hint = 0;
    config();
    paint();
    announce($('.osl-previous').hidden
      ? lastShown ? '마지막 검산 결과예요.' : '아직 실행한 결과가 없어요.'
      : '현재 자료에서 SQL을 실행해 결과를 확인하세요.');
    persist();
    view.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      const key = button.dataset;
      if ('close' in key) close();
      if ('run' in key) run();
      if ('ai' in key) run(key.ai);
      if ('ordersFirst' in key) run('orders-first');
      if ('stop' in key) stop('실행을 중단했어요. SQL을 고치거나 다시 실행할 수 있어요.');
      if ('mine' in key) {
        comparison = undefined;
        paint();
        announce($('.osl-output h3') ? '내 SQL 결과예요.' : '내 SQL을 실행해 결과를 확인하세요.');
      }
      if ('page' in key) {
        if (comparison) comparison.page = Number(key.page);
        else draft.page = Number(key.page);
        paint();
      }
      if ('tracePage' in key) {
        if (comparison) comparison.page = Number(key.tracePage);
        else draft.page = Number(key.tracePage);
        paint();
        const row = key.traceRow && $('.osl-output > .osl-table tbody tr:nth-child(' + key.traceRow + ')');
        const destination = row || $('.osl-output h3');
        destination.tabIndex = -1;
        row?.classList.add('osl-traced');
        destination.scrollIntoView({ block: row ? 'center' : 'start' });
        destination.focus({ preventScroll: true });
      }
      if ('example' in key) {
        $('.osl-editor').value = firstQuery;
        draft.sql = firstQuery;
        comparison = undefined;
        paint();
        $('.osl-editor').focus();
      }
      if ('hint' in key && hint < hints.length) {
        $('.osl-hint ol').append(text('li', hints[hint++]));
        if (hint === hints.length) button.hidden = true;
      }
      if ('save' in key) {
        announce(persist() ? '이 브라우저에 내 SQL과 선택한 자료, 쪽을 저장했어요.'
          : '이 브라우저에서 저장을 허용하지 않아요. SQL 파일로 저장할 수 있어요.');
      }
      if ('export' in key) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Orbit-내-SQL.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      if ('import' in key) $('.osl-file').click();
      if (view && ('page' in key || 'tracePage' in key || 'example' in key)) persist();
    });
    view.addEventListener('keydown', event => {
      view.dataset.keyboard = '';
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        run();
      }
    });
    view.addEventListener('pointerdown', () => { delete view.dataset.keyboard; });
    $('.osl-editor').addEventListener('input', event => {
      draft.sql = event.target.value;
      comparison = undefined;
      paint();
      if (persist()) announce('편집한 SQL을 실행해 결과를 확인하세요.');
      else announce('브라우저에 저장할 수 없어요. 편집한 SQL은 이 탭에 있어요.');
    });
    $('.osl-condition').addEventListener('change', event => {
      chooseCondition(Number(event.target.value));
      persist();
    });
    $('.osl-file').addEventListener('change', async event => {
      const target = event.target;
      const file = target.files[0];
      const dialog = view;
      target.value = '';
      if (!file) return;
      try {
        if (file.size > 128000) throw new Error();
        const value = JSON.parse(await file.text());
        if (view !== dialog || !view.open || inFlight) return;
        if (!validDraft(value)) throw new Error();
        useDraft(value);
        persist();
        announce('SQL 파일을 열었어요. 쿼리를 실행해 결과를 다시 확인하세요.');
      } catch {
        if (view === dialog && view.open) announce('Orbit SQL 전용 파일을 열 수 없어요. 편집 내용은 그대로예요.');
      }
    });
    const dialog = view;
    finishClose = restore => {
      persist();
      views.set(entry, { draft, comparison, mine, lastMatching, lastShown });
      stop();
      killWorker();
      dialog.remove();
      view = undefined;
      finishClose = undefined;
      if (restore) {
        window.scrollTo(0, scroll);
        focused?.focus({ preventScroll: true });
        onClose?.();
      }
    };
    dialog.addEventListener('close', () => {
      if (view === dialog) finishClose(true);
    }, { once: true });
    document.body.append(view);
    view.showModal();
    $('.osl-title').focus({ preventScroll: true });
  }
  return { open, close };
}
