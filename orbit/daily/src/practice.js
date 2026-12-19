import { practiceCases, practiceById, practiceContext, originalConditions, probeInitial, calculateRun, validPlan, planLabel, fieldValues, clockText, numberText } from './practice-model.js';
import { practiceStore, snapshot, makeStage } from './practice-store.js';
import { practiceVisual, comparison, incidentSignal } from './practice-visual.js';
import { explainRun } from './practice-feedback.js';
import { recordedMac, replayRecordedMac } from './practice-recorded.js';
import { dailyById, pairId, pairNote } from './daily-model.js';
import { dailyConnection } from './daily-connections.js';
import { principles } from './principles.js';
import { questions } from './pathfinder.js';
import { confirmedRun, evidenceHint, gradeRun, nextPractice, postHelpRun, samePlan } from './practice-next.js';
import { hasId } from './journal.js';
import { createEncore } from './encore.js';
import { practicePrinciple, runObservation } from './practice-principles.js';
import { createExternalTool } from './practice-external.js';
import { recapTitle } from './local-calendar.js';
import { findReadingPoint, restoreReadingPoint } from './reading-position.js';

const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const controlled = (name, label, kind = '') => '<button type="button" data-px="' + name + '" class="' + kind + '">' + e(label) + '</button>';
const purl = (id, view = '', attempt) => id ? '?case=' + id + (attempt ? '&attempt=' + encodeURIComponent(attempt) : '') : view ? '?view=' + view : location.pathname;
const reviewUrl = (id, attempt, index) => purl(id, '', attempt) + '&review=' + index;
const direct = (id, label) => '<a href="' + purl(id) + '">' + e(label) + '</a>';
const currentStage = record => record.stages.at(-1);
function addAI(stage, view) {
  stage.ai.push(view);
  if (stage.ai.length > 40) stage.ai.splice(stage.ai.findIndex(entry => entry.kind !== 'saved-mac'), 1);
}
const asTime = at => new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'medium' }).format(at);
const finished = record => Boolean(record && confirmedRun(practiceById[record.caseId], currentStage(record)));
const detailKey = node => node.className || node.querySelector('summary')?.textContent;


