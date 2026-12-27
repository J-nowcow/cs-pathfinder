"""Generate a small public discovery index without importing lesson bodies at runtime."""
from pathlib import Path
import html,json,re
root=Path(__file__).resolve().parents[1]
def read(path):return json.loads((root/path).read_text())
def plain(text):
    return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]*>',' ',text))).strip()
certificate=read('learning-content/certificate/course.json')
pages=[]
def add(path,title,description,parent=None,article=False):
    pages.append(dict(path=path,title=title,description=plain(description),parent=parent,article=article))
add('/','별타래','개발하다 생긴 질문을 작은 실험으로 풀어 보세요. 캐시·Git·RAG의 조건을 바꿔 결과를 확인해 보세요. 마음에 남은 조건은 내 별자리에 담아 다시 열 수 있어요.')
add('/cs','CS 면접 공부','하루에 질문 하나. 꼬리에 꼬리를 무는 CS 면접 공부.','/')
add('/learn/web-request','웹 요청에서 DB 조회까지','조회 요청이 앱 코드와 DB를 거쳐 응답으로 돌아오는 흐름을 살펴봅니다. 서버 코드를 바꾸며 두 연결의 사용 상태를 비교합니다.','/',True)
add('/learn/db-connections','DB 연결·잠금·대기','연결 재사용부터 트랜잭션과 행 잠금까지 살펴보고 풀 크기와 수정할 행을 바꾸며 대기 위치를 비교합니다.','/',True)
add('/learn/pmp','프로젝트 관리·PMP 학습 목차','PMP 개념·사례·계산 실습을 14장·74수업으로 읽습니다. 독립 자습 자료이며 PMI 공식 교재나 공인 교육시간 과정은 아닙니다.','/learn/resources')
add('/learn/pmp/terms','PMP 용어집','PMP 용어의 뜻을 확인하고 연결된 수업에서 개념과 사례를 함께 읽습니다.','/learn/pmp')
add('/learn/engineer','정보관리기술사 개념·기출 목차','24개 핵심 주제의 개념·비교·답안 연습과 60회차 기출 위치 색인.','/learn/resources')
add('/learn/certificate','정보처리기사 이론·출제기준 목차',f"2027–2029 큐넷 출제기준의 필기 4과목·실기 목차와 현재 제공하는 {len(certificate['lessons'])}개 기초 이론 수업. 요구사항·DB·SQL·데이터 전환·테스트·IPv4·입력 검증·동기 예외 처리의 일부 개념을 다루며 전체 시험 대비 과정은 아닙니다.",'/learn/resources')
add('/learn/jira','Jira 작업 관리 연습','가상 작업 데이터로 요구·흐름·검색·변경·보고를 연습합니다. 회사 Jira와 연결되지 않는 연습용 자료입니다.','/learn/resources')
pmp=read('pm-content/pmp/source/course.json');edits=read('learning-content/pmp-editorial.json')
for n in pmp['nodes']:
    n={**n,**edits.get(n['id'],{})}
    add('/learn/pmp/'+n['id'],n['title'],n['answer'],'/learn/pmp',True)
case_titles=read('learning-content/pmp-case-editorial.json')
for n in pmp['cases']:add('/learn/pmp/case/'+n['id'],case_titles.get(n['id'],n['title']),n['context'],'/learn/pmp',True)
for n in read('data/engineer-guides.json'):add('/learn/engineer/'+n['id'],n['title'],n['definition'],'/learn/engineer',True)
for n in certificate['lessons']:add('/learn/certificate/'+n['id'],n['title'],n['lead'],'/learn/certificate',True)
add('/learn/resources','공부 자료','프로젝트·제품 관리와 Jira, 웹·DB, 정보관리기술사와 정보처리기사의 개념과 연습 자료를 찾아요.','/')
add('/learn/pmp/sources','PMP 출처와 시험 범위','PMI의 시험 범위 안내와 PMP 수업의 참고 자료를 모았습니다.','/learn/pmp')
assert len({n['path'] for n in pages})==len(pages)
assert all(n['description'] and not any(c in n['description'] for c in '<>') for n in pages)
# Approved copy changes can be made without changing preserved lesson sources.
overrides=root/'learning-content/seo-editorial.json'
if overrides.exists():
    editorial=read('learning-content/seo-editorial.json')
    for n in pages:
        edit=editorial.get(n['path'],{})
        assert not (set(edit)-{'title','description'}), 'SEO overrides cannot alter public identities'
        n.update(edit)
(root/'data/learning-search.json').write_text(json.dumps(pages,ensure_ascii=False,indent=2)+'\n')
print('Public learning discovery pages:',len(pages))
