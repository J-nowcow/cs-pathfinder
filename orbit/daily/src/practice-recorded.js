import { clockText, practiceById } from './practice-model.js';

// A captured Apple Foundation Models reply. Keep the original wording and
// structured action together so offline review reproduces the same experiment.
export const recordedMac = {
  source: '2026-12-20 · 이 Mac의 Apple 기기 내 모델 · 당시 기동 로그 2분',
  reply: '정오부터 10분간 요청이 700건/분으로 들어오고, 서버 2대가 100건/분씩 처리하므로 200건/분 처리 가능합니다. 추가 서버 1대를 켜서 1분마다 200건을 처리하고 대기열에서 요청을 꺼내면 밀리지 않습니다.',
  context: { boot: 2, opened: '11:42 · 2분' },
  plan: { start: 1, count: 1 },
};

export function replayRecordedMac() {
  const { context, plan } = recordedMac;
  const result = practiceById['18-10'].simulate(context, plan);
  const firstMinutes = plan.start + context.boot;
  return {
    ready: clockText(firstMinutes), before: { minutes: firstMinutes, perSecond: 500 },
    after: { minutes: 10 - firstMinutes, perSecond: 500 - plan.count * 100 },
    queued: result.metrics[1],
  };
}
