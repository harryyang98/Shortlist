import { useRecords } from './useRecords.ts'
import type { Company } from './Companies.tsx'
import type { Offer } from './offer.ts'
import type { ApplicationRow } from './rules.ts'
import { norm } from './rules.ts'
export function LinkedRecords({
  row,
  dirty,
  close,
}: {
  row: ApplicationRow
  dirty: boolean
  close: () => void
}) {
  const companies = useRecords<Company>('companies').rows
  const offers = useRecords<Offer>('offers').rows
  const links = [
    ...companies
      .filter(
        ({ value: v }) =>
          v.contacts.some((c) => c.applicationId === row.id) ||
          [v.companyName, ...(v.aliases ?? '').split('\n')].some(
            (n) => norm(n) === norm(row.job.company),
          ),
      )
      .map(({ id, value: v }) => ({
        path: 'companies/' + id,
        label:
          v.companyName +
          ' · ' +
          v.contacts
            .filter((c) => !c.applicationId || c.applicationId === row.id)
            .map((c) => c.name + ' (' + c.referral + ')')
            .join(', '),
      })),
    ...offers
      .filter(({ value: v }) => v.applicationId === row.id)
      .map(({ id, value: v }) => ({
        path: 'offers/' + id,
        label: 'Offer · ' + (v.decision ?? 'Pending') + ' · ' + v.base + ' ' + v.currency,
      })),
    { path: 'documents', label: 'Open document library' },
  ]
  return (
    <details>
      <summary>Related records · {links.length - 1} companies and offers</summary>
      {dirty && <p>Save or discard changes before navigating.</p>}
      {links.map((l) => (
        <p key={l.path}>
          <button
            type="button"
            disabled={dirty}
            onClick={() => {
              close()
              location.hash = l.path
            }}
          >
            {l.label}
          </button>
        </p>
      ))}
    </details>
  )
}
