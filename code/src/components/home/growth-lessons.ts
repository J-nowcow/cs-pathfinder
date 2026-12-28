type Exercise = {
  question: string
  choices: string[]
  correct: number
  hint: string
  explanation: string
}

type Lesson = {
  name: string
  question: string
  summary: string
  detail: string
  practiceLabel: string
  revisit: readonly [string, string]
  application: string
  states: string[]
  next: string
  concepts: [string, string, string]
  exercises: [Exercise, Exercise, Exercise]
}

export const lessons = {
  stack: {
    name: '스택',
    question: '스택이 뭐야?',
    summary: '쌓아 둔 책을 맨 위부터 꺼내듯, 스택도 마지막에 넣은 것부터 꺼내요.',
    detail: '마지막에 넣은 것을 먼저 꺼내는 규칙을 후입선출이라고 해요. 스택에 넣는 동작은 push, 맨 위에서 꺼내는 동작은 pop이라고 불러요.',
    practiceLabel: '스택으로 실행 취소해 보기',
    revisit: ['지운 그림을 되살려 볼까요?', '지운 그림을 되살리는 순서를 떠올려 볼까요?'],
    application: '‘실행 취소’는 어떻게 만들까?',
    states: [
      '다 지웠어요. 다시 실행하면 가장 최근에 지운 산이 먼저 돌아와요.',
      '해도 사라졌어요. 처음 그렸던 산만 남았어요.',
      '마지막에 그린 구름이 사라졌어요. 한 번 더 누르면 해가 사라져요.',
      '산, 해, 구름 순서로 그렸어요. ‘실행 취소’를 누르면 마지막에 그린 구름부터 사라져요.',
    ],
    next: '그럼 ‘다시 실행’은 어떻게 할까?',
    concepts: ['스택', '실행 취소', '다시 실행'],
    exercises: [
      {
        question: '메모장에 ‘별’, ‘타’, ‘래’를 차례로 입력했어요. 한 글자씩 두 번 실행을 취소하면 무엇이 남을까요?',
        choices: ['별', '별타', '타래'], correct: 0,
        hint: '맨 마지막에 입력한 글자부터 지워 보세요.',
        explanation: '마지막에 입력한 ‘래’가 먼저 사라지고 그다음에 ‘타’가 사라져요. 처음 쓴 ‘별’만 남아요.',
      },
      {
        question: '구름을 지운 뒤 해를 지웠어요. ‘다시 실행’을 한 번 누르면 뭐가 먼저 돌아올까요?',
        choices: ['구름부터', '해부터'], correct: 1,
        hint: '지운 도형도 하나씩 쌓아 둔다고 생각해 보세요.',
        explanation: '지운 도형은 다른 스택에 쌓아요. 마지막에 지운 해가 맨 위에 있으니 해부터 돌아와요.',
      },
      {
        question: '산과 해를 차례로 그린 뒤 해를 지웠어요. 다시 실행할 때 해를 찾으려면 어디에 둬야 할까요?',
        choices: ['지운 도형을 모아 두는 스택', '도형을 그린 시간 목록'], correct: 0,
        hint: '다시 실행하려면 지운 도형을 되살릴 수 있어야 해요.',
        explanation: '그린 도형과 지운 도형을 나눠 쌓아 두면 실행 취소와 다시 실행을 모두 만들 수 있어요.',
      },
    ],
  },
  delay: {
    name: '디바운스',
    question: '검색어를 칠 때마다 검색할까?',
    summary: '빠르게 입력할 때는 기다렸다가 잠깐 멈추면 한 번만 검색해요. 이걸 디바운스라고 해요.',
    detail: '이 예시에서 글자 사이는 0.1초, 대기 시간은 0.3초예요. 새 글자가 오면 대기 시간을 처음부터 다시 세요.',
    practiceLabel: '디바운스로 메모 저장해 보기',
    revisit: ['메모를 언제 저장할지 정해 볼까요?', '메모 저장 시점을 다시 맞혀 볼까요?'],
    application: '메모도 매번 저장해야 할까?',
    states: [
      '입력이 0.3초 동안 멈출 때까지 기다려 ‘봄바람’을 한 번만 저장했어요.',
      '‘봄바람’을 한 글자씩 빠르게 썼어요. 입력이 끝날 때까지 기다리면 몇 번 저장할까요?',
    ],
    next: '저장하기 전에 창을 닫으면?',
    concepts: ['디바운스', '자동 저장', '저장 시점'],
    exercises: [
      {
        question: '세 글자를 0.1초 간격으로 다 쓰고 1초 쉬었어요. 대기 시간이 0.3초라면 몇 번 저장할까요?',
        choices: ['세 번', '두 번', '한 번'], correct: 2,
        hint: '다음 글자가 대기 시간 안에 들어오면 다시 기다려요.',
        explanation: '앞의 두 저장 예약이 취소돼요. 마지막 글자를 입력한 뒤 0.3초가 지나면 한 번 저장해요.',
      },
      {
        question: '마지막 입력 직후 앱 안에서 ‘작성 완료’를 누르면 어떻게 할까요?',
        choices: ['바로 저장하고 성공하면 닫아요.', '예약한 저장을 취소하고 닫아요.'], correct: 0,
        hint: '사용자가 입력을 끝냈다고 알려 줬어요.',
        explanation: '대기 시간이 남아 있어도 바로 저장할 수 있어요. 저장에 성공한 뒤 창을 닫으면 마지막 입력까지 남아요.',
      },
      {
        question: '0.3초 동안 입력이 없으면 저장해요. ‘봄’을 쓰고 1초 쉰 뒤 ‘날’을 쓰고 1초 쉬면요?',
        choices: ['한 번 저장', '두 번 저장'], correct: 1,
        hint: '두 번 다 0.3초보다 오래 쉬었는지 확인해 보세요.',
        explanation: '두 번 모두 0.3초 넘게 멈췄으니 ‘봄’과 ‘봄날’을 한 번씩 저장해요.',
      },
    ],
  },
  redis: {
    name: 'Redis',
    question: 'Redis가 뭐야?',
    summary: '데이터를 주로 메모리에 두고 빠르게 읽는 저장소예요. 자주 찾는 결과를 잠시 담아 둘 수도 있어요.',
    detail: '첫 요청에서 원본을 읽어 Redis에도 넣어요. 같은 요청이 다시 오면 잠시 저장해 둔 결과를 돌려줘요. 이걸 캐싱이라고 해요.',
    practiceLabel: 'Redis로 목록을 빠르게 읽어 보기',
    revisit: ['인기 글 순위를 갱신해 볼까요?', '인기 글 순위를 언제 바꿀지 떠올려 볼까요?'],
    application: '인기 글을 빠르게 보여 주려면?',
    states: [
      '첫 요청에서만 원본을 읽고 나머지 두 요청에는 Redis에 담아 둔 목록을 돌려줬어요.',
      '세 사람이 같은 목록을 요청했어요. 목록을 Redis에 잠시 담아 두면 원본을 몇 번 읽을까요?',
    ],
    next: '순위가 바뀌면 바로 보일까?',
    concepts: ['Redis', '캐시', '최신 정보'],
    exercises: [
      {
        question: '첫 응답을 빈 캐시에 담았어요. 목록이 그대로일 때 두 사람이 더 읽으면 원본은 총 몇 번 읽을까요?',
        choices: ['한 번', '두 번', '세 번'], correct: 0,
        hint: '첫 요청이 저장한 목록을 다음 요청에도 쓸 수 있어요.',
        explanation: '첫 요청만 원본을 읽어요. 나머지 두 요청은 Redis에 저장된 목록을 읽어요.',
      },
      {
        question: '인기 글 순위가 바뀌었어요. 다음에 들어온 사람부터 새 순위를 보려면 어떻게 할까요?',
        choices: ['기존 목록을 더 오래 저장해요.', '순위가 바뀔 때 저장한 목록도 갱신해요.'], correct: 1,
        hint: '다음 요청은 원본과 캐시 중 어디에 있는 목록을 먼저 읽을까요?',
        explanation: '원본 순위를 바꿀 때 저장한 목록도 갱신해요. 캐시에 남은 옛 순위를 계속 보여 주는 일을 막을 수 있어요.',
      },
      {
        question: '한 시간마다 순위를 집계해요. 저장한 순위를 언제 새로 바꾸면 좋을까요?',
        choices: ['집계가 끝날 때마다', '처음 한 번만'], correct: 0,
        hint: '새 순위가 확정되는 시점을 찾아보세요.',
        explanation: '집계가 끝나면 저장해 둔 순위를 바꿔요. 다음 집계까지 같은 결과를 빠르게 보여 줄 수 있어요.',
      },
    ],
  },
} satisfies Record<string, Lesson>

export type LessonId = keyof typeof lessons
export const lessonIds: LessonId[] = ['stack', 'delay', 'redis']

const aliases: Record<LessonId, string[]> = {
  stack: ['스택', '스택이란', '스택이 뭐야', '스택이 무엇인가요', 'stack'],
  delay: ['디바운스', '디바운스란', '디바운스가 뭐야', 'debounce'],
  redis: ['redis', 'redis란', 'redis가 뭐야', 'redis가 무엇인가요', '레디스', '레디스가 뭐야'],
}

export function lessonForQuestion(question: string) {
  const normalized = question.trim().toLowerCase().replace(/[?？.!。！]+$/u, '').replace(/\s+/gu, ' ')
  return lessonIds.find(id => aliases[id].includes(normalized)
    || lessons[id].question.replace(/\?$/, '').toLowerCase() === normalized)
}
