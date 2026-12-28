export const job = {
  company: 'Test',
  role: 'Testing',
  url: 'https://example.org/a',
  stage: 'Saved',
  until: '2028-02-29',
  jd: 'SQL',
  notes: '',
}
export const invalid = [
  null,
  {},
  ...[
    { stage: 'Other' },
    { until: '2026-02-31' },
    { until: '0000-01-01' },
    { until: null },
    { url: 'javascript:void(0)' },
    { url: 'https://a:b@example.org' },
    { role: ' ' },
    { company: '333' },
    { role: '...' },
    { url: 'https://test..com' },
    { company: '\u200b' },
    { role: '<tag>' },
    { company: 'www.example.org' },
    { role: 'line\nbreak' },
    { notes: '\0' },
    { jd: 'x'.repeat(100001) },
    { notes: 'x'.repeat(20001) },
    { company: 'a'.repeat(121) },
    { role: 'a'.repeat(161) },
  ].map((change) => ({ ...job, ...change })),
]
export const valid = [
  job,
  { ...job, company: '腾讯', role: 'Q', url: 'https://example.org/b' },
  { ...job, company: 'X', role: 'Test Engineer', url: '' },
]
export const duplicates = [
  [job, { ...job, url: job.url + '/?UTM_source=x#top' }],
  [job, { ...job, url: '', company: ' TEST ' }],
  [
    { ...job, url: 'https://example.org/?z=1&a=3' },
    { ...job, url: 'https://EXAMPLE.org?a=3&z=1' },
  ],
]
