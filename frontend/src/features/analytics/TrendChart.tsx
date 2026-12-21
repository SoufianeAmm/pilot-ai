import type { SnapshotPoint } from './analyticsApi'
import { shortDate } from './analyticsFormat'

const WIDTH = 480
const HEIGHT = 140
const PAD = 24

/** The health score day after day, drawn as a plain SVG line (0 to 100). */
export function TrendChart({ points }: { points: SnapshotPoint[] }) {
  const x = (index: number) =>
    points.length === 1 ? WIDTH / 2 : PAD + (index * (WIDTH - 2 * PAD)) / (points.length - 1)
  const y = (score: number) => HEIGHT - PAD - (score / 100) * (HEIGHT - 2 * PAD)
  const line = points.map((point, index) => `${x(index)},${y(point.healthScore)}`).join(' ')
  const first = points[0]
  const last = points[points.length - 1]

  return (
    <svg
      role="img"
      aria-label={`Health score from ${shortDate(first.date)} to ${shortDate(last.date)}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full max-w-xl"
    >
      <line x1={PAD} x2={WIDTH - PAD} y1={y(75)} y2={y(75)} stroke="#cbd5e1" strokeDasharray="4 4" />
      <text x={PAD} y={y(75) - 4} fontSize="10" fill="#64748b">75</text>
      <polyline points={line} fill="none" stroke="#4f46e5" strokeWidth="2" />
      {points.map((point, index) => (
        <circle key={point.date} cx={x(index)} cy={y(point.healthScore)} r="3" fill="#4f46e5" />
      ))}
      <text x={PAD} y={HEIGHT - 6} fontSize="10" fill="#64748b">{shortDate(first.date)}</text>
      <text x={WIDTH - PAD} y={HEIGHT - 6} fontSize="10" fill="#64748b" textAnchor="end">
        {shortDate(last.date)}
      </text>
    </svg>
  )
}
