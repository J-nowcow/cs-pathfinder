import raw from '../examples/pathfinder-index.json';
import editorial from '../examples/pathfinder-20.json';
import relationPairs from '../examples/pathfinder-relations.json';

export const questions=Object.fromEntries(raw.map(q=>[q.id,q]));
export const groups=[...new Set(raw.map(q=>q.category))];
export const hasQuestion=id=>typeof id==='string'&&Object.hasOwn(questions,id);

// Only the fields needed to place the learner at the cited observation.
const point={
  277:{patch:{count:5}},
  297:{patch:{count:20},side:'C',request:'F1-0019'},
  225:{side:'C',request:'F2-0003',time:4110},
  377:{patch:{count:21},side:'C',request:'F1-0021'},
  283:{side:'C',request:'F1-0017'},
  24:{side:'B'},
  20:{time:245},
  27:{side:'B',request:'F1-0001',time:1165},
  280:{side:'B',request:'F1-0002',time:99},
  303:{side:'B',request:'F1-0002',time:56},
};
export const connected=Object.fromEntries(editorial.map(q=>[q.id,{
  ...q,lab:q.caseId,patch:{},...point[q.index],
}]));

const knownLinks=new Map(relationPairs);
// Only named technologies and specific multiword concepts can match here.
// Short acronyms must match as tokens, and fallback stays in the same field.
const topicPattern=/\b(?:DNS|TCP|TLS|HTTPS|JWT|OAuth|JVM|GC|JPA|AOP|SSR|CSR|CORS|MVCC|B\+Tree|Saga|REST|GraphQL|WebSocket|Kubernetes|Docker|GIL|HTTP\/2)\b|HTTP 상태 코드|HTTP 메서드|커넥션 풀|DB 커넥션|실행 계획|격리 수준|가비지 컬렉션|이진 탐색 트리|해시 충돌|컨텍스트 스위칭|서킷 브레이커|멱등 키|메시지 큐|일관된 해싱|낙관적 락|비관적 락|원자적 연산|메모리 누수|캐시 적중|인덱스 스캔|이벤트 루프|뷰 바인딩|멀티스레드|컨테이너 이미지|가상 머신|페이지 교체/giu;
const titleTopics=new Map(raw.map(q=>[q.id,new Set(q.title.normalize('NFKC').toLowerCase().match(topicPattern)??[])]));
export function relatedQuestions(id){
  const q=questions[id];
  if(!q) return {items:[],known:false};
  const linked=connected[id]?.nextId;
  const known=[...new Set([linked,...(knownLinks.get(id)??[])])].filter(other=>other!==id&&hasQuestion(other));
  if(known.length)return {items:known.slice(0,2).map(other=>questions[other]),known:true};
  const topics=titleTopics.get(id);
  if(!topics.size)return {items:[],known:false};
  const candidates=raw.filter(other=>other.title!==q.title&&other.category===q.category)
    .map(other=>({other,score:[...titleTopics.get(other.id)].filter(term=>topics.has(term)).reduce((score,term)=>score+term.length,0)}))
    .filter(entry=>entry.score>0).sort((a,b)=>b.score-a.score);
  const unique=new Map();
  for(const {other} of candidates)if(!unique.has(other.title))unique.set(other.title,other);
  return {items:[...unique.values()].slice(0,2),known:false};
}

export function findQuestions(query='',category=''){
  const normalize=s=>s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'');
  const words=query.trim().split(/\s+/).map(normalize).filter(Boolean);
  return raw.filter(q=>{
    const context=connected[q.id];
    const body=context?context.why+context.answer+context.tryIt:'';
    return (!category||q.category===category)&&words.every(w=>normalize(q.title+q.category+body).includes(w));
  });
}


export function exactQuestions(query, category = '') {
  const clean = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const phrase = clean(query);
  if (!phrase) return [];
  const latin = /^[a-z0-9]+$/.test(phrase) ? new RegExp('(?:^|[^a-z0-9])' + phrase + '(?![a-z0-9])') : null;
  return raw.filter(question => (!category || question.category === category) && (latin
    ? latin.test(question.title.normalize('NFKC').toLowerCase())
    : clean(question.title).includes(phrase)));
}
