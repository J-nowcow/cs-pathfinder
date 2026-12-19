export const practiceCases = [];
const add = incident => practiceCases.push(incident);
const num = (key, label, min, max, step = 1) => ({ key, label, min, max, step });
const pick = (key, label, options) => ({ key, label, options });
const row = (id, label, value, decisive = false) => ({ id, label, value, decisive });
const source = (label, ...rows) => ({ label, rows });
const n = value => value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const mins = offset => {
  const minute = 720 + offset;
  return Math.floor(minute / 60) + ':' + String(minute % 60).padStart(2, '0');
};
const output = (score, metrics, visual) => ({ score, metrics, visual });
const sum = values => values.reduce((total, value) => total + value, 0);

add({
  id: '18-10', area: '행사 운영', title: '정오의 행사 트래픽',
  brief: '서버 2대가 대당 초당 100건을 처리해요. 정오부터 10분간 초당 700건이 들어와요.',
  goal: '행사 10분 동안 요청을 밀리지 않게 처리하고 추가 서버 사용량을 줄이세요.',
  input: [{ boot: 2 }, { boot: 5 }, { boot: 3 }, { boot: 4 }], formula: '1분마다 처리 용량만큼 대기열에서 요청을 꺼내요. 추가 서버 사용량은 켠 대수에 12:10까지의 분을 곱해요. 준비 시간도 포함해요.',
  fields: [num('start', '켜는 시각', -10, 5), num('count', '추가 서버 (대)', 0, 9)],
  draft: { start: 0, count: 0 }, base: { start: 0, count: 0 }, ai: { start: -5, count: 5 },
  baseline: '기존 2대로 운영', advice: '11시 55분부터 다섯 대를 늘려 행사 종료까지 유지한다',
  metrics: ['최대 대기 (건)', '12:10 대기 (건)', '추가 서버·분'],
  predict: '결과 예측 · 최대 대기 (건)',
  sources: ({ boot }) => [
    source('시작·준비 로그', row('boot', '11:40 시작 명령 → 요청 수신 가능', '11:' + (40 + boot) + ' · ' + boot + '분', true)),
    source('트래픽 예보', row('arrival', '11:59 → 12:00 → 12:10', '200 → 700 → 200건/초')),
    source('배포 점검표', row('check', '새 서버가 요청을 받을 때까지', boot + '분', true), row('cost', '추가 서버 과금', '시작 명령부터 12:10까지')),
  ],
  simulate: ({ boot }, { start, count }) => {
    let queued = 0;
    let peak = 0;
    const rows = [];
    for (let t = -5; t < 10; t++) {
      const arrival = t >= 0 ? 700 : 200;
      const capacity = 200 + (t >= start + boot ? count * 100 : 0);
      const served = Math.min(capacity * 60, queued + arrival * 60);
      queued += arrival * 60 - served;
      peak = Math.max(peak, queued);
      rows.push([mins(t), arrival, served / 60, queued]);
    }
    const cost = count * (10 - start);
    return output([peak, cost], [peak, queued, cost], { kind: 'server', rows });
  },
});

