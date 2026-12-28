import { changeState, gitPointers, homeQuestions, searchProject } from './model.js';

const size = value => value === 'before' ? '10 MB' : value === 'after' ? '50 MB' : '없음';
const commands = ['before', 'after'].map(version => searchProject(version).command);

export function pageRequestSummary(saved) {
  const observed = saved.result === 'cache'
    ? '두 번째에는 기기에 보관한 응답을 다시 썼어요.'
    : '처음 열었을 때 서버 응답을 받아 기기에 보관했어요.';
  return observed + ' 서버 요청은 ' + saved.requests + '회였어요.';
}

function pageRequestReview(saved) {
  const device = '기기에 보관한 응답';
  const server = '서버에서 받은 응답';
  return {
    context: pageRequestSummary(saved),
    scenario: saved.result === 'cache' ? '같은 페이지를 세 번째로 열면 어떤 응답을 쓸까요?'
      : '같은 페이지를 두 번째로 열면 어떤 응답을 쓸까요?',
    switchLabel: '다시 열기 전에 보관 기한 끝내기',
    choices: [device, server],
    action: '다시 열고 확인',
    run(expire) {
      const start = expire ? changeState('cache', saved, 'expire') : saved;
      const next = changeState('cache', start, 'request');
      const fromServer = next.result === 'server';
      return {
        answer: fromServer ? server : device,
        reason: (fromServer ? '보관 기한이 끝나 서버에 다시 요청했어요.' : '보관 기한이 남아 응답을 기기에서 꺼냈어요.') +
          ' 서버 요청 ' + saved.requests + '회 → ' + next.requests + '회.',
      };
    },
  };
}

export function reviewChallenge(topic, saved, question) {
  if (topic === 'cache' && question === homeQuestions.cache.id) return pageRequestReview(saved);
  if (topic === 'cache') {
    const hasFreshResponse = saved.fresh && saved.stored !== null;
    const sameValue = hasFreshResponse && saved.stored === saved.origin;
    return {
      context: '서버 한도는 ' + size(saved.origin) + '예요. 앱이 보관한 응답은 ' +
        (saved.stored === null ? '없어요.' : size(saved.stored) + '예요. ' +
          (saved.fresh ? '보관 기한이 남았어요.' : '보관 기한이 끝났어요.')),
      scenario: sameValue
        ? '앱에 같은 한도가 표시돼도 응답은 어디서 왔을까요?'
        : '이 조건으로 요청하면 앱은 어느 한도를 보여 줄까요?',
      switchLabel: hasFreshResponse ? '요청 전에 보관 기한 끝내기' : null,
      choices: sameValue ? ['기기에 보관한 응답', '서버에서 받은 응답'] : ['10 MB', '50 MB'],
      action: '요청 보내고 확인',
      run(expire) {
        const start = expire ? changeState(topic, saved, 'expire') : saved;
        const next = changeState(topic, start, 'request');
        const fromServer = next.result === 'server';
        const source = fromServer ? '서버에서 받은 응답' : '기기에 보관한 응답';
        return {
          answer: sameValue ? source : size(next.stored),
          reason: fromServer
            ? '앱에 쓸 수 있는 응답이 없어 서버에 요청했어요. 서버에서 ' + size(next.stored) + '가 돌아왔어요.'
            : '보관 기한이 남아 있어 앱이 이전 응답 ' + size(next.stored) + '를 다시 썼어요. 서버 요청은 늘지 않았어요.',
        };
      },
    };
  }
  if (topic === 'rag') {
    const matched = saved.document === saved.indexed;
    const target = saved.indexed === 'before' ? 'after' : 'before';
    const edited = matched ? changeState(topic, saved, target) : saved;
    const nextQuestion = '프로젝트를 어떻게 실행하냐고 물으면 예시 답에 어떤 명령이 나올까요?';
    return {
      context: '저장한 README의 실행 명령은 ' + searchProject(saved.document).command +
        '예요. 검색 자료에 있는 명령은 ' + searchProject(saved.indexed).command + '예요.',
      scenario: (matched ? 'README를 ' + searchProject(target).command + '로 바꿔 볼게요. ' : '') + nextQuestion,
      switchLabel: '묻기 전에 검색 자료 갱신하기',
      choices: commands,
      action: '예시 답 확인',
      run(reindex) {
        const next = reindex ? changeState(topic, edited, 'index') : edited;
        return {
          answer: searchProject(next.indexed).command,
          reason: reindex
            ? '검색 자료를 갱신하자 현재 README에 있는 명령을 찾았어요. 예시 답에 그 명령을 넣었어요.'
            : '갱신 전 검색 자료에 있던 명령을 예시 답에 넣었어요.',
        };
      },
    };
  }
  const before = gitPointers(saved);
  const changed = changeState(topic, saved, 'commit');
  if (changed === saved) return null;
  const next = gitPointers(changed);
  const pointers = ({ main, feature }) => 'main은 ' + main + ', feature는 ' + feature;
  return {
    context: '저장한 상태에서 ' + pointers(before) + '예요. 현재 브랜치는 feature예요.',
    scenario: 'feature에서 한 번 더 커밋하면 두 브랜치는 어디를 가리킬까요?',
    choices: [pointers(before), pointers({ main: next.feature, feature: next.feature }), pointers(next)],
    action: '커밋하고 확인',
    run() {
      return {
        answer: pointers(next),
        reason: '현재 브랜치인 feature만 새 커밋을 가리켜요. main은 ' + next.main + '을 계속 가리켜요.',
      };
    },
  };
}
