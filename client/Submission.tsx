import { printDocuments } from './PrintDocument.tsx'
import { useEffect, useState } from 'react'
import { submission } from './tracking.ts'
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
  const [letters, load] = useState<
    Array<{ id: string; applicationId: string; name: string; version: number; body: string }>
  >([])
  useEffect(() => {
    if (!personal) return
    let active = true
    exchange('/api/v1/letters')
      .then(({ bytes }) => {
        if (active)
          load(
            JSON.parse(new TextDecoder().decode(bytes)).versions.filter(
              (v: { applicationId: string }) => v.applicationId === row.id,
            ),
          )
      })
      .catch(() => {
        if (active) warn('Could not load linked letters. Reopen details to retry.')
      })
    return () => {
      active = false
    }
  }, [personal, row.id])
  const [preview, show] = useState<{ version: number; bodies: string[] }>()
  async function prepare(packet: Packet) {
    try {
      const { bytes } = await exchange(
        '/api/v1/applications/' + row.id + '/packets/' + packet.version,
      )
      const copy = JSON.parse(new TextDecoder().decode(bytes))
      const bodies = [copy.resumeText, copy.letterText].filter(Boolean)
      warn(bodies.length ? '' : 'This copy contains no document text.')
      show({ version: packet.version, bodies })
    } catch (e) {
      warn((e as Error).message)
    }
  }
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
      {personal && (
        <>
          <label>
            Letter actually sent
            <select
              disabled={!plan.submitted && !submission({ ...row, submitted: null }).day}
              value={plan.letterId ?? ''}
              onChange={(e) =>
                set({
                  ...plan,
                  letterId: e.target.value || null,
                  capture: !!(plan.submitted || submission(row).day),
                })
              }
            >
              <option value="">No letter</option>
              {letters.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · v{l.version}
                </option>
              ))}
            </select>
          </label>
          {plan.letterId && (
            <details>
              <summary>Preview selected letter</summary>
              <p className="copy">{letters.find((l) => l.id === plan.letterId)?.body}</p>
            </details>
          )}
        </>
      )}
      <p>
        First submission saves a copy.{' '}
        {personal
          ? 'Includes job notes, the selected resume and explicitly chosen letter. Copies remain after document deletion until this application is deleted.'
          : 'Demo copies include posting and role only.'}
      </p>
      <label>
        <input
          type="checkbox"
          disabled={!plan.submitted && !submission({ ...row, submitted: null }).day}
          checked={!!plan.capture}
          onChange={(e) => set({ ...plan, capture: e.target.checked })}
        />{' '}
        Record an additional copy when saving details. Use this to correct materials or channel for
        reports.
      </label>
      {row.packets?.map((p) => (
        <p key={p.version}>
          {p.voided ? 'Corrected to Saved · ' : ''}
          {p.recorded.slice(0, 10)} · {p.company} · {p.role} · {p.channel} ·{' '}
          {p.resume || 'No resume'} · {p.letter || 'No letter'}{' '}
          <button type="button" onClick={() => download(p)}>
            Download submission {p.version}
          </button>
          {personal && (
            <button type="button" onClick={() => prepare(p)}>
              Review packet {p.version}
            </button>
          )}
        </p>
      ))}
      {preview && preview.bodies.length > 0 && (
        <div className="paper-preview">
          <strong>Packet {preview.version} · Check recipient, role, dates and attachments</strong>
          {preview.bodies.map((body, i) => (
            <section key={i}>{body}</section>
          ))}
          <button
            type="button"
            onClick={() =>
              printDocuments(
                row.job.company + '_' + row.job.role + '_' + preview.version,
                preview.bodies,
              )
            }
          >
            Print packet or save PDF
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