add({
  id: '09-04', area: '배포', title: '결제 실패 14건',
  brief: '결제 10,000건 중 14건이 실패했어요. 새 버전으로 처리한 건은 100건이에요.',
  goal: '새 버전 오류율이 2% 이상이면 0%로 복귀하세요. 그 아래면 1%에서 계속 관찰하세요.',
  input: [{ failed: 1 }, { failed: 2 }, { failed: 0 }, { failed: 3 }],
  formula: '새 버전의 실패 건수를 새 버전 요청 100건으로 나눠요. 이 비율과 기존 버전 비율이 다음 10,000건에도 그대로라는 가정으로 실패 건수를 예상해요.',
  fields: [pick('rollout', '새 버전 적용 범위', [[1, '1%에서 관찰'], [0, '확대 중단 · 0%로 복귀'], [50, '50%까지 확대']])],
  draft: { rollout: 50 }, base: { rollout: 1 }, ai: { rollout: 0 },
  baseline: '현재 1%에서 처리', advice: '새 모듈의 적용 범위를 더 넓히지 않는다',
  mapping: '원문은 적용 비율을 정하지 않았어요. 제안 열은 이 실전의 중단 절차인 0% 복귀로 계산해요. 현 1% 유지도 내 조치로 시험할 수 있어요.',
  metrics: ['새 버전 오류율 (%)', '다음 새 버전 요청 (건)', '다음 전체 실패 예상 (건)'],
  predict: '결과 예측 · 새 버전 오류율 (%)',
  sources: ({ failed }) => [
    source('시간대별 결제', row('total', '직전 5분 실패', '14 / 10,000')),
    source('버전별 처리 결과', row('new', '새 버전 실패', failed + ' / 100', true), row('old', '기존 버전 실패', (14 - failed) + ' / 9,900', true)),
    source('요청 지연 시간', row('p95', '응답 시간 95번째 백분위수', '280ms')),
  ],
  simulate: ({ failed }, { rollout }) => {
    const requests = rollout * 100;
    const projected = requests * failed / 100 + (10000 - requests) * (14 - failed) / 9900;
    return output([Number(rollout !== (failed >= 2 ? 0 : 1))], [failed, requests, Number(projected.toFixed(2))],
      { kind: 'rollout', rows: [['기존 버전', 9900, 14 - failed], ['새 버전', 100, failed], ['전체', 10000, 14]] });
  },
});

add({
  id: '05-01', area: '발송 운영', title: '아침 뉴스 발송 대기열',
  brief: '밀린 발송은 90,000건이에요. 초당 500건이 더 들어오고 작업자 한 명은 초당 100건을 처리해요.',
  goal: '5분 안에 대기열을 비우세요. 가능하면 현재 업체 한도를 유지하고 필요한 만큼만 투입하세요.',
  input: [{ limit: 1000 }, { limit: 700 }, { limit: 800 }, { limit: 799 }],
  formula: '초당 처리량은 작업자 처리량과 업체 한도 중 작은 값이에요. 60초마다 유입과 처리를 반영해 잔량을 계산해요.',
  fields: [num('workers', '작업자 (명)', 5, 10), pick('contract', '발송 한도', [[0, '현재 계약 유지'], [1, '승인된 상위 한도 적용']])],
  draft: { workers: 5, contract: 0 }, base: { workers: 5, contract: 0 }, ai: { workers: 8, contract: 0 },
  baseline: '5명 · 현재 계약', advice: '총 8명을 가동한다',
  metrics: ['초당 처리 용량 (건)', '5분 뒤 잔량 (건)', '작업자 (명)'],
  predict: '결과 예측 · 5분 뒤 잔량 (건)',
  sources: ({ limit }) => [
    source('발송 계정 계약서', row('quota', '현재 계정 한도', n(limit) + '건/초', true), row('upgrade', '즉시 적용 가능한 상위 한도', '1,200건/초')),
    source('대기열 기록', row('queue', '5명 가동 중 대기량', '90,000건에서 유지')),
    source('업체 부하 시험', row('limit', '작업자 10명 · 실제 수락', n(limit) + '건/초', true)),
  ],
  simulate: ({ limit }, { workers, contract }) => {
    const rate = Math.min(workers * 100, contract ? 1200 : limit);
    const points = Array.from({ length: 6 }, (_, t) => Math.max(0, 90000 + 60 * t * (500 - rate)));
    return output([points[5], contract, workers], [rate, points[5], workers], { kind: 'queue', points });
  },
});

