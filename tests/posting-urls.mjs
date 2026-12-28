// Each pair is checked by the browser rules, backup merge and the real HTTP API.
export const invalidUrls = [
  'https://jobs.123/a',
  'https://jobs.0x12/a',
  'https://999.999.999.999/jobs',
  'https://@example.org/a',
  'https://user:pass@example.org/a',
  'https://bad..example.org/a',
  'https://example.org:65536/a',
  'https://xn--a.example/jobs',
  'https://%65xample.org/jobs',
]

export const samePosting = [
  ['https://example.org/jobs/%41', 'https://example.org/jobs/A'],
  ['https://example.org/%7ejob%2D%5f%2E', 'https://example.org/~job-_.'],
  ['https://example.org/jobs/a%2fb', 'https://example.org/jobs/a%2Fb'],
  ['https://EXAMPLE.org:443/a/?utm_source=app&id=1#top', 'https://example.org/a?id=1'],
  ['http://example.org:80/?z=2&%75Tm_id=9&a=1', 'http://example.org?a=1&z=2'],
  ['https://bücher.example/工程师', 'https://xn--bcher-kva.example/%E5%B7%A5%E7%A8%8B%E5%B8%88'],
  ['https://example.org/a?title=QA+Engineer', 'https://example.org/a?title=QA%20Engineer'],
  ['https://example.org/a/../b', 'https://example.org/b'],
]

export const distinctPostings = [
  ['https://example.org/jobs?id=123', 'https://example.org/jobs?id=124'],
  ['https://example.org/a?k=1&k=2', 'https://example.org/a?k=2&k=1'],
  ['https://example.org/jobs/a%2Fb', 'https://example.org/jobs/a/b'],
  ['https://example.org/jobs/%2541', 'https://example.org/jobs/A'],
  ['https://example.org/a?id=A%2BB', 'https://example.org/a?id=A+B'],
  ['https://example.org/Job', 'https://example.org/job'],
  ['https://example.org:8443/a', 'https://example.org/a'],
  ['https://例子.公司/工作?job=1', 'https://例子.公司/工作?job=2'],
  ['https://192.0.2.1/jobs/1', 'https://192.0.2.1/jobs/2'],
]
