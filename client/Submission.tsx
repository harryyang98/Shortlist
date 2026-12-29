import { useState } from 'react'
import type { ApplicationRow, Plan, Packet } from './rules.ts'
import { exchange } from './api.ts'
import { downloadJson } from './download.ts'
export function Submission({
  row,
  plan,
  set,
  personal,
}: {
  row: ApplicationRow
  plan: Plan
  set: (p: Plan) => void
  personal: boolean
}) {
  const [error, warn] = useState('')
  async function download(p: Packet) {
    try {
      const bytes = personal
        ? (await exchange('/api/v1/applications/' + row.id + '/packets/' + p.version)).bytes
        : JSON.stringify(p)
      downloadJson(
        new Blob([bytes], { type: 'application/json' }),
        'submission-' + p.version + '.json',
      )
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <details>
      <summary>Submission materials · {row.packets?.length ?? 0}</summary>
      {(['channel', 'referenceCode', 'referral'] as const).map((k, i) => (
        <label key={k}>
          {['Application channel', 'Confirmation number', 'Referred by'][i]}
          <input
            maxLength={120}
            value={plan[k] ?? ''}
            onChange={(e) => set({ ...plan, [k]: e.target.value })}
          />
        </label>
      ))}
      <p>
        First submission saves a copy.{' '}
        {personal
          ? 'Includes the selected resume and latest linked letter. Copies remain after document deletion until this application is deleted.'
          : 'Demo copies include posting and role only.'}
      </p>
      <label>
        <input
          type="checkbox"
          checked={!!plan.capture}
          onChange={(e) => set({ ...plan, capture: e.target.checked })}
        />{' '}
        Record an additional copy when saving details
      </label>
      {row.packets?.map((p) => (
        <p key={p.version}>
          {p.recorded.slice(0, 10)} · {p.company} · {p.role} · {p.channel} ·{' '}
          {p.resume || 'No resume'} · {p.letter || 'No letter'}{' '}
          <button type="button" onClick={() => download(p)}>
            Download submission {p.version}
          </button>
        </p>
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