function settle(fileAt, arrival, borrow) {
  const paymentSQL = borrow === 'early' || fileAt <= arrival && arrival < fileAt + 10
    ? Math.max(arrival, fileAt + 10) : arrival;
  const finish = borrow === 'file' && arrival < fileAt ? Math.max(fileAt, arrival + 8) + 10 : fileAt + 10;
  return { paymentSQL, payment: paymentSQL + 10 - arrival, finish };
}
add({
  id: '01-01', area: '결제와 정산', title: '결제와 정산이 만나는 시각',
  brief: '정산 8건과 결제 1건이 연결 8개를 함께 써요. 정산 SQL은 10ms, 결제 조회와 변환은 8ms와 2ms예요.',
  goal: '결제를 50ms 안에 마치고 마지막 정산을 가능한 빨리 끝내세요.',
  input: [{ fileAt: 5 }, { fileAt: 1170 }, { fileAt: 7 }, { fileAt: 31 }],
  formula: '결제는 0ms에 와요. 정산이 파일과 연결을 동시에 확보하면 SQL을 시작해요. 같은 시각에 빌리려 하면 정산이 먼저예요. 결제는 조회가 끝나면 연결을 돌려줘요.',
  fields: [pick('borrow', '정산이 연결을 빌리는 시점', [['early', '파일을 기다리기 전'], ['file', '파일이 도착한 뒤']])],
  probe: num('arrival', '자유 실험 · 결제 도착 (ms)', 0, 1500),
  draft: { borrow: 'early' }, base: { borrow: 'early' }, ai: { borrow: 'file' },
  baseline: '정산 시작 때 대여', advice: '정산 파일이 준비된 뒤에 연결을 빌린다.',
  metrics: ['결제 소요 (ms)', '마지막 정산 완료 시각 (ms)', '결제 연결 대기 (ms)'],
  predict: '결과 예측 · 결제 소요 (ms)',
  sources: ({ fileAt }) => [
    source('정산 파일 도착 기록', row('file', '외부 파일 수신', fileAt + 'ms', true)),
    source('연결 추적', row('pool', '정산이 연결 8개를 잡고 파일을 기다린 시간', fileAt + 'ms', true)),
    source('DB 상태', row('cpu', 'CPU 사용률', '17%'), row('locked', '잠금 대기', '없음')),
  ],
  simulate: ({ fileAt }, { borrow }, arrival = 0) => {
    const { paymentSQL, payment, finish } = settle(fileAt, arrival, borrow);
    return output([Math.max(0, payment - 50), finish], [payment, finish, paymentSQL - arrival],
      { kind: 'trace', rows: [['정산 SQL', finish - 10, finish], ['결제 대기', arrival, paymentSQL], ['결제 조회·변환', paymentSQL, paymentSQL + 10]] });
  },
});

add({
  id: '06-11', area: '요금 조회', title: '요금 조회의 응답 시한',
  brief: '조회 한 번에 최대 100ms가 필요해요. 다시 시도하기 전 80ms를 쉬고 응답을 준비하는 데 20ms가 걸려요.',
  goal: '상위 요청 시한 안에서 최대한 많은 시도 기회를 확보하세요.',
  input: [{ budget: 250 }, { budget: 300 }, { budget: 299 }, { budget: 301 }, { budget: 479 }, { budget: 480 }],
  formula: '최악 시간 = 시도 횟수 × 100ms + 시도 사이 대기 횟수 × 80ms + 응답 준비 20ms예요.',
  fields: [num('attempts', '허용할 최대 시도 (회)', 1, 3)],
  draft: { attempts: 3 }, base: { attempts: 3 }, ai: { attempts: 1 },
  baseline: '최대 3회 허용', advice: '이번엔 한 번만 시도한다.',
  metrics: ['최악 응답 시간 (ms)', '시한 초과 (ms)', '허용한 시도 (회)'],
  predict: '결과 예측 · 최악 응답 시간 (ms)',
  sources: ({ budget }) => [
    source('호출 헤더', row('budget', '지금부터 상위 요청 마감까지', budget + 'ms', true)),
    source('재시도 설정', row('policy', '현재 최대 시도', '3회 · 마지막 시도 뒤에는 대기 없음')),
    source('상위 요청 로그', row('deadline', '경과 30ms의 마감 시각', (budget + 30) + 'ms · 남은 ' + budget + 'ms', true)),
  ],
  simulate: ({ budget }, { attempts }) => {
    const total = 100 * attempts + 80 * (attempts - 1) + 20;
    const over = Math.max(0, total - budget);
    return output([over, -attempts], [total, over, attempts], { kind: 'budget', total, budget, attempts });
  },
});

