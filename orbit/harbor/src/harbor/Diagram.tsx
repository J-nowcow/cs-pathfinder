import type { KeyboardEvent, ReactNode } from 'react'
import { db, type Frame } from './model'
import { labels, stamp, stateName, status } from './Stage'

const ink = '#20383c',
  muted = '#52666a',
  colors = ['#007e73', '#d95122'],
  signal = '#b82e1c'
const sourceY = [100, 264]
const path = (i: number) => 'M 84 ' + sourceY[i] + ' H 357 C 423 ' + sourceY[i] + ' 443 182 507 182'
function Pick({ label, select, children }: { label: string; select: () => void; children: ReactNode }) {
  const enter = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      select()
    }
  }
  return (
    <g
      className="plan-control"
      aria-label={label}
      tabIndex={0}
      role="button"
      onClick={select}
      onKeyDown={enter}
    >
      {children}
    </g>
  )
}
function Cart({
  flow,
  x,
  y,
  stopped = false,
}: {
  flow: number
  x: number
  y: number
  stopped?: boolean
}) {
  const paint = colors[flow]
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} strokeLinejoin="round">
      <path d="M-25-12H12L24-4V9L19 12H-25Z" fill={paint} stroke="white" strokeWidth="4" />
      <path d="M-25-12H12L24-4V9L19 12H-25Z" fill={paint} stroke={ink} strokeWidth="1.4" />
      <path d="M6-8H11L19-3V0H6Z" fill="#f6ffff" />
      <path d="M-19-6H-11M-19-1H-11M-19 4H-11" stroke="#fff" strokeWidth="1.6" />
      <path d="M-18 12H-8M8 12H17" stroke={ink} strokeWidth="4" />
      {stopped && (
        <g transform="translate(27 -13)">
          <circle r="12" fill={signal} stroke="#fff" strokeWidth="2" />
          <path d="M-5-5L5 5M5-5L-5 5" stroke="white" strokeWidth="2.8" />
        </g>
      )}
    </g>
  )
}
function Rails({ d, paint = ink, dashed = false }: { d: string; paint?: string; dashed?: boolean }) {
  return (
    <g fill="none" strokeLinejoin="round">
      {!dashed && <path d={d} stroke="#9aabaa" strokeWidth="18" strokeDasharray="2 9" opacity=".52" />}
      <path d={d} stroke={ink} strokeWidth="11.5" />
      <path d={d} stroke="#f5f7f4" strokeWidth="8.6" />
      <path d={d} stroke={paint} strokeWidth="3.5" strokeDasharray={dashed ? '6 6' : undefined} />
    </g>
  )
}
function Arrow({ x, y, paint }: { x: number; y: number; paint: string }) {
  return (
    <path
      d={'M ' + (x - 5) + ' ' + (y - 6) + ' l 7 6 -7 6'}
      fill="none"
      stroke={paint}
      strokeWidth="3.4"
      strokeLinecap="square"
    />
  )
}
export function Diagram({ f, select }: { f: Frame; select: (i: number) => void }) {
  const pay = db(f.pay)
  const travel = Math.max(
    0,
    Math.min(1, (f.t - f.pay.visits[0].end) / (pay.enter - f.pay.visits[0].end)),
  )
  const waitingSide = pay.enter > db(f.settle).enter ? 0 : 1
  const bay = waitingSide ? 278 : 86
  const occupied = f.pair.filter((_, i) => f.stages[i] === 'work')
  const failed = f.timeout || f.rejected
  const positions = f.slots === 1 ? [182] : [149, 217]
  const expiredAtDB = f.pair.find((r, i) => f.stages[i] === 'timeout' && db(r).start !== null)
  const destination = occupied[0] ?? expiredAtDB
  return (
    <svg
      className="port-diagram"
      viewBox="0 0 886 355"
      role="group"
      aria-label="결제와 정산의 실시간 경로"
      fill={ink}
      fontSize="17"
      fontWeight="555"
    >
      {sourceY.map((y, i) => (
        <g key={i}>
          <Rails d={path(i)} paint={colors[i]} dashed={i === 1} />
          <Arrow x={253} y={y} paint={colors[i]} />
          <Arrow x={293} y={y} paint={colors[i]} />
          <path
            d={'M64 ' + (y - 12) + 'v24 M70 ' + (y - 9) + 'v18 M68 ' + y + 'h26'}
            stroke={ink}
            strokeWidth="3"
          />
        </g>
      ))}
      <Rails d="M507 182H604" />
      <Arrow x={549} y={182} paint={ink} />
      <circle cx="494" cy="182" r="5.8" fill="#fff" stroke={ink} strokeWidth="2.5" />
      {f.seats > 0 && (
        <>
          <Rails
            d={
              'M357 ' +
              sourceY[waitingSide] +
              ' C409 ' +
              sourceY[waitingSide] +
              ' 419 ' +
              bay +
              ' 460 ' +
              bay +
              ' H500 Q538 ' +
              bay +
              ' 570 182'
            }
            paint={colors[waitingSide]}
          />
          <rect
            x="439"
            y={bay - 17}
            width="82"
            height="34"
            fill="#f5f7f4"
            stroke={ink}
            strokeWidth="1.5"
          />
          <path
            d={'M445 ' + (bay - 10) + 'h68m-68 20h68'}
            stroke="#c59b4b"
            strokeWidth="3"
            strokeDasharray="7 5"
          />
          <text x="480" y={bay + (waitingSide ? 44 : -30)} textAnchor="middle" fontSize="16">
            대기 {f.waiting ? 1 : 0} / {f.seats}
          </text>
        </>
      )}
      <Pick label={'거래 DB ' + status(f)} select={() => select(2)}>
        <rect x="592" y="49" width="252" height="260" fill="transparent" />
        <path d="M610 235V263H821V100H610V129" fill="none" stroke="#758988" strokeWidth="1.5" />
        <text x="617" y="74" fontSize="21" fontWeight="692">
          거래 DB
        </text>
        <text x="819" y="74" textAnchor="end" fill={failed ? signal : ink} fontWeight="630">
          {status(f)}
        </text>
        {positions.map((y, j) => {
          const r = f.slots > 1 ? occupied.find((x) => x.flow === j) : destination
          const expired = r && r === expiredAtDB
          return (
            <g key={j}>
              <Rails
                d={'M602 182 C624 182 624 ' + y + ' 647 ' + y + ' H799'}
                paint={r ? colors[r.flow] : '#7c9291'}
              />
              <rect
                x="655"
                y={y - 21}
                width="124"
                height="42"
                fill={r ? '#fff' : '#eef1ec'}
                stroke={r ? colors[r.flow] : '#7c9291'}
                strokeWidth="1.5"
              />
              <path d={'M799 ' + (y - 10) + 'v20m5-23v26'} stroke={ink} strokeWidth="3" />
              {r ? (
                <>
                  <Cart flow={r.flow} x={688} y={y} stopped={expired} />
                  <text textAnchor="middle" x="748" y={y + 6} fill={colors[r.flow]} fontSize="16">
                    {labels[r.flow]}
                  </text>
                </>
              ) : (
                <text x="717" y={y + 6} fill={muted} textAnchor="middle" fontSize="16">
                  비어 있음
                </text>
              )}
            </g>
          )
        })}
        <text x="716" y="293" textAnchor="middle" fill={muted}>
          처리 {occupied.length} / {f.slots}
        </text>
      </Pick>
      {f.pair.map((r, i) => {
        const phase = f.stages[i],
          title = i ? '정산' : '결제 API'
        const y = sourceY[i],
          paint = colors[i]
        const atGate = phase === 'rejected',
          inBay = phase === 'wait' || (phase === 'timeout' && db(r).start === null)
        const active = atGate || phase === 'timeout'
        const info =
          phase === 'ready' && i ? 'DB 직접 도착' : phase === 'pay' ? 'API 처리 중' : stateName[phase]
        const x = atGate ? 345 : inBay ? 480 : phase === 'move' ? 116 + 226 * travel : 116
        return (
          <Pick key={i} label={title + ' ' + info} select={() => select(i)}>
            <rect x="43" y={y - 60} width="284" height="118" fill="transparent" />
            <rect x="62" y={y - 50} width="5" height="19" fill={paint} />
            <text x="78" y={y - 33} fontSize="21" fontWeight="691">
              {title}
            </text>
            <text x="175" y={y - 34} fontSize="17" fill={active ? signal : muted} fontWeight="605">
              {info}
            </text>
            <text x="63" y={y + 42} fontSize="15.5" fill={muted}>
              {r.id}　 DB 도착 {stamp(db(r).enter, f.scale)}
            </text>
            {atGate && (
              <path
                d={'M382 ' + (y - 23) + 'v46'}
                stroke={signal}
                strokeWidth="4"
                strokeDasharray="5 2"
              />
            )}
            {(atGate || inBay || phase === 'move' || phase === 'pay') && (
              <Cart flow={i} x={x} y={inBay ? bay : y} stopped={active} />
            )}
            {phase === 'ready' && (
              <circle
                cx={116}
                cy={y}
                r="10"
                fill="#fff"
                stroke={paint}
                strokeDasharray="3 3"
                strokeWidth="2.7"
              />
            )}
            {phase === 'done' && (
              <path d={'M110 ' + y + 'l5 5 10-12'} stroke={paint} strokeWidth="3" fill="none" />
            )}
          </Pick>
        )
      })}
    </svg>
  )
}
