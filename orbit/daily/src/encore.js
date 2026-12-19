import { findReadingPoint, restoreReadingPoint } from './reading-position.js';
import gemini from './encore-gemini.json';
import { encoreStore, recordSnapshot } from './encore-store.js';
import {
  arrivalsAt, deadline, encoreTarget, followRequest, oldMessages, planLabel, planOK, requests, scenarioById,
  secondsLabel, simulateEncore,
} from './encore-model.js';

const format = new Intl.NumberFormat('ko-KR');
const number = value => format.format(value);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const control = (name, label, attrs = '') => '<button type="button" data-enc="' + name + '" ' + attrs + '>' + escape(label) + '</button>';
const proposal = JSON.parse(gemini.response.replace(/^```json\n|\n```\s*$/g, ''));
const [hour, minute] = proposal.start.split(':').map(Number);
const geminiPlan = { start: hour * 60 + minute - 720, servers: proposal.servers, senders: proposal.senders, upgrade: proposal.upgrade };
const laterPlan = { ...geminiPlan, senders: 10, upgrade: true };
if (!planOK(geminiPlan)) throw new Error('Invalid recorded Encore plan');

const scenarioLabel = spec => (spec.first > spec.last ? '초반 집중' : '후반 집중') + ' · 준비 ' + spec.boot / 60 + '분';
const sources = { flow: '초별 유입', boot: '서버 준비 로그', sender: '발송 계약' };
const firstTime = -300;
const sequence = ['early-2', 'late-2', 'late-5', 'early-5'];
const stageTitle = { first: '첫 조건', next: '새 조건', repeat: '같은 조건', review: '살펴본 조건' };
const hasOwn = (object, key) => Object.hasOwn(object, key);
const metricsLabel = (booked, sms) => '예매 대기 ' + number(booked) + '건 · 문자 대기 ' + number(sms) + '건';

