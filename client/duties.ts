const intents: Record<string, RegExp> = {
  Mentoring: /\b(mentor\w*|coach\w*|onboard\w*|train(?:ed|ing))\b/i,
  'Technical leadership': /\b(lead(?:ing|ership)?(?! to\b)|led|managed a team|oversaw)\b/i,
  'Performance tuning':
    /\b(optimi[sz]\w*|tun(?:e|ed|ing)|latency|faster|sped up|speed up|improv\w* performance|slow queries|query performance)\b/i,
  'Production reliability':
    /incident|on[- ]call|outage|root cause|root-cause|reliability|production support|uptime|downtime/i,
  'Data pipelines':
    /\b(etl|elt|data pipelines?|data ingestion|ingest\w*|batch process\w*|data import\w*|bulk import\w*)\b/i,
  'Delivery automation':
    /ci\/cd|continuous (delivery|deployment|integration)|deploy\w* pipeline|automat\w* (?:\w+ ){0,2}deployments?|release automation/i,
  Testing: /\b(tests?|testing|quality assurance|test coverage)\b/i,
  Collaboration: /cross.functional|partnered|collaborat\w*|worked (closely )?with|stakeholders?/i,
  'Code review': /code reviews?|review\w* (pull requests|code)|peer reviews?/i,
  'System design': /architect\w*|system design|design\w* (distributed|scalable|systems)/i,
  Migration: /migrat\w*|moved .+ (to|from) /i,
  'API development': /\b(api[s]?|endpoints?|restful)\b/i,
  Observability: /monitoring|observability|telemetry|alerting|tracing/i,
}
export const actions = (s: string) => Object.keys(intents).filter((k) => intents[k].test(s))
