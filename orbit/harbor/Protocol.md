# Orbit Lab v1 · 검산 규격

파일은 {format:"orbit-lab/1", input, arrivals, view:{side:"A"|"B", id, time}, hashes:{input, A, B}} 형태의 JSON입니다. B가 없으면 input.B와 hashes.B는 null입니다. 결과 시각은 모두 정수 ms입니다.

```json
{
  "transit":320,
  "flows":[{"name":"공연 알림","count":3,"start":0,"interval":5,"deadline":100}],
  "A":{
    "project":{"version":1,"title":"한 칸","nodes":[{"id":"sms","type":"worker","name":"발송소"}],"edges":[]},
    "routes":[{"from":"sms","via":"","to":"sms"}],
    "services":[{"id":"sms","slots":1,"ms":10,"limit":1}],
    "pause":null,
    "omit":null
  },
  "B":null
}
```

- 위 예시는 input입니다. 같은 순서로 flows와 routes를 짝짓습니다. 요청표 arrivals는 흐름 순서, 흐름 안에서 번호 순서입니다. 첫 행은 {"id":"F1-0001","flow":0,"at":0,"due":100}입니다. at = start + (번호−1) × interval, due = at + deadline. omit은 제외할 요청 ID 또는 null입니다.
- 출발지·경유지(빈 문자열이면 생략)·도착지를 잇는 각 구간은 방향 연결 수가 가장 적은 경로입니다. 동률이면 연결 등록 순서로 너비 우선 탐색합니다. 경유지는 한 번만 처리합니다. 출발과 도착이 같고 경유가 없으면 한 곳에서 처리합니다. 경로가 없으면 도착표의 at 시각에 즉시 unreachable입니다. 연결 하나당 이동 시간은 공통 transit 값(1~60,000ms, 기본 320ms)입니다. 도로 길이와 재생 속도는 계산에 영향을 주지 않습니다.
- 서비스마다 처리 칸 slots개와 대기 자리 limit개가 있습니다. 한 건이 한 칸을 ms 동안 씁니다. 동률이면 처리 완료 → 기한 만료 → 중단 해제 및 기존 대기 순서대로 배정 → 새 도착(다른 곳에서 이동한 요청 포함)입니다. 각 단계 안에서는 요청표 행 순서입니다. 빈 칸이 없으면 대기합니다. 대기 자리도 없으면 즉시 rejected입니다.
- due와 같은 시각에 최종 처리 완료 시 done입니다. 그 밖에는 due에 대기·이동·진행 중인 작업까지 즉시 중단하고 timeout으로 기록합니다. 점유한 칸과 대기 자리를 반납합니다.
- pause가 {"id":"sms","start":5,"end":15}이면 [5,15) 동안 해당 서비스에서 새 처리를 시작할 수 없습니다. 진행 중인 작업도 남은 시간 그대로 멈추고 칸을 유지합니다. 5에 완료한 작업은 영향이 없습니다. 중단 중에도 대기 한도를 적용합니다.
- 위 입력은 세 건 모두 done입니다. 시작은 0·10·20, 완료는 10·20·30, 대기는 0·5·10입니다. 전체 실행 결과의 p95는 완료한 요청의 (마지막 완료−at)를 오름차순 정렬한 뒤 올림(0.95 × 완료 수)번째 값입니다. 완료가 없으면 null입니다. 기한 내 완료율의 분모는 실제로 투입한 전체 요청 수입니다.

## CLI 출력

Node.js 22.23.2, npm ci 후 실행합니다.

```sh
npm run --silent replay -- examples/Concert.orbit.json
npm run --silent replay -- examples/Concert.orbit.json --trace F2-0001
npm run --silent replay -- examples/Concert.orbit.json --json > result.json
npm run --silent replay -- input.json --create > new.orbit.json
```

