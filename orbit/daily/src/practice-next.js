import { gradePractice, originalConditions } from './practice-model.js';

export const gradeRun = (incident, stage, run) => gradePractice(incident, { ...run, condition: stage.condition });
export const confirmedRun = (incident, stage) => stage.completion?.run ?? stage.runs.findLast(run => {
  const { action, evidence } = gradeRun(incident, stage, run);
  return action && evidence;
});
export const postHelpRun = stage => stage.afterHelp ?? (stage.first?.hadAI === true ? stage.first
  : stage.runs.length < 100 ? stage.runs.find(run => run.hadAI === true) : undefined);
export const samePlan = (incident, a, b) => incident.fields.every(({ key }) => a[key] === b[key]);

const nextCheck = {
  '18-10': '시작 시각과 준비 시간을 더해 실제로 서버가 준비되는 시각을 확인하세요.',
  '09-04': '새 버전에 도착한 요청만 골라 실패 비율을 확인하세요.',
  '05-01': '5분 안에 대기열을 비우는 데 필요한 초당 처리량을 확인하세요.',
  '01-01': '파일 도착을 기다리는 동안 어느 작업이 연결을 잡는지 확인하세요.',
  '06-11': '마지막 시도의 응답 시각을 남은 시간과 비교하세요.',
  '10-04': '두 호출 중 어느 응답이 마지막에 도착하는지 확인하세요.',
  '14-08': '검색 결과의 상품 ID를 원장에 적힌 ID와 대조하세요.',
  '18-01': '1분 안에 조회해야 하는 범위와 복원에 걸리는 시간을 확인하세요.',
  '04-06': '갱신이 가장 몰리는 1초에 원본을 몇 번 읽는지 확인하세요.',
  '02-06': '페이지 경계에서 한 주문의 상품 행이 빠지는지 확인하세요.',
};

export const evidenceHint = incident => nextCheck[incident.id];

export function nextPractice({ incident, stage, record, seen, related }) {
  const run = stage.runs.at(-1);
  if (!run) return null;
  const grade = gradeRun(incident, stage, run);
  const check = nextCheck[incident.id];
  if (!grade.evidence) {
    return { action: 'evidence', why: (run.marked ? '표시한 항목만으로는 이 결과를 판단하기 어려워요. '
      : '이번 실행에는 표시한 근거가 없어요. ') + check };
  }
  if (!grade.action) {
    const over = incident.id === '06-11' ? incident.simulate(incident.input[stage.condition], run.plan).metrics[1] : 0;
    return { action: 'adjust', why: (over ? '시한을 ' + over + 'ms 넘겼어요. ' : '이번 실행 결과가 목표와 달라요. ')
      + '같은 조건에서 ' + check };
  }
  const firstBefore = stage.first?.hadAI === false ? stage.first : null;
  const before = stage.beforeHelp?.edited ? stage.beforeHelp : firstBefore;
  const after = postHelpRun(stage);
  const changed = before && after && !samePlan(incident, before.plan, after.plan);
  const firstGrade = stage.first && gradeRun(incident, stage, stage.first);
  const lateEvidence = firstGrade && !firstGrade.evidence && stage.first.marked !== run.marked;
  const firstOverrun = incident.id === '06-11' && stage.first
    ? incident.simulate(incident.input[stage.condition], stage.first.plan).metrics[1] : 0;
  const sameTransfer = record.prior?.mode === 'new' && samePlan(incident, record.prior.plan, run.plan);
  const unseen = incident.input.some((_, i) => i >= originalConditions && !seen.has(i));
  const alternate = !record.prior && record.stages.length === 1;
  const canTestIndependently = unseen || alternate && !seen.has((stage.condition + 1) % originalConditions);
  if (canTestIndependently) {
    const action = alternate && !seen.has((stage.condition + 1) % originalConditions) ? 'retry' : 'fresh';
    const beforeLabel = stage.firstAI?.kind === 'pasted' ? '붙여 넣은 조치를 검산하기 전' : 'AI 제안을 열기 전';
    if (changed) return { action, why: beforeLabel + ' 입력과 이후 첫 실행의 조치가 달라요. 새 조건에서 ' + check };
    if (firstGrade && !firstGrade.action) return { action, why: (firstOverrun
      ? '첫 실행은 시한을 ' + firstOverrun + 'ms 넘겼어요. ' : '첫 실행 뒤 조치를 고쳤어요. ') + '새 조건에서 ' + check };
    if (lateEvidence) return { action, why: '첫 실행 뒤에 근거를 표시했어요. 새 조건에서는 실행 전에 ' + check };
    if (after && !firstBefore) return { action, why: beforeLabel + ' 실행은 기록에 없어요. 새 조건에서 ' + check };
    if (run.hadHint === true && run.hadAI !== true) return { action, why: '이 회차에서 힌트를 열었어요. 새 조건에서 ' + check };
    if (stage.exposed || run.hadAI === true) return { action, why: '이 조건에서는 참고할 조치를 열어 본 기록이 있어요. 새 조건에서 ' + check };
    if (sameTransfer) return { action, why: '다른 조건에서도 지난 조치가 목표를 맞혔어요. 새 조건에서 ' + check };
    return { action, why: '이번 조치와 근거를 확인했어요. 새 조건에서 ' + check };
  }
  if (related) {
    const independent = record.prior?.mode !== 'repeat' && record.prior?.mode !== 'known'
      && !stage.exposed && run.hadAI === false && run.hadHint !== true;
    const reason = sameTransfer ? '다른 조건에서도 지난 조치가 목표를 맞혔어요.'
      : lateEvidence ? '첫 실행 뒤에 근거를 표시했어요.'
        : independent ? '이 조건에서 근거를 표시하고 목표를 맞혔어요.'
          : '이 사건의 모든 조건을 열었어요.';
    return { action: 'related', why: reason + ' 연결된 사건에서 자료부터 확인해 보세요.' };
  }
  return { action: 'again', why: '이 사건의 모든 조건을 열었어요. 같은 조건에서 근거를 다시 골라 보세요.' };
}