add({
  id: '10-04', area: '분산 추적', title: '450ms에 뜨는 첫 화면',
  brief: '첫 화면은 450ms에 표시돼요. 공통 준비와 두 호출을 따로 재면 합계는 650ms예요.',
  goal: '호출 하나를 최대 100ms 줄여 화면을 앞당기세요. 화면이 같은 시각에 뜬다면 호출을 덜 줄이세요.',
  fresh: { title: '370ms에 뜨는 첫 화면', brief: '첫 화면은 370ms에 표시돼요. 공통 준비와 두 호출을 따로 재면 합계는 650ms예요.' },
  input: [{ inventory: 400, recommendations: 200 }, { inventory: 200, recommendations: 400 },
    { inventory: 320, recommendations: 280 }, { inventory: 280, recommendations: 320 }],
  formula: '두 호출이 50ms에 동시에 시작해요. 화면은 둘 중 더 늦은 호출의 완료 시각에 표시돼요.',
  fields: [pick('target', '개선할 호출', [['recommendations', '추천'], ['inventory', '재고']]), num('gain', '앞당길 시간 (ms)', 0, 100, 10)],
  draft: { target: 'recommendations', gain: 0 }, base: { target: 'recommendations', gain: 0 }, ai: { target: 'inventory', gain: 100 },
  baseline: '현재 추적', advice: '재고 조회를 100ms 줄인다.',
  metrics: ['화면 표시 (ms)', '추천 완료 (ms)', '재고 완료 (ms)'],
  predict: '결과 예측 · 화면 표시 (ms)',
  sources: ({ inventory, recommendations }) => [
    source('요청 추적 구간', row('span', '동시 시작 → 완료', '추천 50 → ' + (50 + recommendations) + 'ms · 재고 50 → ' + (50 + inventory) + 'ms', true)),
    source('첫 화면 집계', row('whole', '표시 시점 / 구간 합계', (50 + Math.max(inventory, recommendations)) + 'ms / 650ms')),
    source('마지막 완료 로그', row('last', '마지막 호출과 그 직전 호출의 종료 시각',
      (inventory > recommendations ? '재고' : '추천') + ' ' + (50 + Math.max(inventory, recommendations))
      + 'ms · ' + (inventory > recommendations ? '추천' : '재고') + ' ' + (50 + Math.min(inventory, recommendations)) + 'ms', true)),
  ],
  simulate: (input, { target, gain }) => {
    const end = key => 50 + input[key] - (target === key ? gain : 0);
    const recommendation = end('recommendations');
    const inventory = end('inventory');
    const total = Math.max(recommendation, inventory);
    return output([total, gain], [total, recommendation, inventory],
      { kind: 'trace', rows: [['공통 준비', 0, 50], ['추천', 50, recommendation], ['재고', 50, inventory]] });
  },
});

