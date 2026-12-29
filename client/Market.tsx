import { useState } from 'react'
import type { Listing } from './discovery.ts'
import { market } from './market.ts'
export function Market({ groups, today }: { groups: Listing[]; today: string }) {
  const [days, set] = useState(14)
  const { buckets, unknown } = market(groups, today, days)
  return (
    <details>
      <summary>Hiring trends</summary>
      <label>
        Publication window
        <select value={days} onChange={(e) => set(Number(e.target.value))}>
          {[7, 14, 30].map((n) => (
            <option key={n} value={n}>
              {n} days
            </option>
          ))}
        </select>
      </label>
      <p>
        Unique openings in the available feed, before personal filters. Expired or removed listings
        may be missing. {unknown} without reliable dates excluded.
      </p>
      <div className="breakdown">
        {buckets.map((r, i) => (
          <div key={i}>
            <strong>
              {i ? 'Current' : 'Previous'} {days} days
            </strong>
            <p>
              {r.total
                ? r.total + ' published · ' + r.remote + ' remote · ' + r.hybrid + ' hybrid'
                : 'No dated sample'}
            </p>
          </div>
        ))}
      </div>
    </details>
  )
}