export function createEncore(main, notify) {
  const store = encoreStore();
  let record;
  let spec;
  let result;
  let comparison;
  let prior;
  let replay;
  let observer;
  let openDetails = new Set();
  const $ = selector => main.querySelector(selector);
  const showing = () => Boolean($('.encore'));
  const getLastRun = () => record.runs.at(-1);
  const originKey = 'orbit.encore.v1.return';

  function keepOrigin(route) {
    if (route.from) {
      const params = new URLSearchParams({ case: route.from });
      if (route.fromAttempt) params.set('attempt', route.fromAttempt);
      const target = '?' + params.toString();
      try { sessionStorage.setItem(originKey, target); } catch { /* The current return link still works. */ }
      return target;
    }
    try {
      const target = sessionStorage.getItem(originKey);
      if (/^\?case=\d\d-\d\d(?:&attempt=[a-f\d-]{36})?$/.test(target ?? '')) return target;
    } catch { /* Open the entry point when the session store is blocked. */ }
    return location.pathname;
  }

  function save() {
    const status = store.save(record);
    if (status === 'unsaved') notify('이 탭에 기록을 유지하고 있어요. 브라우저에는 저장되지 않았어요.');
    if (status === 'limit') notify('예매와 문자 기록이 150회에 도달했어요.');
    if (status === 'forked') notify('두 탭에서 같은 회차를 수정해 각각의 기록을 남겼어요.');
    const url = new URL(location.href);
    if (url.searchParams.has('attempt') && url.searchParams.get('attempt') !== record.id) {
      url.searchParams.set('attempt', record.id);
      history.replaceState({ ...history.state, attempt: record.id }, '', url);
    }
  }

  let origin = '';
  function open(route) {
    origin = keepOrigin(route);
    record = store.open(route.attempt ?? undefined) ?? store.open() ?? store.start();
    configure();
    draw();
    if (record.focus && /^[a-z0-9-]+$/.test(record.focus)) focus('#' + record.focus);
    restoreReadingPoint(main, record.position, record.readingPoint);
  }

  function configure() {
    spec = scenarioById[record.scenario];
    openDetails = new Set(record.details ?? []);
    recompute();
    document.title = '정오 공연 예매와 문자 발송 · Orbit';
  }

  function recompute() {
    const run = getLastRun();
    result = run ? simulateEncore(spec, run.plan) : null;
    comparison = result && record.aiReplay
      ? simulateEncore(spec, record.aiReplay === 'conditional' ? laterPlan : geminiPlan) : null;
    const previousRecord = record.prior ? store.open(record.prior) : null;
    const previousRun = record.runs.at(-2);
    const previousSpec = previousRecord ? scenarioById[previousRecord.scenario] : spec;
    const acrossConditions = previousSpec.id !== spec.id;
    const older = acrossConditions ? previousRecord?.runs.at(-1) : previousRun ?? previousRecord?.runs.at(-1);
    prior = result && older ? { ...simulateEncore(previousSpec, older.plan), plan: older.plan, spec: previousSpec } : null;
    replay = prior && acrossConditions ? simulateEncore(spec, older.plan) : null;
  }

  function focus(selector) { $(selector)?.focus({ preventScroll: true }); }

  function revealSources() {
    const rate = value => '<span class="en-rate">' + number(value) + '건/초</span>';
    const flow = '12:00부터 5분간 ' + rate(spec.first) + ', 12:05부터 5분간 ' + rate(spec.last) + '예요.';
    const info = {
      boot: '예매 서버는 한 대당 100건/초를 처리해요. 이 현장에서는 켠 뒤 ' + spec.boot / 60 + '분이 지나야 추가 서버가 처리해요.',
      sender: '작업자 한 명은 100건/초를 보내요. 업체는 기본 900건/초, 상향 1,200건/초까지 받아요.',
    };
    return '<div class="en-source-tabs" aria-label="현장 자료">'
      + Object.entries(sources).map(([key, name]) => control('source', name, 'data-id="' + key + '" aria-pressed="'
        + (record.source === key) + '" aria-controls="en-source"')).join('') + '</div><div class="en-source-sheet" id="en-source">'
      + (record.source ? '<p>' + (record.source === 'flow' ? flow : escape(info[record.source])) + '</p>' + control('mark',
        record.marked.includes(record.source) ? '근거 표시 해제' : '근거 표시', 'aria-pressed="' + record.marked.includes(record.source) + '"')
        : '<p>판단에 쓸 자료를 열고 근거로 표시하세요.</p>') + '</div>';
  }

  function select(key, label, values, selected) {
    return '<label for="en-' + key + '">' + label + '<select id="en-' + key + '" data-plan="' + key + '">'
      + values.map(([value, title]) => '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>'
        + escape(title) + '</option>').join('') + '</select></label>';
  }

  function rules() {
    return '<details id="en-rules" class="en-rules"><summary>목표와 계산 조건</summary><div>'
      + '<p>매초 끝에 예매 대기 0건을 지키고 12:10까지 문자를 보내세요. 이 두 조건을 지키는 안 중 기본 계약을 먼저 골라요.</p>'
      + '<p>같은 계약에서는 서버 대수에 켜고 나서 마감까지 남은 분을 곱해요. 발송 작업자 수에 10분을 곱해요. 이 모형은 서버 1대·분과 작업자 1명·분을 각각 1점으로 계산해요.</p>'
      + '<p>매초 예매가 들어오면 먼저 온 예매부터 처리해요. 처리한 예매 한 건마다 문자 한 건을 넣고 가장 오래 기다린 문자부터 보내요. 남은 처리·발송 용량은 다음 초로 넘기지 않아요.</p>'
      + '</div></details>';
  }

  function controls() {
    const range = (min, max, name) => Array.from({ length: max - min + 1 }, (_, index) => [min + index, name(min + index)]);
    return '<form id="en-plan" class="en-plan"><div class="en-plan-heading"><h2>내 실행 계획</h2>'
      + control('ai', record.aiOpen ? 'Gemini 닫기' : 'Gemini 제안', 'aria-expanded="' + record.aiOpen + '"')
      + '</div><div class="en-plan-fields">'
      + select('start', '서버 켜는 시각', range(-5, 5, i => secondsLabel(i * 60).slice(0, 5)), record.plan.start)
      + select('servers', '추가 서버', range(0, 8, i => i + '대'), record.plan.servers)
      + select('senders', '발송 작업자', range(5, 12, i => i + '명'), record.plan.senders)
      + select('upgrade', '발송 계약', [[false, '기본 · 900건/초'], [true, '상향 · 1,200건/초']], record.plan.upgrade)
      + '</div><div class="en-run"><button type="submit" class="en-primary">이 계획 실행</button><details id="en-predict"'
      + (record.prediction || openDetails.has('en-predict') ? ' open' : '') + '><summary>첫 결과 예측</summary>'
      + '<label for="en-prediction">마감에 남을 문자 수나 이유</label><input id="en-prediction" maxlength="100" value="'
      + escape(record.prediction) + '"></details></div></form>';
  }

  function timeboard() {
    const tracks = [
      ['flow', '예매 유입', '건/초'], ['booking', '처리 전 예매', '건'], ['sms', '발송 대기', '건'],
    ];
    const visibleTracks = result ? tracks : tracks.slice(0, 1);
    return '<section class="en-timeboard" aria-labelledby="en-time-title"><div class="en-time-head"><h2 id="en-time-title">예매에서 문자까지</h2>'
      + '<output for="en-cursor" id="en-now"></output></div><div class="en-tracks">'
      + visibleTracks.map(([key, title, unit]) => '<div class="en-track en-' + key + '"><div>'
        + (key === 'flow' ? control('chart-source', title, 'class="en-chart-source" data-id="flow" aria-controls="en-source" aria-expanded="' + (record.source === 'flow') + '"') : '<span>' + title + '</span>')
        + '<strong id="en-value-' + key + '"></strong></div><canvas data-series="' + key + '" aria-hidden="true"></canvas><span class="en-visually-hidden">'
        + unit + '</span></div>').join('')
      + '</div><div class="en-axis" aria-hidden="true"><span>11:55</span><span>12:00</span><span>12:05</span><span>12:10 마감</span></div>'
      + (result ? '<p class="en-chart-note">두 대기열의 눈금은 같아요. 이 시각 직전까지 처리하고 남은 건수예요.</p>'
        + '<p class="en-chart-note" id="en-overlay-note"></p>'
        : '<p class="en-chart-note">12:00에 문자 ' + number(oldMessages) + '건이 기다리고 있어요. 두 대기열은 실행하면 표시돼요.</p>')
      + '<label class="en-visually-hidden" for="en-cursor">시간축 이동</label><input type="range" id="en-cursor" min="' + firstTime
      + '" max="' + deadline + '" step="1" value="' + record.time + '"><div class="en-jumps" aria-label="시간 경계">'
      + [['정오', 0], ['12:05', 300], ['마감', 600]].map(([label, t]) => control('time', label, 'data-time="' + t + '"')).join('')
      + (result ? [
        ['서버 준비', result.metrics.ready], ['예매가 밀린 뒤', result.boundaries.bookingFirst],
        ['예매 대기 해소', result.boundaries.bookingClear], ['문자 대기 0', result.boundaries.smsEmpty],
        ['문자가 다시 쌓인 뒤', result.boundaries.smsReturns], ['마지막 문자 대기 해소',
          result.boundaries.smsFinalClear === result.boundaries.smsEmpty ? null : result.boundaries.smsFinalClear],
      ].filter(([, time]) => time != null).map(([label, time]) => control('time', label, 'data-time="' + time + '"')).join('') : '')
      + (prior ? control('overlay', '지난 실행 선 겹쳐 보기', 'aria-pressed="' + Boolean(record.overlay) + '"') : '')
      + '</div></section>';
  }

  function paint(canvas, values, color, max, overlay) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(bounds.width * scale);
    canvas.height = Math.round(bounds.height * scale);
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    const x = second => (width - 2 * scale) * (second - firstTime) / (deadline - firstTime) + scale;
    const y = value => height - 3 * scale - value / max * (height - 7 * scale);
    ctx.lineWidth = scale;
    ctx.strokeStyle = '#3b4e5c';
    for (const second of [firstTime, 0, 300, deadline]) {
      ctx.beginPath();
      ctx.moveTo(x(second), 0);
      ctx.lineTo(x(second), height);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x(firstTime), y(0));
    ctx.lineTo(x(deadline), y(0));
    ctx.stroke();
    function plot(series, dashed) {
      if (!series) return;
      ctx.beginPath();
      ctx.moveTo(x(0), y(series[0]));
      let previous = series[0];
      for (const [second, value] of series.entries()) {
        if (value === previous && second !== series.length - 1) continue;
        ctx.lineTo(x(second), y(previous));
        ctx.lineTo(x(second), y(value));
        previous = value;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = (dashed ? 1.4 : 2) * scale;
      ctx.setLineDash(dashed ? [4 * scale, 3 * scale] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      if (dashed) return;
      ctx.lineTo(x(deadline), y(0));
      ctx.lineTo(x(0), y(0));
      ctx.closePath();
      ctx.fillStyle = color + '29';
      ctx.fill();
    }
    plot(values, false);
    plot(overlay, true);
    if (record.plan.servers) {
      ctx.beginPath();
      ctx.setLineDash([2 * scale, 3 * scale]);
      ctx.moveTo(x(record.plan.start * 60), 0);
      ctx.lineTo(x(record.plan.start * 60), height);
      ctx.strokeStyle = '#8fadc0';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(x(record.time), 0);
    ctx.lineTo(x(record.time), height);
    ctx.lineWidth = 1.5 * scale;
    ctx.strokeStyle = '#fbf3db';
    ctx.stroke();
  }

  function renderTime() {
    if (!showing()) return;
    const time = record.time;
    const active = result?.timeline[time];
    const flow = time < 0 ? '시작 전' : time >= deadline ? '접수 마감'
      : number(arrivalsAt(spec, time)) + '건/초';
    const booking = time < 0 ? '시작 전' : active ? number(active.bookingQueue) + '건' : '실행 전';
    const sms = time < 0 ? '시작 전' : active ? number(active.smsQueue) + '건'
      : time === 0 ? number(oldMessages) + '건' : '실행 전';
    $('#en-now').textContent = secondsLabel(time);
    const input = $('#en-cursor');
    input.value = time;
    input.setAttribute('aria-valuetext', secondsLabel(time) + ' · 예매 유입 ' + flow + ' · 처리 전 예매 ' + booking + ' · 발송 대기 ' + sms);
    $('#en-value-flow').textContent = flow;
    const arrival = Array.from({ length: deadline + 1 }, (_, i) => arrivalsAt(spec, i));
    paint($('[data-series="flow"]'), arrival, '#67dcde', 1000);
    if (!result) return;
    $('#en-value-booking').textContent = booking;
    $('#en-value-sms').textContent = sms;
    const overlay = record.overlay ? prior : comparison;
    const overlayNow = overlay?.timeline[time];
    const overlayName = record.overlay && prior ? '지난 실행 · ' + scenarioLabel(prior.spec) : record.aiReplay === 'conditional' ? 'Gemini 조건부 수정안' : 'Gemini 제안';
    if ($('#en-overlay-note')) $('#en-overlay-note').textContent = overlay
      ? '점선 · ' + overlayName + (overlayNow ? ' · ' + metricsLabel(overlayNow.bookingQueue, overlayNow.smsQueue) : '') : '';
    const queueScale = Math.max(oldMessages, result?.metrics.bookingMax ?? 0, result?.metrics.smsMax ?? 0,
      overlay?.metrics.bookingMax ?? 0, overlay?.metrics.smsMax ?? 0);
    paint($('[data-series="booking"]'), result?.timeline.map(row => row.bookingQueue), '#f5be67', queueScale,
      overlay?.timeline.map(row => row.bookingQueue));
    paint($('[data-series="sms"]'), result?.timeline.map(row => row.smsQueue), '#beaafa', queueScale,
      overlay?.timeline.map(row => row.smsQueue));
  }

  function aiView() {
    if (!record.aiOpen) return '';
    return '<section class="en-ai" aria-labelledby="en-ai-title"><h2 id="en-ai-title" tabindex="-1">Gemini가 먼저 시험할 계획</h2><p>'
      + escape(planLabel(geminiPlan)) + '</p><p>당시에는 유입이 몰리는 시각과 준비 시간을 알 수 없었어요.</p>'
      + '<details id="en-ai-raw"><summary>보낸 입력과 답변 원문</summary><h3>보낸 입력</h3><pre>' + escape(gemini.input)
      + '</pre><h3>받은 답변</h3><pre id="en-ai-raw-response">' + escape(gemini.response) + '</pre></details>'
      + '<p><strong>응답의 조건부 수정</strong> 후반에 몰려 문자 대기가 남으면 작업자 10명과 상향 계약으로 바꾸는 안도 제시했어요.</p>'
      + (result ? '<div class="en-actions">'
        + control('ai-replay', '원래 제안 재생', 'data-mode="proposal" aria-pressed="' + (record.aiReplay === 'proposal') + '"')
        + control('ai-replay', '후반에 몰릴 때의 수정안 재생', 'data-mode="conditional" aria-pressed="' + (record.aiReplay === 'conditional') + '"')
        + '</div>' : '<p>내 계획을 한 번 실행하면 현재 조건에서 제안을 나란히 재생할 수 있어요.</p>')
      + (comparison ? '<p id="en-ai-result" role="status">내 실행 ' + metricsLabel(result.metrics.bookingAtDeadline, result.metrics.smsAtDeadline)
        + ' / ' + (record.aiReplay === 'conditional' ? '조건부 수정안 ' : 'Gemini 제안 ')
        + metricsLabel(comparison.metrics.bookingAtDeadline, comparison.metrics.smsAtDeadline) + '</p>' : '') + '</section>';
  }

  function traceLine(name, calculation, id) {
    const trace = followRequest(calculation, id);
    if (!trace) return '';
    const state = { sent: '발송 완료', sms: '마감까지 미발송', booking: '마감까지 예매 미처리' }[trace.status];
    return '<div class="en-trace-line"><dt>' + escape(name) + '</dt><dd>접수 ' + secondsLabel(trace.arrival)
      + ' · 예매 처리 ' + (trace.reserved === null ? '마감 전 기록 없음' : secondsLabel(trace.reserved))
      + ' · 발송 ' + (trace.sent === null ? '마감 전 기록 없음' : secondsLabel(trace.sent))
      + ' <strong>' + state + '</strong></dd></div>';
  }

  function traceView() {
    const previousLabel = replay ? '지난 조건에서 실제 실행' : '이 조건의 직전 실행';
    const sample = record.trace ?? result.metrics.firstUnsent ?? result.metrics.firstUnprocessed ?? 1;
    return '<section class="en-trace" aria-labelledby="en-trace-title"><h3 id="en-trace-title">예매 한 건 따라가기</h3>'
      + '<form id="en-trace-form"><label for="en-trace-id">예매 번호</label><input id="en-trace-id" type="number" min="1" max="' + requests
      + '" value="' + sample + '" required><button type="submit">조회</button></form><div class="en-actions">'
      + control('trace-neighbor', '앞 번호', 'data-id="' + (sample - 1) + '"' + (sample === 1 ? ' disabled' : ''))
      + control('trace-neighbor', '뒤 번호', 'data-id="' + (sample + 1) + '"' + (sample === requests ? ' disabled' : ''))
      + (result.metrics.firstUnsent ? control('trace-first', '첫 미발송 문자 · ' + number(result.metrics.firstUnsent) + '번', 'data-id="' + result.metrics.firstUnsent + '"') : '')
      + (result.metrics.firstUnprocessed ? control('trace-first', '첫 미처리 예매 · ' + number(result.metrics.firstUnprocessed) + '번', 'data-id="' + result.metrics.firstUnprocessed + '"') : '')
      + '</div><dl id="en-trace-values">' + traceLine('내 실행', result, sample)
      + (prior ? traceLine(previousLabel + ' · ' + scenarioLabel(prior.spec), prior, sample) : '')
      + (replay ? traceLine('지난 계획을 현재 조건에서 재실행 · ' + scenarioLabel(spec), replay, sample) : '')
      + (comparison ? traceLine(record.aiReplay === 'conditional' ? 'Gemini 조건부 수정안' : 'Gemini 제안', comparison, sample) : '')
      + '</dl></section>';
  }

  function comparisonTable() {
    if (!prior) return '';
    const lines = [
      ['내 마지막 실행', spec, result.metrics],
      [replay ? '지난 조건에서 실제 실행' : '이 조건의 직전 실행', prior.spec, prior.metrics],
      ...(replay ? [['지난 계획을 현재 조건에서 재실행', spec, replay.metrics]] : []),
    ];
    return '<div class="en-comparison"><table><caption>12:10 마감 비교</caption>'
      + '<thead><tr><th scope="col">실행과 조건</th><th scope="col">예매 대기</th><th scope="col">문자 대기</th></tr></thead><tbody>'
      + lines.map(([title, condition, value]) => '<tr><th scope="row">' + title + '<small>' + escape(scenarioLabel(condition)) + '</small></th>'
        + '<td>' + number(value.bookingAtDeadline) + '건</td><td>' + number(value.smsAtDeadline) + '건</td></tr>').join('')
      + '</tbody></table><p class="en-small en-prior-summary">지난 계획 · ' + escape(planLabel(prior.plan))
      + (replay ? '. 재실행에는 이 계획과 현재 조건을 사용했어요.' : '') + '</p></div>';
  }

  function resultView() {
    if (!result) return '';
    const end = result.metrics;
    const last = getLastRun();
    const changedPlan = JSON.stringify(record.plan) !== JSON.stringify(last.plan);
    const explanation = end.met ? '모든 초에 예매 대기 0건을 지켰고 마감까지 문자를 모두 보냈어요.'
      : end.bookingAtDeadline && !end.smsAtDeadline ? '발송 대기는 비었어요. 아직 처리하지 못한 예매 '
        + number(end.bookingAtDeadline) + '건은 문자 대기에 들어가지 않았어요.'
        : end.smsAtDeadline ? '마감까지 문자 ' + number(end.smsAtDeadline) + '건을 보내지 못했어요.'
          : '마감 전에 예매 대기가 생겼어요.';
    const target = end.met ? encoreTarget(spec) : null;
    const usageNote = target ? target.upgrade !== last.plan.upgrade
      ? '기본 계약에서도 두 조건을 지킬 수 있어요. 계약을 바꿔 다시 비교해 보세요.'
      : target.usage < end.usage ? '같은 계약에서 사용량을 ' + number(end.usage - target.usage) + '점 더 줄일 수 있어요.'
        : '두 조건을 지켰어요. 같은 계약으로 목표를 지킨 안 중 사용량이 가장 적어요.' : '';
    const first = record.first;
    const next = scenarioById[sequence[sequence.indexOf(spec.id) + 1]];
    const seen = store.list().some(row => row.scenario === next?.id);
    return '<section class="en-results" aria-labelledby="en-results-title"><div class="en-result-heading"><h2 id="en-results-title" tabindex="-1">'
      + (changedPlan ? '지난 실행의 결과' : '12:10 마감 결과') + '</h2><p>' + escape(scenarioLabel(spec)) + '</p></div>'
      + '<p class="en-verdict" role="status">' + escape(explanation) + '</p>'
      + '<div class="en-metrics"><div><span>처리 전 예매</span><strong>' + number(end.bookingAtDeadline) + '건</strong></div>'
      + '<div><span>발송 대기</span><strong>' + number(end.smsAtDeadline) + '건</strong></div>'
      + '<div><span>모형 사용량</span><strong>' + number(end.usage) + '점</strong></div></div>'
      + '<p class="en-small en-usage-breakdown">서버 ' + number(end.serverMinutes) + '대·분 + 발송 ' + number(end.senderMinutes) + '명·분 → 모형 '
      + number(end.usage) + '점</p>'
      + (usageNote ? '<p class="en-small en-usage-note">' + escape(usageNote) + '</p>' : '')
      + '<p class="en-small en-run-summary">' + escape(planLabel(last.plan)) + ' · 최대 예매 대기 ' + number(end.bookingMax)
      + '건 · 최대 문자 대기 ' + number(end.smsMax) + '건</p>'
      + comparisonTable() + traceView()
      + '<details id="en-notes"><summary>첫 판단과 남긴 근거</summary><p>첫 실행 · ' + escape(planLabel(first.plan))
      + ' · 실행할 때 시간축 위치 ' + secondsLabel(first.time) + '</p><p>첫 근거 · ' + escape(first.marked.map(id => sources[id]).join(', ') || '표시한 근거 없음')
      + '</p><p>첫 예측 · ' + escape(first.prediction || '기록 없음') + '</p>'
      + (record.beforeAI ? '<p>Gemini 제안을 열 때 입력 · ' + escape(planLabel(record.beforeAI.plan)) + ' · '
        + new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'medium' }).format(record.beforeAI.at)
        + '</p><p>제안을 연 뒤 첫 실행 · ' + escape(record.afterAI ? planLabel(record.afterAI.plan) : '기록 없음') + '</p>' : '')
      + '<label for="en-note">다음에 먼저 살펴볼 기록</label><textarea id="en-note" maxlength="600" rows="2">' + escape(record.note)
      + '</textarea></details><div class="en-actions en-next">' + (next
        ? control('next', seen ? '살펴본 조건에서 다시 풀기' : '새 조건 직접 풀기', 'class="en-primary" data-id="' + next.id + '"') : '')
      + control('repeat', '같은 조건 다시 풀기') + '<a href="' + escape(origin) + '">실전 조사로 돌아가기</a></div></section>';
  }

  function draw() {
    const current = document.activeElement?.id;
    for (const detail of main.querySelectorAll('details[id]')) if (detail.open) openDetails.add(detail.id); else openDetails.delete(detail.id);
    observer?.disconnect();
    main.innerHTML = '<article class="encore"><div class="en-entry"><a class="en-return" href="' + escape(origin)
      + '">← 실전 조사로 돌아가기</a><div class="en-intro"><h1 id="en-title" tabindex="-1">정오 공연 예매와 문자 발송</h1><p class="en-question">초당 평균 850건을 보내면 마감까지 모두 받을까요?</p>'
      + '<p>서버 4대 · 예매 420,000건 · 지난 문자 90,000건<br>예매 대기 없이 12:10까지 문자를 보내세요.</p></div>' + rules() + '</div>'
      + '<div class="en-workbench">' + timeboard() + '<div class="en-workbench-side"><div class="en-evidence"><h2>현장 자료 <small>'
      + stageTitle[record.mode] + '</small></h2>' + revealSources() + '</div>' + controls() + '</div></div>'
      + resultView() + aiView() + '</article>';
    for (const detail of main.querySelectorAll('details[id]')) if (openDetails.has(detail.id)) detail.open = true;
    renderTime();
    observer = new ResizeObserver(renderTime);
    observer.observe($('.en-tracks'));
    if (current && /^[a-z0-9-]+$/.test(current)) focus('#' + current);
  }

  function changeTime(value, persist = true) {
    record.time = Math.max(firstTime, Math.min(deadline, Math.round(value)));
    renderTime();
    if (persist) save();
  }

  function rememberTrace(value, seek) {
    if (!Number.isInteger(value) || value < 1 || value > requests) return;
    record.trace = value;
    if (seek) record.time = followRequest(result, value).arrival;
    save();
    draw();
    focus('#en-trace-id');
  }

  main.addEventListener('pointerdown', event => {
    if (!showing() || !event.target.matches('canvas[data-series]')) return;
    const canvas = event.target;
    canvas.setPointerCapture(event.pointerId);
    const bounds = canvas.getBoundingClientRect();
    changeTime(firstTime + (deadline - firstTime) * (event.clientX - bounds.left) / bounds.width);
  });
  main.addEventListener('pointermove', event => {
    const canvas = event.target;
    if (!showing() || !canvas.matches('canvas[data-series]') || !canvas.hasPointerCapture(event.pointerId)) return;
    const bounds = canvas.getBoundingClientRect();
    changeTime(firstTime + (deadline - firstTime) * (event.clientX - bounds.left) / bounds.width, false);
  });
  main.addEventListener('lostpointercapture', event => { if (showing() && event.target.matches('canvas[data-series]')) save(); });

  main.addEventListener('click', event => {
    if (!showing()) return;
    const button = event.target.closest('[data-enc]');
    if (!button) return;
    const { enc: action, id, mode, time } = button.dataset;
    const enc = action === 'chart-source' ? 'source' : action;
    if (enc === 'time') { changeTime(Number(time)); focus('#en-cursor'); return; }
    if (enc === 'trace-first' || enc === 'trace-neighbor') { rememberTrace(Number(id), enc === 'trace-first'); return; }
    if (enc === 'source') {
      record.source = record.source === id ? null : id;
      if (record.source && !record.opened.includes(id)) record.opened.push(id);
    } else if (enc === 'mark') {
      record.marked = record.marked.includes(record.source) ? record.marked.filter(id => id !== record.source) : [...record.marked, record.source];
    } else if (enc === 'ai') {
      record.aiOpen = !record.aiOpen;
      if (record.aiOpen) record.beforeAI ??= recordSnapshot(record);
      else record.aiReplay = null;
      recompute();
    } else if (enc === 'ai-replay' && result) {
      record.aiReplay = mode;
      record.overlay = false;
      recompute();
    } else if (enc === 'overlay' && prior) {
      record.overlay = !record.overlay;
    } else if (enc === 'next' || enc === 'repeat') {
      const nextId = id ?? record.scenario;
      const seen = store.list().some(row => row.scenario === nextId);
      record = store.start(nextId, enc === 'repeat' ? 'repeat' : seen ? 'review' : 'next', record);
      configure();
      main.innerHTML = '';
      window.scrollTo(0, 0);
    } else return;
    save();
    draw();
    if (enc === 'source') focus(button.matches('.en-chart-source') ? '.en-chart-source'
      : '.en-evidence [data-enc="source"][data-id="' + id + '"]');
    if (enc === 'mark') focus('[data-enc="mark"]');
    if (enc === 'ai') {
      const selector = record.aiOpen ? '#en-ai-title' : '[data-enc="ai"]';
      focus(selector);
      $(selector)?.scrollIntoView({ block: 'nearest' });
    }
    if (enc === 'ai-replay') focus('[data-enc="ai-replay"][data-mode="' + mode + '"]');
    if (enc === 'overlay') focus('[data-enc="overlay"]');
    if (enc === 'next' || enc === 'repeat') focus('#en-title');
  });

  main.addEventListener('input', event => {
    if (!showing()) return;
    if (event.target.id === 'en-cursor') changeTime(Number(event.target.value));
    if (event.target.id === 'en-prediction') { record.prediction = event.target.value; save(); }
    if (event.target.id === 'en-note') { record.note = event.target.value; save(); }
  });
  main.addEventListener('change', event => {
    if (!showing() || !event.target.matches('[data-plan]')) return;
    const key = event.target.dataset.plan;
    const value = key === 'upgrade' ? event.target.value === 'true' : Number(event.target.value);
    record.plan[key] = value;
    if (key === 'start') changeTime(value * 60);
    else { renderTime(); save(); }
    if (result) {
      const heading = $('#en-results-title');
      heading.textContent = JSON.stringify(record.plan) === JSON.stringify(getLastRun().plan) ? '12:10 마감 결과' : '지난 실행의 결과';
    }
  });
  main.addEventListener('submit', event => {
    if (!showing()) return;
    if (event.target.id === 'en-trace-form') {
      event.preventDefault();
      rememberTrace(Number($('#en-trace-id').value), true);
      return;
    }
    if (event.target.id !== 'en-plan') return;
    event.preventDefault();
    const run = recordSnapshot(record);
    record.first ??= run;
    if (record.beforeAI) record.afterAI ??= run;
    record.runs = [...record.runs.slice(-59), run];
    recompute();
    record.trace ??= result.metrics.firstUnsent ?? result.metrics.firstUnprocessed;
    record.time = deadline;
    save();
    draw();
    focus('#en-results-title');
    $('#en-results-title').scrollIntoView({ block: 'nearest' });
  });

  function leave() {
    observer?.disconnect();
    if (!showing() || !record) return;
    record.position = Math.round(window.scrollY);
    record.readingPoint = findReadingPoint(main);
    record.details = [...main.querySelectorAll('details[id][open]')].map(node => node.id);
    const id = document.activeElement?.id;
    if (id && main.contains(document.activeElement)) record.focus = id;
    save();
  }
  return { open, leave, list: store.list };
}