- 기본 출력은 검증 결과와 A/B별 totals, flows, end입니다. --json은 전체 traces를 포함합니다. --trace는 양쪽에서 해당 요청 한 건만 출력합니다. --create는 위 예시 형태의 입력에서 새 파일을 만듭니다. 새 파일의 비교값을 계산하므로 기존 파일 검증에는 쓰지 마세요. 종료 코드 0은 성공, 1은 읽기·입력·검증 실패, 2는 명령 문법 오류입니다.
- traces는 arrivals와 같은 순서입니다. outcome은 최종 상태입니다. end는 끝난 시각입니다. 제외한 행은 omitted로 표시하고 end=at로 둡니다. 실제 투입과 통계에서 뺍니다. visits는 방문 순서입니다. enter는 서비스 도착, start는 처리 시작(시작하지 못하면 null), end는 그곳의 처리·대기 종료 시각입니다. 이동 중 만료되면 마지막 방문 end보다 요청 end가 늦을 수 있습니다.
- ahead와 busy는 도착 직전 줄에 있던 수와 점유한 칸 수입니다. tail은 그때의 대기 맨 뒤 ID입니다. releasedBy는 대기 후 시작할 때 자리를 내준 요청 ID입니다. 동시 반환 시 도착표 순서로 완료한 건부터, 이어 만료한 건 순으로 대기자에 배정합니다. 중단 해제로 시작하면 연결된 반환 ID가 없을 수 있습니다. stopped는 도착 당시 중단 여부, paused는 처리 중 멈춘 시간(ms)입니다.
- hashes.input은 {format,input,arrivals}의 객체 키를 재귀적으로 UTF-16 순서로 정렬한 뒤 공백 없이 JSON.stringify한 UTF-8의 SHA-256입니다. hashes.A/B는 해당 결과 객체를 엔진 출력 순서 그대로 JSON.stringify한 UTF-8의 SHA-256입니다. 재생 위치는 별도로 범위를 검사합니다. 해시는 재현 비교용입니다. 파일 제작자를 인증하지 않습니다.

## 단일 실행본과 시간별 검산

단일 실행본과 실험 파일이 있는 폴더에서는 Node.js 22만 있으면 됩니다. 소스에서 직접 빌드했다면 실행본은 dist, 실험은 examples, 검산 자료는 tests에 있습니다.

```sh
node orbit-replay.mjs Concert.orbit.json --trace F2-0001
node orbit-replay.mjs Concert.orbit.json --at 3330
node orbit-replay.mjs collision.orbit.json --scan B pay 1 5
node orbit-replay.mjs conformance-v1.json --suite
```

- `--at MS`는 같은 정수 시각의 A/B를 출력합니다. 범위는 0부터 두 설계 중 늦게 끝난 시각까지입니다. pools에 서비스별 busy(점유), queue(순수 대기), slots(동시 처리 수), stopped(중단)를 넣습니다. moving, working, waiting, done, failed, unreachable은 각각 이동, 점유, 대기, 완료, 거절과 만료의 합, 경로 없음입니다. 아직 출발하지 않은 요청과 제외한 요청은 세지 않습니다. failure는 파일에서 선택한 ID가 해당 시각에 서비스에서 거절되거나 기한을 넘긴 경우에만 표시합니다. dots는 표시용 표본입니다.
- `--scan SIDE SERVICE LOW HIGH`는 검증한 파일에서 A 또는 B의 한 서비스 ID를 골라 건당 시간을 바꿉니다. 1~60,000ms 안의 연속한 정수 최소 2개, 최대 201개입니다. 전체 예상 단계 상한 1,200,000도 적용합니다. 한 값의 예상 단계는 각 흐름의 요청 수에 방문할 서비스 수(최소 1)를 곱한 뒤 합한 값입니다. 제외 요청도 예산에 포함합니다. 스캔은 한 값씩 전부 실행합니다. 건당 처리 시간 외에는 입력을 고정합니다.
- samples의 stats는 각 값에서의 통계입니다. ranges는 거절 또는 기한 초과가 한 건이라도 있었던 정수 구간입니다. 양 끝을 포함합니다. 경로 없음은 별도 집계입니다. 첫 표본의 impact는 null입니다. 이후에는 직전 값을 A, 현재 값을 B로 둡니다. 최종 상태가 달라진 건 중 가장 이른 실패 시각을 고릅니다. 동률은 도착표 순서입니다. 상태가 전부 같으면 종료 시각이 달라진 건 중 먼저 끝난 시각을 고릅니다. 이마저 같으면 첫 도착을 표시합니다. 투입이 없으면 empty로 표시합니다.
- `--suite`는 독립적으로 계산한 입력과 기대값 배열을 읽습니다. 각 원소는 name, input, expected를 갖습니다. expected.A와 expected.B에 명시된 필드만 재귀 비교합니다. traces에서는 omitted만 뺍니다. 배열의 길이와 순서, null도 비교합니다. 첫 불일치에서 케이스·필드·차이를 출력하고 코드 1로 종료합니다. 1~500세트, 입력 요청 합계 30,000건, UTF-8 파일 2,000,000바이트를 상한으로 둡니다.

`node orbit-replay.mjs --help` 또는 `-h`로 실행 예시를 볼 수 있습니다. 도움말은 입력 파일 없이 코드 0으로 끝납니다. 타임라인에서 처리 시간은 start부터 end까지의 길이에서 paused를 뺀 값입니다. 중단 전 처리, 중단, 재개 후 처리를 별도 구간으로 표시합니다.