function fieldView(field, value, prefix = 'plan') {
  const { key, label, options, min, max, step } = field;
  const id = prefix + '-' + key;
  if (options) return '<label class="px-field" for="' + id + '"><span>' + e(label) + '</span><select id="' + id + '" data-' + prefix + '="' + key + '">'
    + options.map(([option, name]) => '<option value="' + option + '"' + (value === option ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>';
  if (key === 'start') return '<label class="px-field" for="' + id + '"><span>' + e(label) + '</span><select id="' + id + '" data-' + prefix + '="' + key + '">'
    + fieldValues(field).map(option => '<option value="' + option + '"' + (value === option ? ' selected' : '') + '>' + clockText(option) + '</option>').join('') + '</select></label>';
  const input = '<input type="number" id="' + id + '" data-' + prefix + '="' + key + '" min="' + min + '" max="' + max
    + '" step="' + step + '" value="' + value + '" required>';
  if (key === 'count') return '<div class="px-field"><label for="' + id + '">' + e(label) + '</label><div class="px-stepper">'
    + '<button type="button" data-px="count-step" data-step="-1" aria-label="추가 서버 한 대 빼기">−</button>' + input
    + '<button type="button" data-px="count-step" data-step="1" aria-label="추가 서버 한 대 더하기">+</button></div></div>';
  return '<label class="px-field" for="' + id + '"><span>' + e(label) + '</span>' + input + '</label>';
}

export function parsePractice(search = location.search) {
  const params = new URLSearchParams(search);
  const id = params.get('case');
  const attempt = params.get('attempt');
  const from = params.get('from');
  const fromAttempt = params.get('fromAttempt');
  const review = params.get('review');
  const backCase = params.get('backCase');
  const backAttempt = params.get('backAttempt');
  const backReview = params.get('backReview');
  return { name: 'practice', id: Object.hasOwn(practiceById, id) ? id : '', view: params.get('view') ?? '',
    attempt: hasId(attempt) ? attempt : null, review: ['0','1'].includes(review) ? Number(review) : null, from: Object.hasOwn(practiceById, from) ? from : null,
    fromAttempt: hasId(fromAttempt) ? fromAttempt : null, sql: id === '02-06' && params.get('lab') === 'sql',
    returnWhy: params.get('why') === 'return', backCase: Object.hasOwn(practiceById, backCase) ? backCase : null,
    backAttempt: hasId(backAttempt) ? backAttempt : null, backReview: ['0', '1'].includes(backReview) ? Number(backReview) : null };
}

export function createPractice(main, header, notify, icon) {
  const store = practiceStore();
  const encore = createEncore(main, notify);
  const external = createExternalTool(main, () => {
    const stage = active();
    if (!stage) return;
    rememberBeforeHelp(stage);
    const view = { kind: 'pasted', before: snapshot(stage) };
    stage.firstAI ??= view;
    addAI(stage, view);
    save();
  });
  let incident;
  let record;
  let route;
  let panel = null;
  let reviewIndex = null;
  let pending = null;
  let orderSql;
  const exampleViews = new Set();
  let returnTo = '';
  const $ = query => main.querySelector(query);
  const goTo = href => { location.href = href; };
  const caseRows = id => store.list().filter(row => row.caseId === id);
  const complete = id => caseRows(id).some(finished);
  const active = () => record && reviewIndex === null ? currentStage(record) : null;
  const save = () => {
    if (record && store.save(record)) notify('두 탭에서 같은 회차를 수정했어요. 탭별로 기록을 남겼어요.');
    if (!record) return;
    returnTo = location.pathname + purl(record.caseId, '', record.id);
    if (route.attempt && route.attempt !== record.id && !location.hash) {
      route.attempt = record.id;
      const address = new URL(location.href);
      address.searchParams.set('attempt', record.id);
      history.replaceState({ ...history.state, attempt: record.id }, '', address);
    }
  };
  const isOpen = () => main.dataset.page === 'practice';
  const focus = selector => $(selector)?.focus({ preventScroll: true });
  const label = plan => planLabel(incident, plan);
  const context = stage => practiceContext(incident, stage.condition);
  const hasChangedPlan = stage => stage.runs.length && !samePlan(incident, stage.runs.at(-1).plan, stage.plan);
  function rememberBeforeHelp(stage) {
    stage.beforeHelp ??= { ...snapshot(stage), edited: Boolean(stage.draftEdited) };
  }
  function signal(stage) {
    const run = stage.runs.at(-1);
    const result = run && incident.id === '18-10'
      ? incident.simulate(incident.input[stage.condition], stage.plan) : null;
    const boot = incident.id === '18-10' && (run || stage.opened.some(id => id === 'boot' || id === 'check'))
      ? incident.input[stage.condition].boot : null;
    return incidentSignal(incident, { plan: stage.plan, result, boot, fresh: Boolean(record.prior), opened: stage.opened,
      input: incident.input[stage.condition] });
  }

  function open(next) {
    orderSql?.close({ restore: false });
    external.reset();
    route = next;
    record = null;
    incident = null;
    panel = null;
    reviewIndex = null;
    header.dataset.scene = route.view === 'encore' ? 'encore' : '';
    if (route.view === 'encore') {
      encore.open(route);
      return;
    }
    if (route.view === 'cases') {
      document.title = '실전 10건 · Orbit';
      main.innerHTML = collection();
      return;
    }
    const latest = store.latest();
    const id = route.id || (Object.hasOwn(practiceById, latest) ? latest : '18-10');
    incident = practiceById[id];
    record = store.active(id, route.attempt) ?? store.active(id) ?? store.start(incident);
    returnTo = location.pathname + purl(record.caseId, '', record.id);
    if (route.review != null && record.stages[route.review]?.runs.length) {
      reviewIndex = route.review;
      showReview(record.stages[reviewIndex]);
      if (route.returnWhy) restoreWhy();
      if (route.sql) openSql(record.stages[reviewIndex], Boolean(history.state?.sqlOpened));
      return;
    }
    if (route.attempt) store.activate(id, record.id);
    const stage = active();
    panel = stage.panel ?? null;
    document.title = context(stage).title + ' · Orbit 실전';
    draw();
    if (record.focusId && /^[a-z0-9-]+$/.test(record.focusId)) focus('#' + record.focusId);
    restoreReadingPoint(main, record.position, record.readingPoint);
    if (route.returnWhy) restoreWhy();
    if (route.sql) openSql(stage, Boolean(history.state?.sqlOpened));
  }
  function currentHref() {
    return reviewIndex === null ? purl(incident.id, '', record.id) : reviewUrl(incident.id, record.id, reviewIndex);
  }
  function sqlLink() {
    return '<a id="px-order-sql" data-px="order-sql" href="' + e(currentHref() + '&lab=sql')
      + '" aria-label="SQLite로 주문 목록 실험">SQLite 주문 실험</a>';
  }
  function openSql(stage, restoreDraft = false) {
    orderSql ??= globalThis.OrbitOrderSql.createOrderSqlLab();
    const url = new URL(location.href);
    if (!url.searchParams.has('attempt')) url.searchParams.set('attempt', record.id);
    url.searchParams.set('case', incident.id);
    url.searchParams.set('lab', 'sql');
    route.sql = true;
    route.attempt = record.id;
    route.sqlOpened = true;
    history.replaceState({ ...history.state, sql: true, sqlOpened: true, attempt: record.id }, '', url);
    orderSql.open({
      entry: record.id + ':' + record.stages.indexOf(stage),
      ...(restoreDraft ? {} : { condition: stage.condition, page: stage.probe }),
      onClose: () => {
        url.searchParams.delete('lab');
        route.sql = false;
        route.sqlOpened = false;
        history.replaceState({ ...history.state, sql: false, sqlOpened: false }, '', url);
        focus('#px-order-sql');
      },
    });
  }
  function backHref() {
    if (!route.backCase) return '';
    const base = route.backReview == null || !route.backAttempt
      ? purl(route.backCase, '', route.backAttempt) : reviewUrl(route.backCase, route.backAttempt, route.backReview);
    return base + '&why=return';
  }
  function bridgeHref(id) {
    const next = new URLSearchParams({ case: id, backCase: route.backCase ?? incident.id,
      backAttempt: route.backAttempt ?? record.id });
    const archived = route.backCase ? route.backReview : reviewIndex;
    if (archived != null) next.set('backReview', archived);
    return '?' + next;
  }
  function restoreWhy() {
    const node = $('#px-why');
    if (!node) return;
    node.open = true;
    ($('#px-pathfinder') && record.focusId === 'px-pathfinder' ? $('#px-pathfinder')
      : $('#px-another-practice') && record.focusId === 'px-another-practice' ? $('#px-another-practice')
      : $('#px-why-summary')).focus({ preventScroll: true });
    if (reviewIndex !== null || !record.position) node.scrollIntoView({ block: 'start' });
  }
  function whyView(stage, run) {
    const theory = practicePrinciple[incident.id];
    if (!theory) return '';
    const key = record.id + ':' + record.stages.indexOf(stage);
    const observed = exampleViews.has(key);
    const questionHref = location.pathname + currentHref() + '&why=return#/indexed/' + theory.pathfinder.id;
    const answer = '<div class="px-why-answer" id="px-why-answer" tabindex="-1"><p>' + e(theory.answer)
      + '</p><p>' + e(theory.practice) + '</p><a href="' + e(theory.url)
      + '" target="_blank" rel="noopener noreferrer">' + e(theory.source) + ' ↗</a>'
      + '<p class="px-reference-note">' + (location.protocol === 'file:' || !navigator.onLine
        ? '공식 문서는 인터넷에 연결하면 열 수 있어요.' : '공식 문서는 새 탭에서 열려요.') + '</p></div>';
    return '<details class="px-why" id="px-why"><summary id="px-why-summary">왜 그럴까?</summary>'
      + '<div class="px-why-body"><h3>' + e(theory.title) + '</h3><div class="px-why-reading"><h4>내가 실행한 결과</h4><p>'
      + e(runObservation(incident, stage, run)) + '</p></div><p>' + e(theory.explain) + '</p>'
      + '<div class="px-why-example"><h4>별도 예시</h4><p>' + e(theory.question) + '</p>'
      + (observed ? answer : '<button type="button" data-px="why-answer" aria-controls="px-why-example-target">예시 답 확인</button>'
        + '<div id="px-why-example-target"></div>') + '</div>'
      + '<ul class="px-why-links"><li><a id="px-pathfinder" href="' + e(questionHref) + '">'
      + e(theory.pathfinder.title) + '</a></li><li><a id="px-another-practice" href="' + e(bridgeHref(theory.next)) + '">'
      + e('다른 실전 · ' + practiceById[theory.next].title) + '</a><span>' + e(theory.nextPrompt) + '</span></li></ul></div></details>';
  }
  function sourceView(stage) {
    const sources = incident.sources(incident.input[stage.condition]);
    return '<section class="px-stage-box px-evidence" aria-labelledby="px-source-title"><div class="px-section-line"><h2 id="px-source-title">현장 자료</h2>'
      + controlled('hint', stage.showHint ? '힌트 접기' : '힌트 보기', 'px-text') + '</div>'
      + '<div class="px-sources">' + sources.map((source, i) => '<button type="button" id="px-source-' + i + '" data-px="source" data-i="' + i
        + '" aria-pressed="' + (panel === i) + '" aria-controls="px-source-data">' + e(source.label) + '</button>').join('') + '</div>'
      + '<div class="px-source-data" id="px-source-data">'
      + (panel === null ? '<p class="px-empty">자료를 열고 판단에 쓸 수치나 기록을 근거로 표시하세요.</p>'
        : '<dl>' + sources[panel].rows.map(row => '<div class="px-source-row"><dt>' + e(row.label) + '</dt><dd><span>'
          + e(row.value) + '</span><button type="button" id="px-mark-' + row.id + '" data-px="mark" data-row="' + row.id + '" aria-pressed="' + (stage.marked === row.id) + '">'
          + (stage.marked === row.id ? '표시 해제' : '근거 표시') + '</button></dd></div>').join('') + '</dl>') + '</div>'
      + (stage.showHint ? '<p id="px-hint" class="px-evidence-hint" tabindex="-1">' + e(evidenceHint(incident)) + '</p>' : '')
      + '<details class="px-note"' + (stage.note ? ' open' : '') + '><summary>가설·근거 메모</summary>'
      + '<label class="px-sr" for="px-note">가설과 근거</label><textarea id="px-note" maxlength="600" rows="2" placeholder="어떤 값을 보고 어떻게 판단했나요?">' + e(stage.note) + '</textarea></details></section>';
  }
  function controlView(stage) {
    return '<form id="px-run" class="px-stage-box px-decision" aria-labelledby="px-decision-title"><div class="px-section-line"><h2 id="px-decision-title">내 조치</h2>'
      + '<div class="px-ai-entry">' + controlled('ai', stage.showAI ? 'AI 제안 닫기' : 'AI 제안 보기', 'px-text')
      + '<button type="button" data-px="external-ai" class="px-text" aria-expanded="' + external.open()
      + '" aria-controls="px-external">다른 AI와 풀기</button></div></div><div class="px-fields">'
      + incident.fields.map(field => fieldView(field, stage.plan[field.key])).join('') + '</div><div class="px-run-line">'
      + '<button type="submit" class="px-primary">실행하고 비교</button><details class="px-predict"' + (stage.prediction ? ' open' : '') + '><summary>결과 예측</summary>'
      + '<label class="px-field"><span>' + e(incident.predict) + '</span><input id="px-prediction" maxlength="40" inputmode="decimal" value="'
      + e(stage.prediction) + '"></label></details></div><details class="px-rule"><summary>계산 조건</summary><p>'
      + e(incident.formula) + '</p></details><div id="px-quick">' + quickResult(stage) + '</div></form>';
  }
  function quickResult(stage) {
    const run = stage.runs.at(-1);
    if (!run) return '';
    if (hasChangedPlan(stage))
      return '<p class="px-quick-result" role="status">조치를 바꿨어요. 다시 실행하면 이 판단이 기록돼요.</p>';
    const message = explainRun(incident, stage, run);
    return '<section class="px-quick-result" aria-labelledby="px-quick-title"><h3 id="px-quick-title" tabindex="-1">이번 실행</h3>'
      + '<p role="status">' + e(message) + '</p>' + controlled('view-result', '수치와 첫 판단 보기', 'px-text')
      + (confirmedRun(incident, stage) ? controlled('view-recap', '오늘 기록과 다음 연습', 'px-text') : '') + '</section>';
  }
  function aiView(stage) {
    if (!stage.showAI) return '';
    const local = stage.ai.filter(view => view.kind === 'device').at(-1);
    const waiting = pending?.stage === stage;
    const canCheck = local?.status === 'ready' && validPlan(incident, local.proposal);
    const isFile = location.protocol === 'file:';
    return '<aside class="px-ai" id="px-ai" aria-labelledby="px-ai-title"><div><h2 id="px-ai-title" tabindex="-1">보기만 본 Gemini의 선택</h2>'
      + '<p>“' + e(incident.advice.replace(/\.$/, '')) + '”</p><small>원래 사건의 보기만 받은 Gemini Neon Medium의 저장된 선택이에요.'
      + (incident.mapping ? ' ' + e(incident.mapping) : '') + '</small></div>'
      + '<div class="px-ai-actions">' + controlled('apply-ai', '제안을 내 조치에 적용', 'px-outline')
      + (isFile ? '<small>파일로 열었어요. 새 기기 내 응답은 로컬 서버에서 받을 수 있어요.</small>'
        : '<button type="button" data-px="device"' + (waiting ? ' disabled' : '') + '>' + (waiting ? '기기 내 모델 응답 대기 중' : '기기 내 AI로 검토') + '</button>'
          + (waiting ? controlled('cancel-device', '기기 내 검토 중단', 'px-text') : '')
          + '<small>열어 본 자료, 내 조치와 조작 범위를 이 Mac의 모델에 전달해요.</small>') + '</div>'
      + (canCheck ? '<div class="px-ai-reply"><strong>기기 내 모델의 검토</strong><p>' + e(local.reply)
        + '</p><p>모델 조치 · ' + e(label(local.proposal)) + '</p>' + controlled('run-device', '내 조치와 나란히 계산', 'px-outline')
        + (local.checked ? '<section class="px-device-result" aria-label="기기 내 모델 검증"><p>비교 당시 내 조치 · ' + e(label(local.checked.plan)) + '</p>'
          + '<ul class="px-prior-results">' + incident.metrics.map((name, i) => '<li><span>' + e(name) + '</span><strong>내 조치 '
            + numberText(local.checked.mine[i]) + ' · 모델 조치 ' + numberText(local.checked.model[i]) + '</strong></li>').join('') + '</ul></section>' : '') + '</div>'
        : local?.status === 'invalid' || local?.status === 'ready' ? '<p class="px-ai-reply">모델이 허용 범위의 조치를 주지 않아 계산할 수 없어요. '
          + e(local.reply) + '</p>'
          : local?.status === 'error' ? '<p class="px-ai-reply">이번 기기 내 요청만 응답을 받지 못했어요. 요청할 때의 조치와 근거를 그대로 남겼어요.</p>'
            : local && !waiting && (local.status === 'cancelled' || !local.status) ? '<p class="px-ai-reply">기기 내 검토를 중단했어요. 요청할 때의 조치와 현재 입력은 각각 남아 있어요.</p>' : '')
      + (incident.id === '18-10' ? recordedMacView(stage) : '') + '</aside>';
  }
  function recordedMacView(stage) {
    const opened = stage.ai.find(view => view.kind === 'saved-mac');
    const title = '저장된 Mac 답변 검증';
    if (!opened) return '<div class="px-mac">' + controlled('mac-open', title, 'px-text') + '</div>';
    const replay = opened.replayedAt ? replayRecordedMac() : null;
    const term = ({ minutes, perSecond }) => minutes + '분 × 60초/분 × ' + perSecond + '건/초';
    return '<section class="px-mac" aria-labelledby="px-mac-title"><h3 id="px-mac-title" tabindex="-1">' + title + '</h3><small>'
      + e(recordedMac.source) + ' · ' + e(recordedMac.context.opened) + '</small><blockquote>' + e(recordedMac.reply) + '</blockquote>'
      + '<p>모델이 반환한 조치 · ' + e(label(recordedMac.plan)) + '</p>'
      + controlled('mac-run', '당시 기록으로 따로 실행', 'px-outline')
      + (replay ? '<div id="px-mac-result" tabindex="-1" role="status"><p>현장 기록은 700건/초였어요. 모델은 700건/분으로 읽었어요.</p>'
        + '<p>' + replay.ready + '에 1대가 준비돼요. 12:10에 ' + numberText(replay.queued) + '건이 남아요.</p><p>'
        + term(replay.before) + ' + ' + term(replay.after) + ' = ' + numberText(replay.queued) + '건</p></div>' : '') + '</section>';
  }
  function resultView(stage, savedRun) {
    const run = savedRun ?? stage.runs.at(-1);
    if (!run) return '';
    const dirty = !savedRun && hasChangedPlan(stage);
    const plan = dirty ? stage.plan : run.plan;
    const probe = savedRun ? run.probe : stage.probe;
    const result = calculateRun(incident, stage.condition, plan, probe);
    const grade = gradeRun(incident, stage, run);
    const status = dirty ? '미저장 실험' : incident.id === '01-01' && probe !== 0
      ? '자유 실험 · 사건 판정은 0ms 도착 기준' : grade.action
      ? (grade.evidence ? '목표와 근거 확인' : '목표에 맞는 결과 · 근거를 표시하고 다시 실행하세요')
      : '목표까지 남은 차이를 확인하세요';
    const tested = (stage.first ?? run).at;
    const first = stage.first ?? run;
    const aiBefore = stage.firstAI?.before;
    const pasted = stage.firstAI?.kind === 'pasted';
    const pasteTime = stage.ai.find(view => view.kind === 'pasted')?.before.at;
    const firstEvidence = incident.sources(incident.input[stage.condition]).flatMap(source => source.rows)
      .find(row => row.id === first.marked && first.opened.includes(row.id));
    const before = first.hadAI === false ? first : null;
    const after = postHelpRun(stage);
    return '<section class="px-result" aria-labelledby="px-result-title"><div class="px-section-line"><h2 id="px-result-title" tabindex="-1">실행 결과</h2>'
      + '<span class="px-result-state" role="status">' + e(status) + '</span></div><div class="px-result-grid"><div>'
      + comparison(incident, result, stage.showAI) + '<p class="px-result-plan">기존 설정 · ' + e(incident.baseline)
      + '</p><p class="px-result-plan">내 조치 · ' + e(label(plan)) + '</p>'
      + (incident.probe && !savedRun ? '<div class="px-probe">' + fieldView(context(stage).probe, stage.probe, 'probe') + '</div>' : '')
      + '</div><div class="px-graphic"' + (savedRun ? ' inert' : '') + '>' + practiceVisual(result.mine.visual) + '</div></div>'
      + '<details class="px-method"><summary>이번 판단 기록</summary>'
      + '<p>첫 실행 ' + e(asTime(tested)) + ' · ' + e(label(first.plan))
      + (firstEvidence ? ' · ' + e(firstEvidence.label + ' ' + firstEvidence.value) : ' · 표시한 근거 없음') + (first.prediction ? ' · 내 예측 ' + e(first.prediction) : '') + '</p>'
      + (aiBefore ? '<p>' + (pasted ? '붙여 넣은 조치의 결과를 보기 전 첫 실행' : '앱에서 AI 제안을 열기 전 첫 실행')
        + ' · ' + (before ? e(label(before.plan)) : '기록 없음')
        + '</p>' + (stage.beforeHelp?.edited ? '<p>' + (pasted ? '붙여 넣은 조치를 검산할 때의 입력' : '제안을 열 때 화면에 있던 입력')
          + ' · ' + e(label(stage.beforeHelp.plan)) + '</p>' : '')
        + '<p>' + (pasted ? '붙여 넣은 조치를 검산한 뒤 첫 실행' : 'AI 제안을 열고 나서 첫 실행')
        + ' · ' + (after ? e(label(after.plan)) : '기록 없음') + '</p>' : '')
      + (pasteTime ? '<p>붙여 넣은 조치를 처음 검산한 시각 · ' + e(asTime(pasteTime)) + '</p>' : '')
      + (stage.hintBefore ? '<p>힌트를 연 시각 · ' + e(asTime(stage.hintBefore.at)) + '</p>' : '')
      + (stage.ai.some(view => view.kind === 'saved-mac') ? '<p>저장된 Mac 답변 보기 '
        + e(asTime(stage.ai.find(view => view.kind === 'saved-mac').before.at)) + '</p>' : '')
      + '</details>' + whyView(stage, run) + '</section>';
  }
  function recap(stage, run, next) {
    const evidence = incident.sources(incident.input[stage.condition]).flatMap(source => source.rows)
      .find(row => row.id === run.marked && run.opened.includes(row.id));
    const keptPlan = plan => incident.id === '06-11' ? '최대 ' + plan.attempts + '회 시도' : label(plan);
    const first = stage.first;
    const initial = first && incident.sources(incident.input[stage.condition]).flatMap(source => source.rows)
      .find(row => row.id === first.marked && first.opened.includes(row.id));
    const firstLine = first && (first.at !== run.at || first.marked !== run.marked || !samePlan(incident, first.plan, run.plan))
      ? '<p><strong>첫 실행</strong> ' + e(keptPlan(first.plan) + ' · ' + (initial ? initial.label + ' ' + initial.value : '표시한 근거 없음')) + '</p>'
      : '';
    return '<section class="px-recap" aria-labelledby="px-recap-title"><h3 id="px-recap-title" tabindex="-1" data-recap-at="' + run.at + '">'
      + e(recapTitle(run.at)) + '</h3>'
      + '<p class="px-recap-context">' + e(context(stage).title) + '</p>'
      + firstLine + '<p><strong>' + (confirmedRun(incident, stage) ? '완료할 때 표시한 근거' : '실행에 표시한 근거') + '</strong> ' + e(evidence ? evidence.label + ' · ' + evidence.value : '표시한 근거 없음') + '</p>'
      + '<p><strong>실행한 조치</strong> ' + e(keptPlan(run.plan)) + '</p>'
      + '<p><strong>결과</strong> ' + e(explainRun(incident, { ...stage, probe: run.probe }, run)) + '</p>'
      + (next ? '<p class="px-next"><strong>다음에 확인할 한 가지</strong> ' + e(next.why) + '</p>' : '')
      + (stage.completion?.why && stage.completion.why !== next?.why
        ? '<details class="px-recap-note"><summary>완료할 때 나온 추천</summary><p>' + e(stage.completion.why) + '</p></details>' : '')
      + '</section>';
  }
  function workflow(stage) {
    if (!stage.runs.length) return '';
    const run = stage.runs.at(-1);
    const seen = store.seenConditions(incident.id);
    const peer = dailyById[pairId(incident.id)];
    const next = nextPractice({ incident, stage, record, seen, related: peer });
    const checked = confirmedRun(incident, stage);
    const reflection = '<label class="px-reflection" for="px-reflection">다음에 먼저 확인할 기록은 무엇인가요?</label>'
      + '<textarea id="px-reflection" maxlength="600" rows="2">' + e(record.reflection) + '</textarea>';
    const alternate = !record.prior && record.stages.length === 1;
    const counter = alternate ? (stage.condition + 1) % originalConditions : stage.condition;
    const canFresh = incident.input.some((_, i) => i >= originalConditions && !seen.has(i));
    const priorRun = record.stages[0].runs.at(-1);
    const retryLabel = seen.has(counter) ? '살펴본 다른 조건으로 재도전' : '새 조건 직접 풀기';
    const buttons = [
      (alternate ? controlled('retry', retryLabel, seen.has(counter) && next.action !== 'retry' ? 'px-outline' : 'px-primary') : ''),
      (canFresh && (checked || record.prior) ? controlled('fresh', '새 기록으로 풀기', next.action === 'fresh' ? 'px-primary' : 'px-outline') : ''),
      controlled('restart', '같은 조건 다시 풀기', 'px-outline'),
    ].join('');
    const prior = record.prior && (() => {
      const previous = calculateRun(incident, stage.condition, record.prior.plan, run.probe).mine;
      const mine = calculateRun(incident, stage.condition, run.plan, run.probe).mine;
      return '<details class="px-prior"><summary>두 조치의 결과 비교</summary><p>지난 조치 · ' + e(label(record.prior.plan))
        + '</p><ul class="px-prior-results">' + incident.metrics.map((name, i) => '<li><span>' + e(name)
          + '</span><strong>' + numberText(previous.metrics[i]) + ' → ' + numberText(mine.metrics[i]) + '</strong></li>').join('')
        + '</ul>' + '<a href="' + purl(incident.id, '', record.prior.source) + '">지난 회차의 첫 판단 보기</a></details>';
    })();
    return '<section class="px-follow" aria-labelledby="px-follow-title"><h2 id="px-follow-title">복기와 다음 연습</h2>'
      + (checked ? recap(stage, checked, next) : '<p class="px-next"><strong>다음에 확인할 한 가지</strong> ' + e(next.why) + '</p>')
      + (next.action === 'evidence' ? controlled('review-sources', '현장 자료로 이동', 'px-outline') : '')
      + (next.action === 'adjust' ? controlled('review-plan', incident.id === '06-11' ? '시도 횟수 바꾸기' : '조치 바꾸기', 'px-outline') : '')
      + (next.action === 'related' && peer ? '<p class="px-next"><a href="' + e(location.pathname + currentHref() + '&return=practice#/daily/' + peer.id) + '">' + e(peer.title) + '</a></p>' : '')
      + '<div class="px-follow-actions">' + buttons + '</div>'
      + (record.prior ? '' : '<details class="px-boundary-tools"' + (record.boundary ? ' open' : '')
        + '><summary>바뀐 조건의 결과 먼저 보기</summary><p>첫 현장의 조치를 바뀐 조건에 그대로 넣어 비교해요.</p>'
        + controlled('boundary', record.boundary ? '비교 결과 접기' : '지난 조치의 비교 결과 보기', 'px-outline')
        + (record.boundary ? '<p>첫 현장의 조치 · ' + e(label(priorRun.plan)) + '</p>'
          + comparison(incident, calculateRun(incident, counter, priorRun.plan), record.stages[0].showAI) : '') + '</details>')
      + (prior || '') + (checked || record.stages.length > 1 ? reflection : '')
      + historyNav(false)
      + '</section>';
  }
  function stageName(index) {
    if (record.prior?.mode === 'repeat') return '같은 조건';
    if (record.prior) return '새 현장';
    return index === 0 ? '첫 현장' : '바뀐 현장';
  }
  function historyNav(open) {
    const entries = record.stages.map((stage, index) => {
      const first = stage.first ?? stage.runs[0];
      return first ? '<li><a href="' + e(reviewUrl(record.caseId, record.id, index)) + '"' + (index === reviewIndex ? ' aria-current="page"' : '')
        + '>' + stageName(index) + ' 첫 판단</a><span>' + e(label(first.plan)) + '</span></li>' : '';
    }).filter(Boolean);
    return entries.length ? '<details class="px-condition-history"' + (open ? ' open' : '')
      + '><summary>조건별 첫 판단</summary><ul>' + entries.join('') + '</ul></details>' : '';
  }
  function showReview(stage) {
    const checked = confirmedRun(incident, stage);
    document.title = context(stage).title + ' 조사 기록 · Orbit';
    main.innerHTML = '<article class="px-work px-archive"><div class="px-archive-head"><h1 id="px-title">'
      + e(context(stage).title) + '</h1><p>' + stageName(reviewIndex) + '</p><a href="' + purl(record.caseId, '', record.id)
      + '">이 회차 이어서 풀기</a>' + (incident.id === '02-06' ? sqlLink() : '') + '</div>'
      + recap(stage, checked ?? stage.runs.at(-1), stage.completion?.why ? { why: stage.completion.why } : null)
      + historyNav(true) + resultView(stage, checked ?? stage.runs.at(-1)) + footer() + '</article>';
    focus('#px-recap-title');
    $('#px-recap-title')?.scrollIntoView({ block: 'start' });
  }
  function encoreHref() {
    return '?view=encore&amp;from=' + incident.id + '&amp;fromAttempt=' + record.id;
  }
  function footer() {
    const fromPractice = (page, text) => '<a href="' + e(location.pathname + currentHref() + '&return=practice#/' + page) + '">' + e(text) + '</a>';
    const base = dailyById[incident.id];
    const link = pairNote(incident.id)?.link ?? (base ? dailyConnection(base) : null);
    const principle = link?.name === 'principle' ? fromPractice('principle/' + link.id, principles[link.id].name)
      : link?.name === 'indexed' && questions[link.id] ? fromPractice('indexed/' + link.id, questions[link.id].title)
        : link?.name === 'questions' ? fromPractice('questions/' + encodeURIComponent(link.query), link.query + ' 원리 찾기')
          : fromPractice('library', '원리 찾기');
    const paired = dailyById[pairId(incident.id)];
    const linkToEncore = ['18-10', '05-01'].includes(incident.id)
      ? '<a href="' + encoreHref() + '">정오 공연 예매와 문자 발송</a>' : '';
    return '<footer class="px-footer">' + fromPractice('daily/' + incident.id, '기본 사건')
      + ((reviewIndex !== null || active()?.runs.length) && link?.id === practicePrinciple[incident.id]?.pathfinder.id ? '' : principle)
      + (paired ? fromPractice('daily/' + paired.id, '연결된 사건 · ' + paired.title) : '') + linkToEncore + '</footer>';
  }
  function draw() {
    const stage = active();
    if (!stage) return;
    const publicCase = context(stage);
    external.configure(incident, record, stage);
    const focused = document.activeElement;
    const focusKey = focused?.id ? '#' + CSS.escape(focused.id) : null;
    const details = stage.details ?? [];
    main.innerHTML = '<article class="px-work"><section class="px-intro"><div class="px-kicker"><span>' + e(incident.area)
      + '</span><span>' + (record.prior?.mode === 'repeat' ? '같은 조건 다시 풀기'
        : record.prior ? '새 현장 기록' : record.stages.length === 1 ? '첫 현장' : '바뀐 현장')
      + '</span>' + (['18-10', '05-01'].includes(incident.id) ? '<a href="' + encoreHref()
      + '" aria-label="연결 연습 · 정오 공연 예매와 문자 발송">예매·문자 연결 연습</a>'
      : incident.id === '02-06' ? sqlLink() : '')
      + '</div><h1 id="px-title" tabindex="-1">' + e(publicCase.title)
      + '</h1><p>' + e(publicCase.brief) + '</p><p class="px-goal">' + e(incident.goal) + '</p></section>'
      + (backHref() ? '<a class="px-return-check" href="' + e(backHref()) + '">← 원래 판단으로</a>' : '')
      + (store.warning() ? '<p class="px-warning" role="status">' + e(store.warning()) + '</p>' : '')
      + '<div class="px-work-grid"><div class="px-observe"><section class="px-signal" id="px-signal">' + signal(stage) + '</section>'
      + sourceView(stage) + '</div>' + controlView(stage) + '</div>'
      + aiView(stage) + external.markup() + '<div id="px-out">' + resultView(stage) + workflow(stage) + '</div>' + footer() + '</article>';
    if (stage.details) for (const detail of main.querySelectorAll('details')) detail.open = details.includes(detailKey(detail));
    for (const [key, value] of Object.entries(stage.numberDraft ?? {})) $('#plan-' + key).value = value;
    if (focusKey) focus(focusKey);
  }
  function collection() {
    const latest = store.latest();
    const next = practiceCases.find(row => !complete(row.id));
    return '<article class="px-collection"><h1>실전 10건</h1><p>조건과 조치를 바꿔 결과를 비교하는 조사예요.</p><div class="px-collection-actions">'
      + (Object.hasOwn(practiceById, latest) ? direct(latest, '최근 실전 이어가기') : direct('18-10', '첫 실전 열기'))
      + (next && next.id !== latest ? direct(next.id, '다음 미풀이') : '') + '</div><ol>'
      + practiceCases.map(row => {
        const session = store.active(row.id);
        const status = complete(row.id) ? '조사 기록 있음' : session?.stages.some(s => s.runs.length || s.opened.length) ? '이어서 풀기' : '열기';
        return '<li><a href="' + purl(row.id) + '"><span><small>' + e(row.area) + '</small><strong>' + e(row.title)
          + '</strong></span><span>' + status + ' <span aria-hidden="true">→</span></span></a></li>';
      }).join('') + '</ol><section class="px-other-labs"><h2>다른 실험</h2><ul>'
      + '<li><a href="#/cases">설계 실험 5건</a><small>같은 요청을 여러 설계로 비교</small></li>'
      + '<li><a href="#/first">사건 대응 첫 10분</a><small>공연 알림과 자정 결제 작업대</small></li>'
      + '<li><a href="?view=encore">정오 공연 예매와 문자 발송</a><small>예매와 발송 대기열을 한 시간축에서 조정</small></li>'
      + '</ul></section></article>';
  }
  function progress() {
    const sessions = store.list().filter(row => row.prior || row.stages.some(stage => stage.runs.length || stage.opened.length
      || stage.draftEdited || stage.note || stage.prediction || Object.keys(stage.numberDraft ?? {}).length));
    return [...sessions.map(row => ({
      at: row.updated, type: '실전', title: practiceContext(practiceById[row.caseId], currentStage(row).condition).title,
      done: finished(row), href: finished(row) ? reviewUrl(row.caseId, row.id, row.stages.length - 1) : purl(row.caseId, '', row.id),
    })), ...encore.list().filter(item => item.runs.length || item.opened?.length || item.first || item.note || item.prediction || item.editedAt).map(item => ({
      at: item.editedAt ?? item.first?.at ?? item.started, type: '연결 연습', title: '정오 공연 예매와 문자 발송',
      done: Boolean(item.runs.length), href: '?view=encore&attempt=' + item.id,
    }))];
  }
  function cancel() {
    if (!pending) return;
    const task = pending;
    pending = null;
    task.abort.abort();
    task.entry.status = 'cancelled';
    save();
  }
  async function deviceReview(stage) {
    if (pending || !stage) return;
    const entry = { kind: 'device', before: snapshot(stage) };
    addAI(stage, entry);
    const request = { caseId: incident.id, plan: { ...stage.plan },
      opened: incident.sources(incident.input[stage.condition]).flatMap(source => source.rows)
        .filter(row => stage.opened.includes(row.id)).map(({ id, value }) => ({ id, value })) };
    if (context(stage).brief !== incident.brief) request.brief = context(stage).brief;
    const task = { record, stage, entry, abort: new AbortController() };
    pending = task;
    save();
    draw();
    try {
      if (location.protocol !== 'http:') throw new Error('offline');
      const signal = task.abort.signal;
      const state = await fetch('/api/review/status', { signal }).then(async res => res.ok ? res.json() : null);
      if (!state?.available) throw new Error('unavailable');
      const res = await fetch('/api/practice/review', { method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-orbit-session': state.token }, body: JSON.stringify(request) });
      if (!res.ok) throw new Error('unavailable');
      const data = await res.json();
      if (pending !== task) return;
      entry.reply = String(data.reply ?? '').slice(0, 2500);
      if (data.status === 'ready' && validPlan(incident, data.proposal)) {
        entry.proposal = data.proposal;
        entry.status = 'ready';
      } else entry.status = 'invalid';
    } catch {
      if (pending !== task) return;
      entry.status = 'error';
    }
    if (pending !== task) return;
    pending = null;
    save();
    if (isOpen() && active() === stage) draw();
  }
  function click(event) {
    if (!isOpen()) return;
    const axis = event.target.closest('[data-clock-axis]');
    if (axis && incident?.id === '18-10') {
      const rect = axis.getBoundingClientRect();
      const minute = Math.min(5, Math.max(-10, Math.round((event.clientX - rect.left) / rect.width * 20 - 10)));
      setControl('#plan-start', minute);
      focus('#px-clock-start');
      return;
    }
    const button = event.target.closest('[data-px]');
    if (!button) return;
    const stage = active();
    if (stage) stage.details = Array.from(main.querySelectorAll('details[open]'), detailKey).filter(Boolean);
    const action = button.dataset.px;
    if (action === 'order-sql' && incident?.id === '02-06') {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (stage) save();
      openSql(stage ?? record.stages[reviewIndex]);
    } else if (action === 'why-answer') {
      const shown = stage ?? record.stages[reviewIndex];
      exampleViews.add(record.id + ':' + record.stages.indexOf(shown));
      const container = $('#px-why');
      const savedRun = reviewIndex === null ? shown.runs.at(-1) : confirmedRun(incident, shown) ?? shown.runs.at(-1);
      const preview = document.createElement('template');
      preview.innerHTML = whyView(shown, savedRun);
      $('#px-why-example-target').replaceWith(preview.content.querySelector('#px-why-answer'));
      button.remove();
      container.open = true;
      focus('#px-why-answer');
    } else if (action === 'count-step') {
      const step = Number(button.dataset.step);
      const value = Math.min(9, Math.max(0, stage.plan.count + step));
      setControl('#plan-count', value);
    } else if (action === 'trace-target') {
      setControl('#plan-target', button.dataset.target);
      focus('[data-target="' + CSS.escape(button.dataset.target) + '"]');
    } else if (action === 'page') {
      setControl('#probe-probe', button.dataset.pageIndex);
      focus('[data-page-index="' + CSS.escape(button.dataset.pageIndex) + '"]');
    } else if (action === 'source') {
      if (pending) cancel();
      panel = panel === Number(button.dataset.i) ? null : Number(button.dataset.i);
      stage.panel = panel;
      if (panel !== null) {
        const rows = incident.sources(incident.input[stage.condition])[panel].rows;
        stage.opened = [...new Set([...stage.opened, ...rows.map(row => row.id)])];
      }
      save();
      draw();
      focus('[data-px="source"][data-i="' + button.dataset.i + '"]');
    } else if (action === 'hint') {
      stage.showHint = !stage.showHint;
      if (stage.showHint) stage.hintBefore ??= snapshot(stage);
      save();
      draw();
      focus(stage.showHint ? '#px-hint' : '[data-px="hint"]');
    } else if (action === 'mark') {
      stage.marked = stage.marked === button.dataset.row ? null : button.dataset.row;
      save();
      draw();
      focus('[data-row="' + CSS.escape(button.dataset.row) + '"]');
    } else if (action === 'external-ai') {
      const opened = external.toggle();
      draw();
      if (opened) {
        focus('#px-ext-title');
        $('#px-ext-title').scrollIntoView({ block: 'nearest' });
      } else focus('[data-px="external-ai"]');
    } else if (action === 'ai') {
      stage.showAI = !stage.showAI;
      if (stage.showAI) {
        rememberBeforeHelp(stage);
        const view = { kind: 'saved', before: snapshot(stage) };
        stage.firstAI ??= view;
        addAI(stage, view);
      } else cancel();
      save();
      draw();
      if (stage.showAI) {
        focus('#px-ai-title');
        $('#px-ai-title').scrollIntoView({ block: 'nearest' });
      } else focus('[data-px="ai"]');
    } else if (action === 'mac-open') {
      addAI(stage, { kind: 'saved-mac', before: snapshot(stage) });
      save();
      draw();
      focus('#px-mac-title');
      $('#px-mac-title').scrollIntoView({ block: 'nearest' });
    } else if (action === 'mac-run') {
      const opened = stage.ai.find(view => view.kind === 'saved-mac');
      if (!opened) return;
      opened.replayedAt = Date.now();
      save();
      draw();
      focus('#px-mac-result');
      $('#px-mac-result').scrollIntoView({ block: 'nearest' });
    } else if (action === 'apply-ai') {
      if (pending) cancel();
      stage.plan = { ...incident.ai };
      stage.numberDraft = {};
      save();
      draw();
      focus('#px-run button[type="submit"]');
    } else if (action === 'device') {
      void deviceReview(stage);
    } else if (action === 'cancel-device') {
      cancel();
      draw();
      focus('[data-px="device"]');
    } else if (action === 'run-device') {
      const view = stage.ai.filter(view => view.kind === 'device').at(-1);
      if (!view?.proposal) return;
      const input = incident.input[stage.condition];
      view.checked = { at: Date.now(), plan: { ...stage.plan }, probe: stage.probe,
        mine: incident.simulate(input, stage.plan, stage.probe).metrics,
        model: incident.simulate(input, view.proposal, stage.probe).metrics };
      save();
      draw();
      focus('[data-px="run-device"]');
    } else if (['retry', 'fresh', 'restart'].includes(action)) {
      cancel();
      if (action === 'retry') {
        const condition = (stage.condition + 1) % originalConditions;
        const next = makeStage(incident, condition);
        next.exposed = store.seenConditions(incident.id).has(condition);
        record.stages.push(next);
        record.boundary = false;
        record.position = 0;
      } else record = store.startFresh(incident, record, action === 'restart' ? 'repeat' : 'new');
      panel = null;
      save();
      document.title = context(active()).title + ' · Orbit 실전';
      draw();
      window.scrollTo(0, 0);
      focus('#px-title');
    } else if (action === 'view-result' || action === 'view-recap') {
      const target = action === 'view-result' ? '#px-result-title' : '#px-recap-title';
      focus(target);
      $(target)?.scrollIntoView({ block: action === 'view-recap' ? 'start' : 'nearest' });
    } else if (action === 'review-sources' || action === 'review-plan') {
      const target = $(action === 'review-sources' ? '[data-px="source"]' : '[data-plan]');
      target?.focus();
    } else if (action === 'boundary') {
      record.boundary = !record.boundary;
      if (record.boundary) {
        record.previewCondition = record.stages.length > 1 ? stage.condition : (stage.condition + 1) % originalConditions;
        if (record.stages.length > 1) stage.exposed = true;
      }
      save();
      draw();
      focus('[data-px="boundary"]');
    }
  }
  function setControl(selector, value) {
    const control = $(selector);
    if (control) {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  function change(event) {
    if (!isOpen()) return;
    const target = event.target;
    const stage = active();
    if (!stage) return;
    if (target.hasAttribute('data-clock')) {
      setControl('#plan-start', target.value);
      focus('#px-clock-start');
      return;
    }
    if (target.dataset.plan) {
      const field = incident.fields.find(field => field.key === target.dataset.plan);
      const value = fieldValues(field).find(value => typeof value === 'number' && target.type === 'number'
        ? target.value !== '' && value === target.valueAsNumber : String(value) === target.value);
      if (value === undefined) return;
      if (pending && stage.plan[field.key] !== value) {
        cancel();
        if ($('#px-ai')) $('#px-ai').outerHTML = aiView(stage);
      }
      if (stage.plan[field.key] !== value) stage.draftEdited = true;
      stage.plan[field.key] = value;
      if (stage.numberDraft) delete stage.numberDraft[field.key];
    } else if (target.dataset.probe) {
      const value = fieldValues(incident.probe).find(value => String(value) === target.value);
      if (value === undefined) return;
      stage.probe = value;
    } else return;
    save();
    $('#px-signal').innerHTML = signal(stage);
    $('#px-quick').innerHTML = quickResult(stage);
    // Keep numeric controls and the keyboard caret in place during edits.
    if (stage.runs.length) {
      if (target.dataset.probe) {
        const result = calculateRun(incident, stage.condition, stage.plan, stage.probe);
        $('.px-graphic').innerHTML = practiceVisual(result.mine.visual);
        $('.px-comparison').closest('.px-table').outerHTML = comparison(incident, result, stage.showAI);
        if (incident.id === '01-01') {
          $('.px-result-state').textContent = stage.probe === 0
            ? '사건 조건 · 결제 0ms 도착' : '자유 실험 · 사건 판정은 0ms 도착 기준';
        }
      } else $('#px-out').innerHTML = resultView(stage) + workflow(stage);
    }
  }
  main.addEventListener('focusin', event => {
    if (isOpen() && record && event.target.id) record.focusId = event.target.id;
  });
  main.addEventListener('click', click);
  main.addEventListener('change', change);
  main.addEventListener('input', event => {
    if (!isOpen() || !active()) return;
    if (event.target.matches('input[type="number"][data-plan]')) {
      const { plan: key } = event.target.dataset;
      active().numberDraft ??= {};
      active().numberDraft[key] = event.target.value.slice(0, 40);
      if (!event.target.validity.valid) { save(); return; }
      change(event);
      return;
    }
    if (event.target.id === 'px-note') active().note = event.target.value;
    else if (event.target.id === 'px-prediction') active().prediction = event.target.value;
    else if (event.target.id === 'px-reflection') record.reflection = event.target.value;
    else return;
    save();
  });
  main.addEventListener('submit', event => {
    if (!isOpen() || event.target.id !== 'px-run') return;
    event.preventDefault();
    const stage = active();
    const form = event.target;
    const plan = Object.fromEntries(incident.fields.map(field => {
      const target = form.querySelector('[data-plan="' + field.key + '"]');
      return [field.key, fieldValues(field).find(value => target.type === 'number'
        ? target.value !== '' && value === target.valueAsNumber : String(value) === target.value)];
    }));
    if (Object.values(plan).some(value => value === undefined)) {
      notify('시각, 범위 및 입력 단위를 확인하세요.');
      return;
    }
    stage.details = Array.from(main.querySelectorAll('details[open]'), detailKey).filter(Boolean);
    stage.plan = plan;
    stage.numberDraft = {};
    const probe = incident.id === '01-01' ? probeInitial(incident) : stage.probe;
    const result = calculateRun(incident, stage.condition, stage.plan, probe);
    const run = { ...snapshot(stage), probe, hadHint: Boolean(stage.hintBefore), hadAI: stage.firstAI !== null || stage.ai.some(view => view.kind === 'saved-mac' || view.status === 'ready' || view.status === 'invalid' && view.reply),
      metrics: Object.fromEntries(Object.entries(result).map(([side, value]) => [side, value.metrics])) };
    stage.first ??= run;
    if (run.hadAI) stage.afterHelp ??= run;
    stage.runs = [...stage.runs.slice(-99), run];
    const grade = gradeRun(incident, stage, run);
    if (!stage.completion && grade.action && grade.evidence) {
      const next = nextPractice({ incident, stage, record, seen: store.seenConditions(incident.id), related: dailyById[pairId(incident.id)] });
      stage.completion = { run, why: next.why };
    }
    save();
    draw();
    focus('#px-quick-title');
    $('#px-quick').scrollIntoView({ block: 'nearest' });
  });
  function leave() {
    orderSql?.close({ restore: false });
    external.reset();
    if (route?.view === 'encore') encore.leave();
    cancel();
    if (isOpen() && record && reviewIndex === null) {
      record.position = window.scrollY;
      record.readingPoint = findReadingPoint(main);
      if (main.contains(document.activeElement) && document.activeElement.id) record.focusId = document.activeElement.id;
      active().details = Array.from(main.querySelectorAll('details[open]'), detailKey).filter(Boolean);
      save();
    }
  }
  function pinCurrentUrl() {
    if (!record || location.hash || route.view) return;
    const url = new URL(location.href);
    url.searchParams.set('case', record.caseId);
    url.searchParams.set('attempt', record.id);
    route.id = record.caseId;
    route.attempt = record.id;
    history.replaceState({ ...history.state, id: route.id, attempt: route.attempt }, '', url);
  }
  return { open, leave, progress, pinCurrentUrl, exportText: store.exportText, importText: store.importText, returnHref: () => returnTo, list: () => store.list(), latest: () => store.latest() };
}
