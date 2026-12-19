import { clockText, numberText } from './practice-model.js';

const n = numberText;
export function explainRun(incident, stage, run) {
  const [first, second, third] = run.metrics.mine;
  const input = incident.input[stage.condition];
  switch (incident.id) {
    case '18-10': {
      const ready = run.plan.start + input.boot;
      if (first === 0) {
        const saved = run.metrics.ai[2] - third;
        return clockText(ready) + '에 준비돼 최대 대기 0건이에요. 추가 서버는 ' + third + ' 서버·분을 썼어요.'
          + (stage.showAI && saved > 0 ? ' Gemini 제안보다 ' + saved + ' 서버·분 줄였어요.' : '');
      }
      if (ready > 0 && ready < 10 && run.plan.count === 5)
        return clockText(ready) + '까지 초당 500건씩 밀렸어요. 이후 유입과 처리량이 같아 ' + n(second) + '건이 남아요.';
      return '처리 용량이 모자라 최대 ' + n(first) + '건이 밀렸어요. 12:10에 ' + n(second) + '건이 남아요.';
    }
    case '09-04':
      return '새 버전 100건 중 ' + first + '건이 실패해 오류율은 ' + first + '%예요. 2% 이상이면 복귀하고 그 아래면 현재 1%에서 관찰하는 규칙이에요.'
        + (run.plan.rollout === 50 ? ' 50%로 확대하면 다음 1만 건 중 5,000건이 새 버전으로 가요.' : '');
    case '05-01':
      return '초당 ' + n(first) + '건을 보내고 500건을 더 받아요. 5분 뒤 '
        + (second ? n(second) + '건이 남아요.' : '대기열이 비어요.');
    case '01-01':
      return '파일은 ' + n(input.fileAt) + 'ms에 도착해요. 결제 ' + (third ? '연결 대기가 ' + n(third) + 'ms라 ' : '연결 대기 없이 ')
        + n(first) + 'ms에 마쳐요. 마지막 정산은 ' + n(second) + 'ms에 끝나요.';
    case '06-11':
      return third + '회 시도에는 최대 ' + first + 'ms가 걸려요. 남은 ' + input.budget + 'ms'
        + (second ? '보다 ' + second + 'ms 길어요.' : first === input.budget ? '와 같아 시한을 지켜요.' : ' 안에 들어요.');
    case '10-04': {
      const action = run.plan.target === 'inventory' ? '재고' : '추천';
      const start = run.plan.gain ? action + '를 ' + run.plan.gain + 'ms 줄였어요. ' : '';
      if (second === third) return start + '두 호출이 ' + first + 'ms에 같이 끝나요. ' + action + '만 더 줄여도 다른 응답을 기다려요.';
      const later = second > third ? '추천' : '재고';
      return start + later + ' 응답이 마지막에 끝나 화면은 ' + first + 'ms에 떠요.';
    }
    case '14-08': {
      const [, expected, seen] = incident.simulate(input, run.plan, stage.probe).visual.rows[stage.probe];
      return '원장에 적힌 상품은 ' + expected + '예요. 실제 결과는 ' + seen
        + (seen === '없음' ? '이에요.' : '예요.') + ' 전체 시험에서 누락 ' + first + '건, 다른 상품 노출 ' + second + '건이에요.';
    }
    case '18-01':
      return '최근 ' + n(run.plan.hot) + 'GB를 즉시 보관하면 월 ' + n(first) + '점이에요. '
        + (second ? '1분 안에 보여 줘야 하는 영수증 중 ' + n(second) + 'GB는 복원에 6시간이 걸려요.' : '1분 조회 약속을 지켜요.');
    case '04-06':
      return '갱신이 가장 몰릴 때 원본을 초당 ' + n(first) + '번 읽어요. '
        + (first > 240 ? '한도 240건/초를 ' + n(first - 240) + '건 넘겨요.' : '한도 240건/초 안에 들어요.')
        + (input.repeats === 1 ? ' 키마다 요청이 한 건이라 합치기를 켜도 계산 수는 같아요.' : '');
    case '02-06': {
      const { differences } = incident.simulate(input, run.plan, stage.probe).visual;
      const broken = differences.find(page => page.clippedExpected.length);
      if (broken) {
        const item = broken.rows.find(row => row.orderId === broken.clippedExpected[0]);
        return '조인 결과를 20행에서 잘라 ' + broken.page + '쪽의 ' + item.orderId + '번 주문은 상품 ' + item.shown
          + '/' + item.expected + '행만 나와요.';
      }
      return first ? '주문이 들어갈 쪽과 실제 출력이 어긋났어요. 페이지 계약 오류는 ' + first + '건이에요.'
        : '세 페이지에 주문과 상품을 빠짐없이 담았어요. 이 방식으로 총 ' + second + '행을 읽어요.';
    }
    default:
      return '';
  }
}
