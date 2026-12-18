import { useState, useMemo } from 'react'
import { ChevronRight, ChevronLeft, Search, GitCompareArrows, Info, CornerUpLeft } from 'lucide-react'
import type { Playback } from './worker'
import type { Side, View, Design } from './spec'
import { wait, type Stats, type Trace, type Visit } from './engine'
import { Modal } from './Settings'
import { colors, aheadOf, firstRelease } from './index'
export const num = (v: number) => v.toLocaleString('en-US')
export const ms = (n: number | null) => (n === null ? '—' : num(n) + ' ms')
export const outcome = {
  done: '완료',
  timeout: '기한 초과',
  rejected: '거절',
  unreachable: '경로 없음',
  omitted: '제외',
}
const sides = ['A', 'B'] as const
export const title = (d: Design, id: string) => d.project.nodes.find((n) => n.id === id)?.name ?? id
export function longWait(r: Trace) {
  return r.visits.reduce((a, b) => (!a || wait(a) <= wait(b) ? b : a), undefined as Visit | undefined)
}
function expiration(r: Trace, d: Design) {
  const last = r.visits.at(-1)!
  if (last.start === null) return '대기 중'
  const spent = last.end - last.start - last.paused
  if (last.end < r.end || spent === d.services.find((x) => x.id === last.node)!.ms) return '이동 중'
  return '처리 중'
}
export function instant(r: Trace) {
  if (r.outcome === 'timeout' || r.outcome === 'rejected') return r.end
  const v = longWait(r)
  return v ? v.enter + Math.floor(wait(v) / 2) : r.at
}
const failCount = (s: Stats) => s.total - s.done
const percent = (s: Stats) => (s.total === 0 ? '—' : Number(((100 * s.done) / s.total).toFixed(2)) + '%')
function StatsCell({ s }: { s: Stats }) {
  const reasons = (['rejected', 'timeout', 'unreachable'] as const).filter((key) => s[key] > 0)

  return (
    <span className="stat-cell">
      <strong>{s.p95 === null ? '—' : num(s.p95)}</strong>
      <small className={failCount(s) ? 'danger' : ''}>
        {percent(s)}
        {reasons.map((key) => (
          <span key={key}>
            {' '}
            · {outcome[key]} {num(s[key])}
          </span>
        ))}
      </small>
    </span>
  )
}
type LaneProps = { r: Trace; d: Design; k: Side; span: number; t: number; seek: (v: number) => void }
function Lane({ r, d, k, span, t, seek }: LaneProps) {
  const offset = t - r.at
  const at = (time: number) => (100 * (time - r.at)) / span + '%'
  const bar = (start: number, end: number, kind: string, label: string) => {
    if (end <= start) return null
    return (
      <button
        key={start + '-' + kind}
        className={'segment ' + kind}
        style={{ left: at(start), width: (100 * (end - start)) / span + '%' }}
        title={label + ' · ' + ms(start) + ' → ' + ms(end)}
        aria-label={k + ' ' + label + ' ' + ms(end - start)}
        onClick={() => seek(start)}
      />
    )
  }
  return (
    <div className="lane">
      <b>{k}</b>
      <div className="track">
        {r.visits.map((v, i) => {
          const before = r.visits[i - 1]
          const name = title(d, v.node)
          const until = v.start ?? v.end
          const pause = d.pause
          return (
            <span key={i}>
              {before && bar(before.end, v.enter, 'travel', '이동')}
              {bar(v.enter, until, 'wait', name + ' 대기')}
              {pause && v.paused > 0 ? (
                <>
                  {bar(until, pause.start, 'work', name + ' 중단 전 처리')}
                  {bar(pause.start, Math.min(v.end, pause.end), 'halt', name + ' 중단')}
                  {bar(pause.end, v.end, 'work', name + ' 재개 후 처리')}
                </>
              ) : (
                bar(until, v.end, 'work', name + ' 처리')
              )}
            </span>
          )
        })}
        {r.visits.length > 0 && bar(r.visits.at(-1)!.end, r.end, 'travel', '이동')}
        {offset >= 0 && offset <= span && <div className="hair" style={{ left: at(t) }} />}
      </div>
      <button
        className={r.outcome === 'done' ? 'end' : 'end danger'}
        onClick={() => seek(r.end)}
        title={outcome[r.outcome] + ' · ' + ms(r.end - r.at)}
      >
        {r.outcome === 'done' ? ms(r.end - r.at) : outcome[r.outcome]}
      </button>
    </div>
  )
}
function traceDelta(a: Trace, b: Trace) {
  if (a.outcome !== b.outcome) return outcome[a.outcome] + ' → ' + outcome[b.outcome]
  if (a.outcome !== 'done') return outcome[a.outcome] + ' 유지 · 종료 ' + ms(a.end) + ' → ' + ms(b.end)
  const n = b.end - a.end
  return n === 0 ? '완료 시각이 같습니다' : ms(Math.abs(n)) + (n < 0 ? ' 빨리 완료' : ' 늦게 완료')
}
type Props = {
  s: Playback
  view: View
  index: number
  seek: (v: number, side?: Side) => void
  choose: (i: number) => void
  pause: () => void
  exclude: (id: string) => void
  undo?: () => void
}
export function Inspector({ s, view, index, seek, choose, pause, exclude, undo }: Props) {
  const { input, A, B } = s,
    { side, time } = view
  const [dialog, open] = useState<'list' | 'stats' | 'queue'>()
  const [step, select] = useState<{ k: Side; i: number }>()
  const a = A.traces[index],
    b = B?.traces[index]
  const r = s[side]!.traces[index],
    d = input[side]!
  const terminal =
    r.outcome === 'rejected' || (r.outcome === 'timeout' && expiration(r, d) !== '이동 중')
  const v = step?.k === side ? r.visits[step.i] : terminal ? r.visits.at(-1) : longWait(r)
  const ahead = useMemo(
    () => (v && (v.busy || v.ahead) ? aheadOf(s[side]!, index, r.visits.indexOf(v)) : []),
    [s, index, side, v],
  )
  const release = useMemo(
    () =>
      v && v.start === null
        ? firstRelease(ahead, d.services.find((x) => x.id === v.node)!.ms)
        : undefined,
    [d, v, ahead],
  )
  const witness = v?.releasedBy ?? release?.id ?? v?.tail
  const excluded = input.B?.omit
  const span = Math.max(1, a.end - a.at, b ? b.end - b.at : 0)
  const chooseId = (id: string) => choose(s.rows.findIndex((row) => row.id === id))
  const openList = () => {
    pause()
    open('list')
  }
  return (
    <div className="inspector">
      <div className="spread">
        <h2>흐름별 결과</h2>
        <button
          className="link"
          onClick={() => {
            pause()
            open('stats')
          }}
        >
          <Info />
          지표와 규칙
        </button>
      </div>
      <div className={'summary ' + (B ? '' : 'single')}>
        <div className="column-legend">
          <span>완료 p95 (ms)</span>
          <b>A{B ? ' · 기준' : ''}</b>
          {B && <b>B · 변경</b>}
        </div>
        {input.flows.map((f, i) => (
          <button
            className={r.flow === i ? 'picked' : ''}
            key={i}
            onClick={() => choose(s.rows.findIndex((x) => x.flow === i))}
          >
            <span className="flow-name">
              <b>
                <u style={{ background: colors[i] }} />
                {f.name}
              </b>
              <small>{f.count}건</small>
            </span>
            <StatsCell s={A.flows[i]} />
            {B && <StatsCell s={B.flows[i]} />}
          </button>
        ))}
      </div>
      <p className="caption">
        완료한 요청 중 95% 이상이 이 시간 안에 끝났습니다.
        <br />
        아래 줄은 기한 내 완료율과 사유별 실패 건수입니다.
      </p>
      <div className="divider" />
      <div className="spread">
        <h2>요청 추적</h2>
        <button className="link" onClick={openList}>
          <Search />
          전체 {s.rows.length}건
        </button>
      </div>
      <div className="picker">
        <button aria-label="이전 요청" disabled={!index} onClick={() => choose(index - 1)}>
          <ChevronLeft />
        </button>
        <button className="pick" onClick={openList}>
          <u style={{ background: colors[r.flow] }} />
          <span>{input.flows[r.flow].name}</span>
          <b>{r.id}</b>
        </button>
        <button
          aria-label="다음 요청"
          disabled={index === s.rows.length - 1}
          onClick={() => choose(index + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="spread request-meta">
        <span>출발 {ms(r.at)}</span>
        <span>기한 {ms(r.due)}</span>
      </div>
      {sides.map(
        (k) =>
          s[k] && (
            <Lane
              key={k}
              k={k}
              r={s[k]!.traces[index]}
              d={input[k]!}
              span={span}
              t={time}
              seek={(t) => seek(t, k)}
            />
          ),
      )}
      <div className="legend">
        <span>
          <u className="work" />
          처리
        </span>
        <span>
          <u className="travel" />
          이동
        </span>
        <span>
          <u className="wait" />
          대기
        </span>
        {[a, b].some((x) => x?.visits.some((v) => v.paused)) && (
          <span>
            <u className="halt" />
            중단
          </span>
        )}
      </div>
      {b && (
        <div className="difference">
          <b>B · {traceDelta(a, b)}</b>
          {excluded && <p>{excluded} 한 건 제외</p>}
        </div>
      )}
      {v ? (
        <div className="why">
          <div className="spread">
            <b>
              {side} · {title(d, v.node)}
            </b>
            <button className="jump" onClick={() => seek(v.enter)}>
              대기 {ms(wait(v))}
            </button>
          </div>
          <p>
            {ms(v.enter)}에 도착했을 때{' '}
            {v.stopped
              ? '처리가 중단된 상태였습니다.'
              : '처리 중 ' + v.busy + '건, 앞에서 기다리던 요청은 ' + v.ahead + '건이었습니다.'}
            {v.start !== null && wait(v) > 0 && ' ' + ms(v.start) + '에 처리를 시작했습니다.'}
            {v.start === null &&
              (r.outcome === 'rejected'
                ? ' 대기 자리가 없어 거절됐습니다.'
                : ' 기다리다 기한이 끝났습니다.')}
            {v.paused > 0 && ' 처리 중 ' + ms(v.paused) + ' 멈췄습니다.'}
          </p>
          {ahead.length > 0 && (
            <p>
              <button
                className="inline-id"
                onClick={() => {
                  pause()
                  open('queue')
                }}
              >
                도착 당시 앞선 {ahead.length}건 보기
              </button>
            </p>
          )}
          {witness && (
            <div className="witness">
              {release ? (
                <p>
                  {release.enter === v.enter ? '같은 시각에 먼저 배정된 ' : '처리 중이던 '}
                  <button className="inline-id" onClick={() => chooseId(release.id)}>
                    {release.id}
                  </button>
                  이 {ms(release.end - v.enter)} 뒤(
                  <button className="inline-id" onClick={() => seek(release.end)}>
                    {ms(release.end)}
                  </button>
                  )에 {release.expired ? '기한이 지나 칸을 비웠습니다.' : '이곳의 처리를 마쳤습니다.'}
                  {v.ahead > 0 && ' 기존 대기자가 우선입니다.'}
                </p>
              ) : (
                <p>
                  {v.releasedBy
                    ? '자리를 내준 요청'
                    : v.tail
                      ? '줄 맨 뒤에 있던 요청'
                      : '처리 중이던 요청'}{' '}
                  <button className="inline-id" onClick={() => chooseId(witness)}>
                    {witness}
                  </button>
                </p>
              )}
              {!d.omit && !excluded && (
                <button className="test-one" onClick={() => exclude(witness)}>
                  <GitCompareArrows />
                  {witness} 한 건 빼고 비교
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p>
          {r.outcome === 'omitted'
            ? '이 설계에서는 이 요청을 제외했습니다.'
            : '출발지에서 경유지와 도착지까지 방향이 이어지지 않습니다.'}
        </p>
      )}
      {undo && (
        <button className="link undo-study" onClick={undo}>
          <CornerUpLeft />
          이전 실험으로
        </button>
      )}
      <h3>단계별 기록 · ms</h3>
      <p className="caption">서비스를 누르면 해당 시각으로 이동합니다.</p>
      {sides.map((k) => {
        const tr = s[k]?.traces[index]
        if (!tr) return null
        return (
          <div className="steps" key={k}>
            <div className="column-legend">
              <b>
                {k} · {outcome[tr.outcome]}
              </b>
              <span>도착</span>
              <span>대기</span>
              <span>시작</span>
              <span>종료</span>
            </div>
            {tr.visits.map((x, i) => (
              <button
                className={v === x ? 'picked' : ''}
                key={i}
                onClick={() => {
                  select({ k, i })
                  seek(x.enter, k)
                }}
              >
                <span>{title(input[k]!, x.node)}</span>
                <span>{num(x.enter)}</span>
                <b>{num(wait(x))}</b>
                <span>{x.start === null ? '—' : num(x.start)}</span>
                <span>{num(x.end)}</span>
              </button>
            ))}
            {tr.outcome === 'timeout' && (
              <p className="danger">
                {expiration(tr, input[k]!)} {ms(tr.end)}에 기한 초과
              </p>
            )}
          </div>
        )
      })}
      {dialog === 'queue' && v && (
        <Queue
          name={title(d, v.node)}
          time={v.enter}
          rows={ahead}
          s={s}
          close={() => open(undefined)}
          choose={choose}
          exclude={d.omit || excluded ? undefined : exclude}
        />
      )}
      {dialog === 'stats' && <Rules s={s} close={() => open(undefined)} />}
      {dialog === 'list' && (
        <Requests
          s={s}
          close={() => open(undefined)}
          choose={(i) => {
            open(undefined)
            choose(i)
          }}
        />
      )}
    </div>
  )
}
function Rules({ s, close }: { s: Playback; close: () => void }) {
  return (
    <Modal title="지표와 계산 규칙" close={close}>
      <div className="settings rules">
        <p>
          실제 서버에 요청을 보내지 않는 모의실험입니다. 아래 값은 재생 위치와 무관한 최종 집계입니다.
        </p>
        {sides.map((k) => {
          const result = s[k],
            d = s.input[k]
          if (!result || !d) return null
          return (
            <div key={k}>
              <h3>
                {k} · {d.project.title}
              </h3>
              <table>
                <thead>
                  <tr>
                    {['흐름', '투입', '완료', '완료율', '거절', '기한 초과', '경로 없음', 'p95(ms)'].map(
                      (n) => (
                        <th key={n}>{n}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[...result.flows, result.totals].map((x, i) => (
                    <tr key={i}>
                      <th>{s.input.flows[i]?.name ?? '전체'}</th>
                      <td>{x.total}</td>
                      <td>{x.done}</td>
                      <td>{percent(x)}</td>
                      <td>{x.rejected}</td>
                      <td>{x.timeout}</td>
                      <td>{x.unreachable}</td>
                      <td>{x.p95 ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.omit && <p>{d.omit} 한 건은 투입에서 제외했습니다.</p>}
              <p>결과 SHA-256 · {s.hashes[k]}</p>
            </div>
          )
        })}
        <h3>기한과 대기 순서</h3>
        <p>
          기한 내 완료율은 실제 투입 건수 중 완료된 비율입니다. p95는 완료한 요청을 소요 시간순으로
          정렬하고 (완료 수 × 0.95)를 올림한 순위의 값입니다. 분모가 0이면 —로 표시합니다.
        </p>
        <p>
          같은 밀리초에는 처리 완료, 기한 만료, 기존 대기 배정, 새 도착 순입니다. 기한에 정확히 완료하면
          성공합니다. 만료되면 처리 중에도 자리를 비웁니다. 대기열은 선착순입니다. 같은 시각의 도착은
          흐름과 요청 번호 순입니다. 중단은 시작 시각부터 종료 직전까지 적용됩니다.
        </p>
        <p>
          각 구간은 방향 연결이 가장 적은 길을 택합니다. 동률이면 먼저 등록한 연결을 우선합니다. 출발과
          도착이 같고 경유가 없으면 한 번만 처리합니다. 한 구간 전송은 {ms(s.input.transit)}입니다. 건물
          앞 점은 대기 최대 18건, 길에서는 최대 96건과 선택한 이동 요청을 표시합니다. 숫자는 전체
          건수입니다.
        </p>
        <p>
          자리를 내준 요청은 대기 끝에 처리 칸을 반환한 건입니다. 동시 반환은 완료 후 만료 순으로
          배정합니다. 한 건을 빼도 다른 처리 칸이나 앞선 요청 때문에 완료 시각이 같을 수 있습니다.
        </p>
        <h3>재현 비교값</h3>
        <p>orbit-lab/1 · 입력 SHA-256 · {s.hashes.input}</p>
        <p>
          내보낸 파일을 다시 열면 도착표와 두 설계의 결과를 재계산해 비교합니다. 해시는 파일의 출처를
          보증하지 않습니다.
        </p>
      </div>
    </Modal>
  )
}
function Requests({
  s,
  choose,
  close,
}: {
  s: Playback
  choose: (i: number) => void
  close: () => void
}) {
  const [q, filter] = useState(''),
    [page, setPage] = useState(0)
  const found = s.rows
    .map((r, i) => ({ i, r }))
    .filter(({ r, i }) =>
      [
        r.id,
        s.input.flows[r.flow].name,
        outcome[s.A.traces[i].outcome],
        s.B && outcome[s.B.traces[i].outcome],
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    )
  const label = (r: Trace) => (r.outcome === 'done' ? ms(r.end - r.at) : outcome[r.outcome])
  return (
    <Modal title="요청 선택" close={close}>
      <div className="settings request-list" key={page}>
        <input
          autoFocus
          aria-label="요청 검색"
          placeholder="흐름 이름, 요청 ID 또는 결과 검색"
          value={q}
          onChange={(e) => {
            filter(e.target.value)
            setPage(0)
          }}
        />
        <div className="column-legend">
          <span>요청 ID</span>
          <span>흐름</span>
          <span>출발</span>
          <span>A 소요</span>
          {s.B && <span>B 소요</span>}
        </div>
        {found.slice(page * 30, page * 30 + 30).map(({ r, i }) => (
          <button key={i} onClick={() => choose(i)}>
            <b>{r.id}</b>
            <span>{s.input.flows[r.flow].name}</span>
            <span>{ms(r.at)}</span>
            <span>{label(s.A.traces[i])}</span>
            <span>{s.B && label(s.B.traces[i])}</span>
          </button>
        ))}
      </div>
      <footer>
        <p>
          {found.length}건 · {page + 1} / {Math.max(1, Math.ceil(found.length / 30))}
        </p>
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          이전
        </button>
        <button disabled={page * 30 + 30 >= found.length} onClick={() => setPage(page + 1)}>
          다음
        </button>
      </footer>
    </Modal>
  )
}
function Queue({
  name,
  time,
  rows,
  s,
  close,
  choose,
  exclude,
}: {
  name: string
  time: number
  rows: ReturnType<typeof aheadOf>
  s: Playback
  close: () => void
  choose: (i: number) => void
  exclude?: (id: string) => void
}) {
  const [page, go] = useState(0)
  const count = rows.filter((x) => x.busy).length
  return (
    <Modal title={name + ' · ' + ms(time) + ' 도착 직전'} close={close}>
      <div className="settings" key={page}>
        <p>
          처리 중 {count}건과 대기 {rows.length - count}건을 도착 순서대로 나눠 표시합니다. ID를 누르면
          그 요청을 추적합니다.
        </p>
        {exclude && (
          <p>
            ‘한 건 제외’를 누르면 현재 설계를 A로 두고 해당 요청만 뺀 B를 다시 계산합니다. 나머지 요청의
            ID와 도착 시각은 같습니다.
          </p>
        )}
        <div className="queue-table column-legend">
          <span>요청 ID</span>
          <span>흐름</span>
          <span>당시 상태</span>
          <span>도착(ms)</span>
          <span>시작(ms)</span>
          <span>종료(ms)</span>
        </div>
        {rows.slice(page * 25, page * 25 + 25).map((x, i) => (
          <div key={x.id} className="queue-table">
            <button
              className="inline-id"
              onClick={() => {
                close()
                choose(x.i)
              }}
            >
              {x.id}
            </button>
            <span>{s.input.flows[x.flow].name}</span>
            <b>{x.busy ? '처리 중' : '대기 ' + (page * 25 + i - count + 1) + '번'}</b>
            <span>{num(x.enter)}</span>
            <span>{x.start === null ? '—' : num(x.start)}</span>
            <span>{num(x.end)}</span>
            {exclude && (
              <button
                className="link"
                aria-label={x.id + ' 한 건 제외'}
                onClick={() => {
                  close()
                  exclude(x.id)
                }}
              >
                한 건 제외
              </button>
            )}
          </div>
        ))}
      </div>
      <footer>
        <p>
          {rows.length}건 · {page + 1} / {Math.ceil(rows.length / 25)}
        </p>
        <button disabled={!page} onClick={() => go(page - 1)}>
          이전
        </button>
        <button disabled={(page + 1) * 25 >= rows.length} onClick={() => go(page + 1)}>
          다음
        </button>
      </footer>
    </Modal>
  )
}
