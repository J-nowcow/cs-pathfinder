import { numberText, clockText } from './practice-model.js';

const e = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const pct = (value, max) => (100 * value / Math.max(1, max)).toFixed(3) + '%';
const n = numberText;
const table = (headers, rows, css = '') => '<div class="px-table"><table class="' + css + '"><thead><tr>'
  + headers.map(head => '<th scope="col">' + e(head) + '</th>').join('') + '</tr></thead><tbody>'
  + rows.map(([head, ...rest]) => '<tr><th scope="row">' + e(head) + '</th>' + rest.map(value => '<td>' + e(value) + '</td>').join('') + '</tr>').join('')
  + '</tbody></table></div>';

function serverSignal({ plan, result, boot }) {
  const left = minute => pct(Math.min(10, Math.max(-10, minute)) + 10, 20);
  const ready = boot === null || !plan.count ? null : plan.start + boot;
  const max = Math.max(700, 200 + (ready === null ? 0 : plan.count * 100));
  const backlog = result?.visual?.rows ?? [];
  const maxBacklog = Math.max(1, ...backlog.map(row => row[3]));
  const title = '정오 유입 700건/초 · 기존 용량 200건/초 · 부족 500건/초';
  const backlogBars = backlog.map(([time, , , queued]) => {
    const [hour, min] = time.split(':').map(Number);
    const offset = hour * 60 + min - 720;
    return queued ? '<i class="px-busy" style="left:' + left(offset) + ';height:' + pct(queued, maxBacklog) + '"></i>' : '';
  }).join('');
  return '<div class="px-signal-kicker"><h2>요청 유입·처리 용량</h2><span>건/초</span></div>'
    + '<div class="px-load-chart">'
    + '<div class="px-load-area" data-clock-axis role="img" aria-label="' + title + (result ? ' · 최대 대기 ' + n(result.metrics[0]) + '건' : '') + '"><i class="px-demand" style="bottom:' + pct(700, max) + '"></i>'
    + '<i class="px-base-flow" style="bottom:' + pct(200, max) + '"></i>'
    + '<i class="px-gap-flow" style="bottom:' + pct(200, max) + ';height:' + pct(500, max) + '"></i>'
    + (ready === null || ready >= 10 ? '' : '<i class="px-added-flow" style="left:' + left(ready) + ';bottom:' + pct(200 + plan.count * 100, max) + '"></i>')
    + '<span class="px-demand-number" style="bottom:' + pct(700, max) + '">700 유입</span>'
    + '<span class="px-base-number" style="bottom:' + pct(200, max) + '">200 기존 용량</span>'
    + (plan.count ? '<i class="px-start-mark" style="left:' + left(plan.start) + '" title="' + clockText(plan.start) + ' 시작"></i>' : '')
    + (ready === null ? '' : '<i class="px-ready-mark" style="left:' + left(ready) + '" title="' + clockText(ready) + ' 준비"></i>')
    + '</div><div class="px-backlog' + (result ? '' : ' px-backlog-empty') + '">' + backlogBars + '</div>'
    + '<div class="px-clock-axis"><span>11:50</span><span>11:55</span><span>12:00</span><span>12:05</span><span>12:10</span></div>'
    + '<label class="px-clock-control"><span>켜는 시각</span><input id="px-clock-start" data-clock aria-label="시간축에서 켜는 시각" '
    + 'type="range" min="-10" max="5" step="1" value="' + plan.start + '" aria-valuetext="' + clockText(plan.start) + '">'
    + '<strong>' + clockText(plan.start) + '</strong></label></div>'
    + '<div class="px-signal-facts"><span>증설 전 부족분 <strong>500건/초</strong></span><span>'
    + (plan.count ? '계획 ' + clockText(plan.start) + ' · ' + plan.count + '대' + (ready === null ? ' · 준비 시간 확인 전' : ' · ' + clockText(ready) + ' 준비') : '추가 서버 0대')
    + '</span>' + (ready !== null && ready < 10 ? '<span>준비 뒤 용량 <strong>' + n(200 + plan.count * 100) + '건/초</strong></span>' : '')
    + (result ? '<span class="px-backlog-key">최대 대기 <strong>' + n(result.metrics[0]) + '건</strong></span>' : '') + '</div>';
}