const normalizeCode = text => text.toUpperCase().replaceAll('-', '');
add({
  id: '14-08', area: '상품 검색', title: 'A-12와 A12를 검색하면',
  brief: '검색창에서 A-12와 A12를 입력해요. 번호로는 의도한 상품을 한 개만 찾고 이름으로는 단어 검색을 유지해야 해요.',
  fresh: { title: 'K-73과 K73을 검색하면',
    brief: '검색창에서 K-73과 K73을 입력해요. 번호로는 의도한 상품을 한 개만 찾고 이름으로는 단어 검색을 유지해야 해요.',
    probe: pick('probe', '먼저 볼 조회', [[0, 'K-73'], [1, 'K73'], [2, '상품명 ‘연두’'], [3, '상품명 ‘자주’']]) },
  goal: '원장의 번호와 이름 검색 사례를 검증해 누락과 엉뚱한 결과를 없애세요.',
  input: [{ alias: false }, { alias: true }, { alias: false, newer: true }, { alias: true, newer: true }],
  formula: '원장에 등록된 대표 번호를 색인해요. 원문 비교는 입력 그대로 일치시켜요. 기호 제거는 입력과 색인의 번호에서 하이픈을 없애요.',
  fields: [pick('operator', '번호 검색 처리', [['raw', '번호 원문 비교'], ['strip', '하이픈 제거 후 비교'], ['one', '중복 번호에서 첫 결과만 표시']])],
  probe: pick('probe', '먼저 볼 조회', [[0, 'A-12'], [1, 'A12'], [2, '상품명 ‘파랑’'], [3, '상품명 ‘노랑’']]),
  draft: { operator: 'one' }, base: { operator: 'one' }, ai: { operator: 'strip' },
  baseline: '변환된 번호에서 첫 결과만', advice: '검색어에서도 하이픈을 제거하고 번호를 비교한다',
  metrics: ['결과 누락 (건)', '다른 상품 노출 (건)', '정확히 맞은 조회 (건)'],
  predict: '결과 예측 · 다른 상품 노출 (건)',
  sources: ({ alias, newer }) => {
    const codes = newer ? ['K-73','K73','N54'] : ['A-12','A12','B32'];
    const ids = newer ? ['P31','P32','P33'] : ['P01','P02','P03'];
    return [
      source('상품 원장', row('ledger', codes[0] + ' / ' + codes[1] + '의 상품 ID',
        alias ? '둘 다 ' + ids[0] + ' · ' + codes[1] + ' 표기는 별칭' : ids[0] + ' / ' + ids[1] + ' · 각각 판매 중', true)),
      source('색인 기록', row('index', '현재 두 입력을 변환한 값', codes[1] + ' / ' + codes[1])),
      source('카탈로그 입력 규칙', row('registry', codes[1] + '의 사용', alias ? '공식 별칭 · 대표 번호의 상품을 조회' : '독립 번호 · 다른 상품을 조회', true)),
    ];
  },
  simulate: ({ alias, newer }, { operator }, probe = 0) => {
    const codes = newer ? ['K-73','K73','N54'] : ['A-12','A12','B32'];
    const ids = newer ? ['P31','P32','P33'] : ['P01','P02','P03'];
    const colors = newer ? ['연두', '자주'] : ['파랑', '노랑'];
    const catalog = [
      { id: ids[0], code: codes[0], words: colors[0] + ' 작은 컵' },
      { id: ids[alias ? 2 : 1], code: codes[alias ? 2 : 1], words: colors[1] + ' 작은 컵' },
    ];
    const tests = [[codes[0], ids[0]], [codes[1], ids[alias ? 0 : 1]], [colors[0], ids[0]], [colors[1], ids[alias ? 2 : 1]]];
    let misses = 0, extras = 0, exact = 0;
    const rows = tests.map(([query, expected], i) => {
      const hits = catalog.filter(item => i >= 2 ? item.words.split(' ').includes(query)
        : operator === 'raw' ? item.code === query : normalizeCode(item.code) === normalizeCode(query));
      const got = (operator === 'one' && i < 2 ? hits.slice(0, 1) : hits).map(item => item.id);
      misses += Number(!got.includes(expected));
      extras += got.filter(id => id !== expected).length;
      exact += Number(got.length === 1 && got[0] === expected);
      return [query, expected, got.join(', ') || '없음'];
    });
    return output([misses + extras], [misses, extras, exact], { kind: 'search', rows, probe });
  },
});

