import { practiceCases, practiceContext, originalConditions, plans, winningPlans, probeInitial } from '../src/practice-model.js';
import { recordedMac, replayRecordedMac } from '../src/practice-recorded.js';

const audit = {
  format: 'orbit-practice-audit/1',
  recordedMac: { ...recordedMac, outcome: replayRecordedMac() },
  cases: practiceCases.map(incident => ({
    id: incident.id, title: incident.title, brief: incident.brief, goal: incident.goal, formula: incident.formula,
    metrics: incident.metrics, controls: incident.fields, exploratoryControl: incident.probe ?? null,
    baseline: incident.base, savedProposal: incident.ai, defaultProbe: probeInitial(incident),
    conditions: incident.input.map((input, i) => ({
      kind: i < originalConditions ? 'original' : 'fresh',
      title: practiceContext(incident, i).title,
      brief: practiceContext(incident, i).brief,
      exploratoryControl: practiceContext(incident, i).probe ?? null,
      input,
      raw: incident.raw?.(input),
      sources: incident.sources(input),
      acceptedEvidence: incident.sources(input).flatMap(source => source.rows.filter(row => row.decisive).map(({ id, label, value }) => ({ id, label, value }))),
      best: winningPlans(incident, i),
      outcomes: plans(incident).map(plan => {
        const { score, metrics, visual } = incident.simulate(input, plan, probeInitial(incident));
        return { plan, score, metrics, pageDifferences: visual.differences };
      }),
    })),
  })),
};
process.stdout.write(JSON.stringify(audit, null, 2) + '\n');