function signalBars(title, rows) {
  return '<div class="px-signal-kicker"><h2>' + e(title) + '</h2></div><div class="px-signal-bars">'
    + rows.map(([label, value, percent]) => '<div><span>' + e(label) + '</span><div aria-hidden="true"><i style="width:'
      + percent + '%"></i></div><strong>' + e(value) + '</strong></div>').join('') + '</div>';
}
const signalText = (title, content) => '<div class="px-signal-kicker"><h2>' + e(title) + '</h2></div>' + content;
export function incidentSignal(incident, options) {
  switch (incident.id) {
    case '18-10':
      return serverSignal(options);
    case '09-04':
      return signalBars('요청 집계의 분모', [['전체 결제', '10,000건 · 실패 14건', 100], ['새 버전', '100건 · 실패 '
        + (options.opened.includes('new') || options.opened.includes('old') ? options.input.failed + '건' : '미확인'), 1]]);
    case '05-01':
      return signalBars('발송 대기 · 초당 유입 500건', [['대기 건수', '90,000건', 100], ['업체 한도',
        options.opened.includes('limit') || options.opened.includes('quota') ? n(options.input.limit) + '건/초' : '업체 기록에서 확인', 42]]);
    case '01-01':
      return signalText('결제와 정산의 공유 연결', '<div class="px-connection-strip" aria-label="공유 연결 8개">'
        + Array.from({ length: 8 }, (_, i) => '<span aria-hidden="true">' + (i + 1) + '</span>').join('')
        + '</div><div class="px-signal-facts"><span>정산 8건 · SQL 10ms</span><span>결제 1건 · 조회 8ms</span></div>');
    case '06-11': {
      const deadline = options.opened.includes('budget') || options.opened.includes('deadline')
        ? '남은 시한 ' + n(options.input.budget) + 'ms' : '남은 시한은 호출 기록에서 확인';
      return signalText('가장 오래 걸릴 때의 시간 구간', '<div class="px-budget-parts" aria-hidden="true">'
        + budgetSegments(options.plan.attempts).map(({ value, kind }) => '<span class="' + kind
          + '" style="flex:' + value + '">' + value + '</span>').join('')
        + '</div>' + budgetLegend() + '<p class="px-budget-label">' + deadline + '</p>');
    }
    case '10-04': {
      const seen = options.opened.includes('span') || options.opened.includes('last');
      return signalText('표시까지의 추적', (seen ? trace([['공통 준비', 0, 50], ['추천', 50, 50 + options.input.recommendations, 'recommendations'],
        ['재고', 50, 50 + options.input.inventory, 'inventory']], options.plan.target) : '<div class="px-public-trace"><span>준비</span><span>추천 응답 ?</span><span>재고 응답 ?</span></div>')
        + '<div class="px-signal-facts"><span>겹친 시간을 포함한 합계 650ms</span><span>사용자 대기 '
        + (options.fresh ? '370' : '450') + 'ms</span></div>');
    }
    case '14-08':
      return signalText('검색 요청 표본', table(['검색 방식', '입력', '기대 결과'],
        (options.fresh ? ['K-73', 'K73', '연두'] : ['A-12', 'A12', '파랑']).map((input, i) =>
          i < 2 ? ['번호', input, '상품 1개'] : ['이름', input, '단어 검색'])));
    case '18-01': {
      const hot = options.plan.hot;
      return signalText('전체 1,000GB의 보관 위치', '<div class="px-storage-scale px-public-storage"><i style="width:' + pct(hot, 1000)
        + '"></i></div><div class="px-signal-facts"><span>즉시 조회 <strong>' + n(hot) + 'GB</strong> · 20점/GB</span>'
        + '<span>6시간 복원 <strong>' + n(1000 - hot) + 'GB</strong> · 4점/GB</span></div>');
    }
    case '04-06':
      return signalText('갱신 요청 4,000건 · 초당 처리 한도 240건', '<div class="px-public-cache"><i style="width:' + pct(options.plan.spread, 120)
        + '"></i></div><div class="px-signal-facts"><span>갱신 <strong>' + (options.plan.spread ? (900 - options.plan.spread) + '–' : '') + '900초</strong></span>'
        + '<span>' + (options.plan.spread + 1) + '개 초 구간</span></div>');
    case '02-06':
      return signalText('목록에 필요한 주문 수', '<div class="px-order-strip"><span>1쪽 <strong>20</strong></span><span>2쪽 <strong>20</strong></span><span>3쪽 <strong>8</strong></span>'
        + '</div><div class="px-signal-facts"><span>주문 48건</span><span>각 주문의 상품 행 모두 표시</span></div>');
    default:
      return '';
  }
}

