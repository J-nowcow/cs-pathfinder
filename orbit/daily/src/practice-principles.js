import entries from './practice-principles.json';
import { clockText, numberText } from './practice-model.js';

export const practicePrinciple = Object.fromEntries(entries.map(entry => [entry.id, entry]));

export function runObservation(incident, stage, run) {
  const [a, b, c] = run.metrics.mine;
  const input = incident.input[stage.condition];
  switch (incident.id) {
    case '18-10':
      return run.plan.count
        ? '추가 서버는 ' + clockText(run.plan.start + input.boot) + '에 준비되고 최대 ' + numberText(a) + '건이 기다렸어요.'
        : '기존 서버만 썼을 때 최대 ' + numberText(a) + '건이 기다렸어요.';
    case '09-04':
      return '새 버전으로 간 100건 중 ' + a + '건이 실패했어요.';
    case '05-01':
      return '초당 ' + numberText(a) + '건을 보냈고 5분 뒤 ' + numberText(b) + '건이 남았어요.';
    case '01-01':
      return '결제가 연결을 빌리기까지 ' + numberText(c) + 'ms 기다렸어요.';
    case '06-11':
      return '최대 ' + c + '회 시도에 ' + a + 'ms가 필요해요. 이 실행의 제한은 ' + input.budget + 'ms예요.';
    case '10-04':
      return '추천은 ' + b + 'ms, 재고는 ' + c + 'ms에 끝났어요.';
    case '14-08':
      return '전체 시험에서 필요한 상품이 빠진 조회는 ' + a + '건, 다른 상품이 나온 건은 ' + b + '건이에요.';
    case '18-01':
      return '최근 ' + numberText(run.plan.hot) + 'GB를 즉시 읽도록 뒀고 1분 약속을 넘긴 구간은 ' + b + 'GB예요.';
    case '04-06':
      return '갱신이 가장 몰릴 때 원본을 초당 ' + numberText(a) + '번 읽었어요.';
    case '02-06':
      return (run.probe + 1) + '쪽에는 주문이 ' + c + '건 나왔어요.';
    default:
      return '';
  }
}