add({
  id: '18-01', area: '저장 운영', title: '영수증 보관 위치',
  brief: '영수증은 총 1,000GB예요. 바로 읽는 보관은 월 20점/GB, 복원에 6시간 걸리는 보관은 월 4점/GB예요.',
  goal: '발행 시점별 조회 약속을 지키면서 월 보관료를 줄이세요.',
  input: [{ hot: 100 }, { hot: 300 }, { hot: 200 }, { hot: 500 }],
  formula: '최근부터 고른 용량은 즉시 읽어요. 나머지는 6시간 후에 복원해요. 월 요금은 두 보관 비용의 합이고 이동 비용은 없어요.',
  fields: [num('hot', '즉시 보관할 최근 용량 (GB)', 0, 1000, 10)],
  probe: num('sample', '복원할 영수증 위치 (최근부터 GB)', 1, 1000),
  draft: { hot: 1000 }, base: { hot: 1000 }, ai: { hot: 300 },
  baseline: '전체 즉시 보관', advice: '최근 300GB를 일반 보관에 남기고 나머지 700GB를 장기 보관에 둔다.',
  metrics: ['월 보관료 (점)', '조회 약속 위반 (GB)', '선택한 영수증 복원 (분)'],
  predict: '결과 예측 · 월 보관료 (점)',
  sources: ({ hot }) => [
    source('조회 약속 원문', row('sla', '1분 안에 보여 줄 범위', '최근 ' + hot + 'GB · 나머지는 하루 이내', true)),
    source('보관 환경 설정', row('restore', '장기 보관에서 복원', '360분 · 이동 비용 없음')),
    source('월간 복원 점검표', row('test', '즉시 조회 의무가 있는 마지막 위치', '최근부터 ' + hot + 'GB 지점', true)),
  ],
  simulate: ({ hot: required }, { hot }, sample = 250) => {
    const cost = 20 * hot + 4 * (1000 - hot);
    const violation = Math.max(0, required - hot);
    const wait = sample <= hot ? 0 : 360;
    return output([violation, cost], [cost, violation, wait], { kind: 'storage', hot, required, sample, wait });
  },
});

add({
  id: '04-06', area: '캐시 갱신', title: '정각에 몰리는 운행표 갱신',
  brief: '운행표 갱신 때 원본 조회 요청 4,000건이 들어와요. 원본은 초당 240건까지 처리해요.',
  goal: '운행표를 900초 안에 갱신하세요. 원본 한도를 지키고 전체 계산과 너무 이른 갱신을 줄이세요.',
  input: [{ keys: 4000, repeats: 1 }, { keys: 200, repeats: 20 }, { keys: 800, repeats: 5 }, { keys: 250, repeats: 16 }],
  formula: '키마다 같은 수의 동시 요청이 들어와요. 양 끝을 포함하므로 범위에 1을 더한 만큼 1초 구간이 생겨요. 2초를 고르면 898·899·900초 세 구간에 키를 균등하게 나눠요. 요청 합치기는 같은 키의 동시 조회를 한 번으로 줄여요.',
  fields: [num('spread', '만료 시각을 나눌 범위 (초)', 0, 120), pick('merge', '같은 키 동시 조회', [[0, '각각 계산'], [1, '한 번만 계산']])],
  draft: { spread: 0, merge: 0 }, base: { spread: 0, merge: 0 }, ai: { spread: 120, merge: 0 },
  baseline: '900초 동시 만료 · 각각 계산', advice: '수명을 780~900초로 분산한다',
  metrics: ['최대 초당 계산 (건)', '전체 원본 계산 (건)', '가장 이른 갱신 시각 (초)'],
  predict: '결과 예측 · 최대 초당 계산 (건)',
  sources: ({ keys, repeats }) => [
    source('키별 만료 기록', row('keys', '서로 다른 키 / 키당 요청', n(keys) + '개 / ' + repeats + '건', true)),
    source('원본 부하 경보', row('burst', '900초 시점에 들어온 원본 요청', '4,000건')),
    source('동시 요청 표본', row('duplicate', '같은 키를 조회한 요청 수', repeats + '건 · 표본 내 모든 키에서 동일', true)),
  ],
  simulate: ({ keys, repeats }, { spread, merge }) => {
    const slots = spread + 1;
    const batch = Math.floor(keys / slots);
    const remainder = keys % slots;
    const values = Array.from({ length: slots }, (_, i) => (batch + Number(i < remainder)) * (merge ? 1 : repeats));
    const peak = Math.max(...values);
    const total = sum(values);
    return output([Math.max(0, peak - 240), total, spread], [peak, total, 900 - spread], { kind: 'buckets', values, from: 900 - spread });
  },
});

