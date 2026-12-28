import { topics, topicIds } from './model.js';

const normalize = value => value.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const compact = value => normalize(value).replaceAll(' ', '');
const filler = new Set([
  '왜', '뭐', '무슨', '어떤', '무엇', '어떻게', '뭐야', '뭐예요', '뭐에요', '뭔가요',
  '무엇인가요', '무엇인지', '알려줘', '설명해줘', '알려', '설명해', '줘', '주세요',
  '읽기', '원리', '찾기', '찾아줘', '싶어요', '가나요', '하는', '되는', '보는',
  '가요', '가는지', '가죠', '가는데요', '가는', '가나', '갔나요', '하나요', '할까요',
  'what', 'why', 'how', 'is', 'are', 'do', 'does', 'work', 'works', 'explain', 'please', 'the', 'a', 'an',
]);
const broad = new Set(['기술', '자료', '질문', '실험', '학습', '공부', '수업', '연습', '개념', '설명', '방법']);
const verbEnding = /(?<=[가-힣]{2})(?:했어요|했나요|했는데요|했는데|했습니다|했는지|하는지|하나요|해요|하면|했다|했어|하다|할까요|하는|할지|하기|해서|해)$/u;
const particle = /(?:까지|으로|에서는|에서|에는|이라면|이란|이라서|와는|과는|란|로|와|과|에|도|만|은|는|을|를|이|가|의)$/u;

function stem(word) {
  if (/[가-힣]$/u.test(word) && word.length > 2) {
    const base = word.replace(verbEnding, '');
    return base === word ? word.replace(particle, '') : base;
  }
  if (word.length < 4) return word;
  if (/(?:ches|shes|xes|zes|sses)$/.test(word)) return word.slice(0, -2);
  if (/ies$/.test(word)) return word.slice(0, -3) + 'y';
  if (/(?<!ss|us|is)s$/.test(word)) return word.slice(0, -1);
  return word;
}

function exactStem(word) {
  return word.length === 2 && /[가-힣]$/u.test(word) ? word.replace(particle, '') || word : stem(word);
}

function words(text) {
  if (!text) return [];
  return text.split(' ').flatMap(word => {
    if (filler.has(word)) return [];
    const alternative = stem(word);
    return !alternative || alternative === word ? [word] : [word, alternative];
  });
}

const questions = topicIds.flatMap(topic => topics[topic].questions.map(question => ({
  topic, question: question.id, title: question.text, kind: 'question',
  description: question.id === 'intro' ? topics[topic].description : '',
  terms: question.homeText ? [question.homeText, ...question.aliases] : question.aliases,
})));

export function createSearch(items, { matchDescriptions = true, requireExact = false, minTerms = 1 } = {}) {
  const index = [...questions, ...items].map(entry => {
    const aliases = [entry.title, ...(entry.terms ?? [])];
    const strong = [...aliases, entry.collection ?? ''];
    return {
      entry,
      aliases: new Set(aliases.map(compact)),
      strong: new Set(words(normalize(strong.join(' ')))),
      body: matchDescriptions ? new Set(words(normalize(entry.description ?? ''))) : new Set(),
    };
  });
  return query => {
    const text = normalize(query);
    const rawTokens = text.split(' ');
    if (rawTokens.length > 1 && rawTokens.at(-1) === '가') rawTokens.pop();
    const tokens = rawTokens.filter(word => word && !filler.has(word) && !filler.has(stem(word)));
    const isBroad = word => broad.has(word) || broad.has(stem(word));
    if (!tokens.length || tokens.every(isBroad)) {
      return { state: 'prompt', entries: [] };
    }
    const phrase = compact(text);
    const meaningful = [...new Set(tokens.filter(word => !isBroad(word)))];
    const exact = meaningful.join('');
    const stems = meaningful.map(exactStem);
    if (minTerms > 1 && new Set(stems).size < minTerms) {
      return { state: 'empty', entries: [] };
    }
    const baseWords = stems.join('');
    const scored = index.flatMap(item => {
      if (item.aliases.has(phrase)) return [{ entry: item.entry, score: 100 }];
      if (item.aliases.has(exact)) return [{ entry: item.entry, score: 90 }];
      if (item.aliases.has(baseWords)) return [{ entry: item.entry, score: 85 }];
      if (requireExact) return [];
      const strengths = meaningful.map(word => {
        const forms = words(word).filter(form => form.length > 1 || (meaningful.length > 1 && form === word));
        return forms.some(form => item.strong.has(form)) ? 4
          : forms.some(form => item.body.has(form)) ? 1 : 0;
      });
      if (strengths.some(value => value === 0)) return [];
      if (!strengths.some(value => value === 4) && strengths.length < 2) return [];
      const titleBonus = normalize(item.entry.title).includes(meaningful.join(' ')) ? 6 : 0;
      return [{ entry: item.entry, score: titleBonus + strengths.reduce((sum, value) => sum + value, 0) }];
    });
    const entries = scored.sort((left, right) => right.score - left.score).slice(0, 6).map(item => item.entry);
    return { state: entries.length ? 'results' : 'empty', entries };
  };
}
