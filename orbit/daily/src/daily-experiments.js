const number = new Intl.NumberFormat('ko-KR');

export function joinedPage(limit) {
  const totals = [9, 8, 6];
  let remaining = limit;
  const products = totals.map(total => {
    const visible = Math.min(total, Math.max(0, remaining));
    remaining -= total;
    return visible;
  });
  const displayedCards = products.filter(Boolean).length;
  return { totals, products, displayedCards, missingProducts: totals.reduce((a, b) => a + b, 0) - limit };
}

export function queueLoad(workers) {
  const original = 90_000;
  const perSecond = Math.min(workers * 100, 1000) - 500;
  return {
    remaining: Math.max(0, original - 300 * perSecond),
    clearsIn: perSecond > 0 ? original / perSecond : null,
  };
}

export function retryBudget(budget) {
  const cost = attempts => 20 + attempts * 100 + (attempts - 1) * 80;
  const choices = [1, 2, 3].map(attempts => ({ attempts, cost: cost(attempts), fits: budget >= cost(attempts) }));
  return { attempts: choices.filter(choice => choice.fits).length, choices, canPrepare: budget >= 20 };
}

export function rolloutErrors(failures) {
  const all = 4 + failures;
  return { all, allRate: all / 100, cohortRate: failures, allStops: all >= 200, cohortStops: failures >= 2 };
}

function outcomes(rows) {
  return '<dl class="daily-probe-results">' + rows.map(([label, value]) =>
    '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>';
}
function table(columns, rows, caption) {
  return '<table><caption class="visually-hidden">' + caption + '</caption><thead><tr>'
    + columns.map(column => '<th scope="col">' + column + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map(([first, ...data]) => '<tr><th scope="row">' + first + '</th>' + data.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('')
    + '</tbody></table>';
}
function time(seconds) {
  if (seconds === null) return '새 작업이 계속 들어와 대기열이 비지 않아요.';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes + '분' + (remainder ? ' ' + remainder + '초' : '');
}
const stop = condition => condition ? '확대 중단' : '중단 기준 미달';

export const experiments = {
  '02-06': {
    title: '첫 주문 3건 비교 · 상품을 붙이는 순서',
    description: '주문 3건만 비교해요. 각 주문의 상품은 9개, 8개, 6개예요. 결합 결과에는 주문 순서대로 한 행에 상품 하나씩 들어가요. 비교 조건에서는 주문 3개를 먼저 골라요.',
    label: '결합 뒤 남길 행', unit: '행', min: 1, max: 23, initial: 20,
    result(limit) {
      const { totals, products, displayedCards, missingProducts } = joinedPage(limit);
      return outcomes([['결합 뒤 자르기', '카드 ' + displayedCards + '개 · 빠진 상품 ' + missingProducts + '개'],
        ['주문부터 고르기', '카드 3개 · 빠진 상품 0개']])
        + table(['주문', '결합 뒤 자르기', '주문부터 고르기'],
          totals.map((total, i) => [(i + 1) + '번째', products[i] ? products[i] + '개' : '카드 없음', total + '개']),
          '주문별로 카드에 표시된 상품 수');
    },
  },
  '05-01': {
    title: '작업자 수와 대기열 다시 계산하기',
    description: '처음 대기량은 9만 건이에요. 초당 500건이 계속 들어와요. 작업자는 0초에 투입되고 한 명당 초당 100건을 처리해요. 발송 업체 한도는 초당 1,000건이에요.',
    label: '작업자 수', unit: '명', min: 1, max: 10, initial: 5,
    result(workers) {
      const { remaining, clearsIn } = queueLoad(workers);
      return outcomes([['5분 뒤 미처리', number.format(remaining) + '건'], ['대기열 소진까지', time(clearsIn)]]);
    },
  },
  '06-11': {
    title: '남은 시간에 몇 번 시도할 수 있을까?',
    description: '한 번 시도하는 데 최대 100ms, 시도 사이 대기에 80ms, 응답 준비에 20ms가 필요해요. 첫 시도부터 최대 3회까지 허용해요.',
    label: '남은 시간', unit: 'ms', min: 0, max: 600, initial: 250,
    result(budget) {
      const { attempts, choices, canPrepare } = retryBudget(budget);
      return outcomes([['가능한 시도', attempts + '회' + (canPrepare ? '' : ' · 응답 준비 시간도 부족해요.')]])
        + table(['총 시도', '필요한 시간', '남은 시간으로 가능'],
          choices.map(choice => [choice.attempts + '회', choice.cost + 'ms', choice.fits ? '가능' : '시간 부족']),
          '횟수별로 대기와 응답 준비를 포함해 확보할 시간');
    },
  },
  '09-04': {
    title: '전체 오류율과 시험군 오류율 비교하기',
    description: '기존 모듈은 9,900건 중 4건이 실패해요. 새 모듈은 100건을 받아요. 새 모듈의 오류율이 2% 이상이면 확대를 멈춰요. 전체에도 같은 2%를 적용해 판정이 어떻게 달라지는지 비교해 보세요.',
    label: '새 모듈 실패 수', unit: '건', min: 0, max: 100, initial: 10,
    result(failures) {
      const { all, allRate, cohortRate, allStops, cohortStops } = rolloutErrors(failures);
      return table(['집계 대상', '실패 건수', '오류율', '2% 기준'],
        [['전체 10,000건', all + '건', allRate.toFixed(2) + '%', stop(allStops)],
          ['새 모듈 100건', failures + '건', cohortRate + '%', stop(cohortStops)]], '전체와 시험군에 같은 기준을 각각 적용한 결과');
    },
  },
};

export function experimentView(incidentId, value) {
  const spec = experiments[incidentId];
  if (!spec) return '';
  const valid = Number.isInteger(value) && value >= spec.min && value <= spec.max;
  const initial = valid ? value : spec.initial;
  return '<section class="daily-experiment" aria-labelledby="daily-experiment-title"><h2 id="daily-experiment-title">' + spec.title + '</h2><p>'
    + spec.description + '</p><label class="daily-file" for="daily-experiment-value">' + spec.label
    + ' <input type="number" id="daily-experiment-value" min="' + spec.min + '" max="' + spec.max
    + '" step="1" value="' + initial + '" aria-describedby="daily-experiment-range"> ' + spec.unit
    + '</label><small id="daily-experiment-range">' + spec.min + '~' + spec.max + spec.unit
    + '</small><p id="daily-experiment-error" class="err" role="status" hidden>범위 안의 정수를 입력하세요.</p><div id="daily-experiment-result" aria-live="polite">'
    + spec.result(initial) + '</div></section>';
}