const orderSizes = ({ bulk, last }) => Array.from({ length: 48 }, (_, i) =>
  bulk ? [9, 8, 6, 2, 1, 4, 2][i % 7] : i === 47 && last ? last : 1);
add({
  id: '02-06', area: '주문 조회', title: '주문 20개가 들어갈 자리',
  brief: '한 고객의 주문 48건을 주문 번호순으로 보여 줘요. 한 페이지에는 주문을 최대 20건 담고 상품 행을 모두 함께 보여 줘요.',
  goal: '세 페이지에서 주문 48건과 상품 행을 빠짐없이 보여 주세요. 같은 결과라면 읽는 행을 줄이세요.',
  input: [{ bulk: true }, { bulk: false }, { last: 13 }, { last: 14 }],
  formula: '조인 뒤 제한은 펼친 상품 행을 20개씩 잘라요. 주문부터 제한하면 먼저 주문 키를 읽고 해당 상품 행을 읽어요. 읽기 비용은 결과로 읽은 행과 따로 읽은 주문 키의 합이에요. 페이지 계약 오류는 해당 쪽의 누락·잘림과 다른 쪽 주문을 더해요.',
  fields: [pick('mode', 'LIMIT / OFFSET 적용 단위', [['rows', '조인한 상품 행'], ['orders', '정렬한 주문']])],
  probe: pick('probe', '먼저 볼 페이지', [[0, '1쪽'], [1, '2쪽'], [2, '3쪽']]),
  draft: { mode: 'rows' }, base: { mode: 'rows' }, ai: { mode: 'orders' },
  baseline: '조인 뒤 20행씩', advice: '주문을 먼저 20개로 제한한다',
  metrics: ['주문·상품 계약 오류 (건)', '전체 읽기 (행)', '선택 페이지 주문 (건)'],
  predict: '결과 예측 · 선택 페이지 주문 (건)',
  sources: ({ bulk, last }) => [
    source('원장 행 분포', row('fanout', '주문 48건의 전체 상품 행 · 주문당 최소 1행',
      bulk ? '총 222행 · 주문 1·2·3번은 9 / 8 / 6행' : last ? '총 ' + (47 + last) + '행 · 1~47번은 1행씩, 48번은 ' + last + '행' : '총 48행 · 주문마다 1행', true)),
    source('목록 계약', row('contract', '페이지 크기', '주문 최대 20건 · 마지막 쪽은 최대 8건')),
    source('조회 표본', row('sample', '1~3쪽의 페이지 경계', bulk ? '1쪽 끝이 3번 주문 중간 · 2쪽은 3번부터 재등장'
      : last ? '1·2쪽 끝은 20·40번 · 3쪽에서 48번의 ' + Math.min(last, 13) + '/' + last + '행을 읽음'
        : '20/21번과 40/41번 경계 · 주문이 페이지에 걸치지 않음', true)),
  ],
  raw: input => orderSizes(input).map((itemRows, i) => ({ orderId: i + 1, itemRows })),
  simulate: (input, { mode }, probe = 0) => {
    const sizes = orderSizes(input);
    const flat = sizes.flatMap((count, i) => Array(count).fill(i + 1));
    let defects = 0, read = 0;
    const differences = [];
    const seen = new Set();
    const pages = [0, 1, 2].map(page => {
      const expected = sizes.slice(page * 20, (page + 1) * 20);
      const orderIds = expected.map((_, i) => page * 20 + i + 1);
      const results = mode === 'orders' ? orderIds.flatMap((id, i) => Array(expected[i]).fill(id)) : flat.slice(page * 20, (page + 1) * 20);
      const grouped = Map.groupBy(results, id => id);
      read += results.length + (mode === 'orders' ? orderIds.length : 0);
      const missing = orderIds.filter(id => !grouped.has(id));
      const clipped = [...grouped].filter(([id, rows]) => rows.length < sizes[id - 1]).map(([id]) => id);
      const clippedExpected = clipped.filter(id => orderIds.includes(id));
      const outside = [...grouped.keys()].filter(id => !orderIds.includes(id));
      const duplicates = [...grouped.keys()].filter(id => seen.has(id));
      for (const id of grouped.keys()) seen.add(id);
      defects += missing.length + clippedExpected.length + outside.length;
      differences.push({ page: page + 1, missing, clipped, clippedExpected, outside, duplicates,
        rows: [...grouped].map(([id, rows]) => ({ orderId: id, shown: rows.length, expected: sizes[id - 1] })) });
      return [...grouped].map(([id, rows]) => [id, rows.length, sizes[id - 1]]);
    });
    return output([defects, read], [defects, read, pages[probe].length],
      { kind: 'orders', rows: pages[probe], probe, counts: pages.map(page => page.length), differences });
  },
});