function trace(rows, selected = null) {
  const max = Math.max(1, ...rows.map(row => row[2]));
  return '<div class="px-trace"><div class="px-axis"><span>0ms</span><span>' + n(max) + 'ms</span></div>'
    + rows.map(([label, start, end, key]) => '<div>' + (key ? '<button type="button" data-px="trace-target" data-target="' + key + '" aria-label="'
      + e(label) + ' 호출 개선" aria-pressed="' + (selected === key) + '">' + e(label) + '</button>' : '<span>' + e(label) + '</span>')
      + '<span class="px-track" aria-hidden="true"><i style="left:'
      + pct(start, max) + ';width:' + pct(end - start, max) + '"></i></span><small>' + n(start) + ' → ' + n(end) + 'ms</small></div>').join('') + '</div>';
}

function budgetSegments(attempts) {
  const segments = [];
  for (let i = 1; i <= attempts; i++) {
    if (i > 1) segments.push({ value: 80, label: '재시도 대기', kind: 'wait' });
    segments.push({ value: 100, label: i + '번째 조회', kind: 'try' });
  }
  return [...segments, { value: 20, label: '응답 준비', kind: 'finish' }];
}

function budgetLegend() {
  return '<ul class="px-budget-legend" aria-label="시간 구간 범례"><li class="try">조회 100ms</li>'
    + '<li class="wait">재시도 대기 80ms</li><li class="finish">응답 준비 20ms</li></ul>';
}

function budget({ total, budget, attempts }) {
  const max = Math.max(total, budget);
  const segments = budgetSegments(attempts);
  const relation = total > budget ? n(total - budget) + 'ms 초과' : total === budget ? '시한과 같음' : n(budget - total) + 'ms 남음';
  return '<div class="px-budget"><p class="px-budget-label">시한 ' + n(budget) + 'ms · 가장 늦으면 ' + n(total)
    + 'ms · ' + relation + '</p><div class="px-budget-scale" aria-hidden="true"><div class="px-budget-track">'
    + segments.map(({ value, kind }) => '<span class="' + kind + '" style="width:' + pct(value, max) + '">' + value + '</span>').join('')
    + '</div><i class="px-deadline" style="left:' + pct(budget, max) + '"></i></div>' + budgetLegend()
    + '<details class="px-budget-order"><summary>구간 순서 보기</summary><ol>'
    + segments.map(({ value, label }) => '<li>' + label + ' ' + value + 'ms</li>').join('') + '</ol></details></div>';
}

function queue(points) {
  const max = Math.max(1, ...points);
  return '<div class="px-queue" aria-label="분당 대기열">'
    + points.map((value, minute) => '<div><span>' + n(value) + '</span><i style="--bar:' + pct(value, max) + '" aria-hidden="true"></i><small>' + minute + '분</small></div>').join('') + '</div>';
}

