import { externalQuestion, parseExternalReply } from './practice-external-model.js';
import { numberText, planLabel } from './practice-model.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const button = (action, title, attr = '') =>
  '<button type="button" data-ext="' + action + '" ' + attr + '>' + esc(title) + '</button>';
const invalid = {
  empty: '다른 AI의 답을 붙여 넣으세요. 답은 4,000자까지 확인해요.',
  format: 'JSON 객체 하나가 필요해요. 앞뒤 설명을 지우고 질문에 나온 표식과 키를 그대로 쓰세요.',
  stale: '지금 보이는 질문의 표식과 달라요. 이 질문으로 받은 답을 붙여 넣으세요.',
  source: '이미 넣은 자료는 요청할 수 없어요. 조치 없이, 아직 넣지 않은 자료 제목 하나를 정확히 써 주세요.',
  plan: '조치 이름과 값이 허용 범위와 달라요. 빠진 조치 항목과 숫자·문자 구분을 확인하세요.',
  expected: '예상 항목은 질문에 나온 단위까지 그대로 쓰고 값에는 0 이상의 숫자만 넣으세요. 예상을 빼도 돼요.',
};

export function createExternalTool(main, onView) {
  let session;
  const root = () => main.querySelector('#px-external');
  const get = query => root()?.querySelector(query);
  const laneTitle = lane => lane === 'bare' ? '자료 없이 받은 답' : '자료를 넣어 받은 답';
  const lane = () => session.selected.length ? 'shared' : 'bare';
  const currentQuestion = () => externalQuestion(session.incident, session.stage.condition, session.selected);
  const focus = selector => get(selector)?.focus({ preventScroll: true });

  function configure(incident, record, stage) {
    const key = record.id + ':' + record.stages.length + ':' + stage.condition;
    if (session?.key !== key) {
      session = { key, open: false, selected: [], input: '', slots: {}, message: '', result: null };
    }
    const mine = stage.runs.at(-1);
    if (session.mine !== mine) session.result = null;
    Object.assign(session, { incident, stage, mine });
  }

  function available(name, question) {
    const stored = session.slots[name];
    if (!stored?.plan || name === 'shared' && session.selected.length && question.tag !== stored.tag) return null;
    return stored;
  }

  function laneSummary(name, question) {
    const answer = session.slots[name];
    if (!answer) return '';
    const outdated = name === 'shared' && session.selected.length && question.tag !== answer.tag;
    const what = answer.request ? '요청한 자료 · ' + answer.request : planLabel(session.incident, answer.plan);
    return '<li><strong>' + laneTitle(name) + '</strong><p>' + esc(answer.source || '현장 자료 0건')
      + '</p><p>' + esc(what) + '</p>'
      + (answer.request && !question.selected.includes(answer.request)
        ? button('requested-source', '요청한 자료 넣기', 'data-ext-lane="' + name + '"') : '')
      + (answer.prediction === undefined ? '' : '<p>붙여 넣은 예상 · ' + esc(session.incident.metrics[0]) + ' ' + numberText(answer.prediction) + '</p>')
      + (outdated ? '<p>앞서 고른 자료의 답이에요. 같은 자료를 고르면 다시 검산할 수 있어요.</p>' : '') + '</li>';
  }

  function results() {
    if (!session.result) return '';
    const { columns, hadMine } = session.result;
    const received = columns.filter(column => column.source !== '');
    const other = columns.find(column => column.title === laneTitle('bare'));
    const shared = received.find(column => column.title === laneTitle('shared'));
    const changed = other && shared && session.incident.fields.some(field => other.plan[field.key] !== shared.plan[field.key]);
    return '<div id="px-ext-result" tabindex="-1"><h3>같은 현장에서 검산한 결과</h3>'
      + (hadMine ? '' : '<p>내 실행 기록이 생기면 이 결과와 나란히 볼 수 있어요.</p>')
      + (other && shared ? '<p>' + (changed ? '두 질문에 서로 다른 조치가 돌아왔어요.'
        : '두 질문에 같은 조치가 돌아왔어요.') + '</p>' : '')
      + '<div class="px-ext-table" role="region" aria-label="같은 현장 비교표" tabindex="0"><table><thead><tr><th scope="col">검산 항목</th>'
      + columns.map(column => '<th scope="col">' + esc(column.title).replace(' 받은 답', '') + '<span>' + esc(column.source) + '</span></th>').join('')
      + '</tr></thead><tbody><tr><th scope="row">조치</th>'
      + columns.map(column => '<td>' + esc(planLabel(session.incident, column.plan)) + '</td>').join('') + '</tr>'
      + session.incident.metrics.map((metric, index) => '<tr><th scope="row">' + esc(metric) + '</th>'
        + columns.map(column => '<td>' + numberText(column.metrics[index]) + '</td>').join('') + '</tr>').join('')
      + '</tbody></table></div></div>';
  }

  function content() {
    const question = currentQuestion();
    const summaries = ['bare', 'shared'].map(name => laneSummary(name, question)).join('');
    const runAvailable = ['bare', 'shared'].some(name => available(name, question));
    return '<div class="px-ext-head"><div><h2 id="px-ext-title" tabindex="-1">다른 AI와 풀기</h2>'
      + '<p>평소 쓰는 AI에 고른 자료만 주고 받은 조치를 이 현장에서 내 조치와 나란히 검산해요.</p></div>'
      + button('close', '접기', 'aria-label="다른 AI와 풀기 접기"') + '</div>'
      + '<fieldset class="px-ext-sources"><legend>질문에 넣을 자료</legend>'
      + question.sources.map((source, index) => '<label><input type="checkbox" data-ext-source="' + index + '"'
        + (session.selected.includes(index) ? ' checked' : '') + '> ' + esc(source.label) + '</label>').join('')
      + '</fieldset><div class="px-ext-fields"><div><label for="px-ext-question">복사할 질문 · 자료 '
      + session.selected.length + '건</label><textarea id="px-ext-question" rows="5" readonly spellcheck="false">'
      + esc(question.prompt) + '</textarea>' + button('copy', '질문 복사')
      + '<p class="px-ext-note">Orbit은 질문을 보내지 않아요. 복사가 막히면 질문 칸에서 직접 복사하세요.</p></div>'
      + '<div><label for="px-ext-reply">이 질문에 받은 답</label>'
      + '<textarea id="px-ext-reply" rows="5" maxlength="4000" spellcheck="false" placeholder="AI가 준 JSON 객체 한 개를 붙여 넣으세요.">'
      + esc(session.input) + '</textarea><div class="px-ext-buttons">' + button('validate', '붙여 넣은 답 확인')
      + button('clear', '답 지우기') + '</div></div></div>'
      + '<p class="px-ext-status" id="px-ext-status" role="status">' + esc(session.message) + '</p>'
      + (summaries ? '<ul class="px-ext-lanes">' + summaries + '</ul>' : '')
      + (runAvailable ? button('run', '붙여 넣은 조치 검산', 'class="px-primary"') : '')
      + results()
      + '<details class="px-ext-note"><summary>질문의 표식과 기록</summary><p>공개 문구가 같으면 표식도 같아요. 같은 문구로 받은 답이 어느 회차에서 왔는지는 확인할 수 없어요. 붙여 넣은 답은 이 화면에서만 사용해요.</p></details>';
  }

  function markup() {
    return session?.open
      ? '<section class="px-external" id="px-external" aria-labelledby="px-ext-title">' + content() + '</section>' : '';
  }

  function redraw() { if (root()) root().innerHTML = content(); }

  function toggle() {
    if (!session) return false;
    session.open = !session.open;
    return session.open;
  }

  function reset() { session = undefined; }

  main.addEventListener('input', event => {
    if (!session?.open || event.target.id !== 'px-ext-reply') return;
    session.input = event.target.value;
    if (session.result) {
      session.result = null;
      get('#px-ext-result')?.remove();
    }
    const run = get('[data-ext="run"]');
    if (run) run.disabled = Boolean(session.input.trim());
  });

  main.addEventListener('change', event => {
    if (!session?.open || !event.target.matches('[data-ext-source]')) return;
    const selector = '[data-ext-source="' + event.target.dataset.extSource + '"]';
    session.selected = [...root().querySelectorAll('[data-ext-source]:checked')].map(node => Number(node.dataset.extSource));
    session.input = '';
    session.result = null;
    session.message = '질문에 넣을 자료를 바꿨어요. 새 문구를 복사해 주세요.';
    redraw();
    focus(selector);
  });

  main.addEventListener('click', async event => {
    const control = event.target.closest('[data-ext]');
    if (!control || !session?.open || !root()?.contains(control)) return;
    const action = control.dataset.ext;
    if (action === 'close') {
      toggle();
      root().remove();
      const entry = main.querySelector('[data-px="external-ai"]');
      entry.setAttribute('aria-expanded', 'false');
      entry.focus();
      return;
    }
    if (action === 'copy') {
      const started = session;
      const question = currentQuestion();
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(question.prompt);
          copied = true;
        }
      } catch { /* The visible question can still be selected manually. */ }
      if (session !== started || !root() || question.tag !== currentQuestion().tag) return;
      const status = copied ? '질문을 복사했어요. 쓰던 AI에 직접 붙여 넣으세요.' : '자동 복사를 할 수 없어 질문을 선택했어요. 직접 복사하세요.';
      session.message = status;
      get('#px-ext-status').textContent = status;
      if (!copied) {
        const field = get('#px-ext-question');
        field.focus();
        field.setSelectionRange(0, field.value.length);
      }
      return;
    }
    if (action === 'requested-source') {
      const title = session.slots[control.dataset.extLane]?.request;
      const index = currentQuestion().sources.findIndex(source => source.label === title);
      const input = get('[data-ext-source="' + index + '"]');
      if (input && !input.checked) input.click();
      return;
    }
    if (action === 'clear') {
      session.input = '';
      delete session.slots[lane()];
      session.result = null;
      session.message = '이 질문의 답을 지웠어요.';
      redraw();
      focus('#px-ext-reply');
      return;
    }
    const question = currentQuestion();
    if (action === 'validate') {
      const reply = parseExternalReply(session.incident, question, session.input);
      if (reply.error) {
        delete session.slots[lane()];
        session.message = invalid[reply.error];
      } else {
        session.slots[lane()] = { ...reply, tag: question.tag, source: question.selected.join(' · ') };
        session.input = '';
        session.message = reply.request ? '추가 자료 요청을 확인했어요.' : '조치를 확인했어요. 검산을 누르면 이 현장에서 시험해요.';
      }
      session.result = null;
      redraw();
      focus(reply.error ? '#px-ext-reply' : '[data-ext="' + (reply.request ? 'requested-source' : 'run') + '"]');
      return;
    }
    if (action === 'run' && !session.input.trim()) {
      const { incident, stage } = session;
      const mine = stage.runs.at(-1);
      const probe = mine?.probe ?? stage.probe;
      const columns = ['bare', 'shared'].flatMap(name => {
        const proposal = available(name, question);
        if (!proposal) return [];
        return [{ ...proposal, title: laneTitle(name),
          metrics: incident.simulate(incident.input[stage.condition], proposal.plan, probe).metrics }];
      });
      if (!columns.length) return;
      if (mine) columns.unshift({ title: '내 마지막 실행', source: '', plan: mine.plan, metrics: mine.metrics.mine });
      session.result = { columns, hadMine: Boolean(mine) };
      session.message = '';
      redraw();
      onView();
      focus('#px-ext-result');
      get('#px-ext-result').scrollIntoView({ block: 'nearest' });
    }
  });

  return { configure, markup, toggle, reset, open: () => Boolean(session?.open) };
}