export const practiceById = Object.fromEntries(practiceCases.map(incident => [incident.id, incident]));
export const originalConditions = 2;
export const practiceContext = (incident, condition) => condition >= originalConditions && incident.fresh
  ? { ...incident, ...incident.fresh } : incident;
export const probeInitial = incident => incident.id === '18-01' ? 250 : 0;
export const fieldValues = field => field.options?.map(([value]) => value)
  ?? Array.from({ length: 1 + (field.max - field.min) / field.step }, (_, i) => field.min + i * field.step);
export const validPlan = (incident, plan) => plan !== null && typeof plan === 'object' && !Array.isArray(plan)
  && Object.keys(plan).length === incident.fields.length
  && incident.fields.every(field => Object.hasOwn(plan, field.key) && fieldValues(field).includes(plan[field.key]));
export function plans(incident) {
  return incident.fields.reduce((choices, field) => choices.flatMap(choice =>
    fieldValues(field).map(value => ({ ...choice, [field.key]: value }))), [{}]);
}
export function compareScore(a, b) {
  return a.reduce((difference, value, i) => difference || value - b[i], 0);
}
export function winningPlans(incident, condition) {
  const inputs = incident.input[condition];
  let best = null;
  let winners = [];
  for (const plan of plans(incident)) {
    const result = incident.simulate(inputs, plan, probeInitial(incident));
    const difference = best ? compareScore(result.score, best) : -1;
    if (difference < 0) {
      best = result.score;
      winners = [];
    }
    if (difference <= 0) winners.push(plan);
  }
  return { score: best, plans: winners };
}
export function calculateRun(incident, condition, plan, probe = probeInitial(incident)) {
  const input = incident.input[condition];
  return {
    base: incident.simulate(input, incident.base, probe),
    mine: incident.simulate(input, plan, probe),
    ai: incident.simulate(input, incident.ai, probe),
  };
}
export function gradePractice(incident, stage) {
  const inputs = incident.input[stage.condition];
  const result = incident.simulate(inputs, stage.plan, probeInitial(incident));
  const best = winningPlans(incident, stage.condition);
  const evidence = incident.sources(inputs).flatMap(source => source.rows).some(row =>
    row.decisive && stage.marked === row.id && stage.opened.includes(row.id));
  return { action: compareScore(result.score, best.score) === 0, evidence };
}
export function planLabel(incident, plan) {
  return incident.fields.map(field => field.key === 'start' ? mins(plan.start)
    : field.options?.find(([value]) => value === plan[field.key])?.[1] ?? field.label + ' ' + n(plan[field.key])).join(' · ');
}
export const numberText = n;
export const clockText = mins;