function storage({ hot, required, sample, wait }) {
  const pctGB = value => pct(value, 1000);
  return '<div class="px-storage"><div class="px-axis"><span>최신 0GB</span><span>오래된 1,000GB</span></div>'
    + '<div class="px-storage-scale"><i style="width:' + pctGB(hot) + '"></i><b style="left:' + pctGB(required) + '" aria-hidden="true"></b>'
    + '<em style="left:' + pctGB(sample) + '" aria-hidden="true"></em></div>'
    + '<p>즉시 보관 ' + n(hot) + 'GB · 1분 약속 ' + n(required) + 'GB · 선택한 ' + n(sample) + 'GB 지점 ' + (wait ? '6시간 후 복원' : '즉시 조회') + '</p></div>';
}

function buckets(values, from) {
  const max = Math.max(240, ...values);
  return '<div class="px-buckets"><div class="px-axis"><span>' + from + '초</span>' + (from === 900 ? '' : '<span>900초</span>') + '</div><div class="px-columns" aria-hidden="true">'
    + values.map(value => '<i style="height:' + pct(value, max) + '"></i>').join('')
    + '<b style="bottom:' + pct(240, max) + '"></b></div><p>' + values.length + '개 초 구간 · 최대 ' + n(Math.max(...values)) + '건/초 · 한도 240건/초</p></div>';
}

export function practiceVisual(value) {
  switch (value.kind) {
    case 'server': {
      const { rows } = value;
      return table(['시작 시각', '유입/초', '처리/초', '분 종료 대기'],
        rows.filter((row, i) => i === 0 || i === rows.length - 1 || row[0] === '12:00'
          || row[1] !== rows[i - 1][1] || row[2] !== rows[i - 1][2] || row[3] !== rows[i - 1][3]
          || row[3] !== rows[i + 1][3]).map(([time, ...values]) => [time, ...values.map(n)]));
    }
    case 'trace':
      return trace(value.rows);
    case 'budget':
      return budget(value);
    case 'queue':
      return queue(value.points);
    case 'storage':
      return storage(value);
    case 'buckets':
      return buckets(value.values, value.from);
    case 'rollout':
      return table(['버전', '관찰 요청', '실패', '실패율'],
        value.rows.map(([label, requests, failed]) => [label, n(requests), n(failed), n(100 * failed / requests) + '%']));
    case 'search': {
      const [query, expected, actual] = value.rows[value.probe];
      return '<p class="px-query"><code>' + e(query) + '</code> → <strong>' + e(actual) + '</strong> <small>원장 ' + e(expected) + '</small></p>'
        + table(['조회', '의도한 상품', '실제 결과'], value.rows);
    }
    case 'orders': {
      const { missing, clipped, outside, duplicates } = value.differences[value.probe];
      return '<div class="px-page-count px-page-switch">' + value.counts.map((count, i) => '<button type="button" data-px="page" data-page-index="'
        + i + '" aria-pressed="' + (i === value.probe) + '">' + (i + 1) + '쪽 · ' + count + '주문</button>').join('') + '</div>'
        + '<p class="px-page-count">선택 페이지 · 누락 ' + missing.length + ' · 잘림 ' + clipped.length + ' · 다른 쪽 주문 ' + outside.length
        + ' · 앞쪽에 나온 주문 ' + duplicates.length + '</p><details><summary>선택 페이지의 주문별 상품 행</summary>'
        + table(['주문 번호', '받은 상품 행', '원장 상품 행'], value.rows) + '</details>';
    }
    default:
      return '';
  }
}

export function comparison(incident, result, showAI) {
  const names = showAI ? ['기존 설정', '내 조치', 'Gemini'] : ['기존 설정', '내 조치'];
  const sides = showAI ? ['base', 'mine', 'ai'] : ['base', 'mine'];
  return table(['같은 조건에서', ...names],
    incident.metrics.map((label, i) => [label, ...sides.map(side => n(result[side].metrics[i]))]), 'px-comparison');
}
