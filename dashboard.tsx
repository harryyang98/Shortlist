import * as React from "react"
import { createRoot } from "react-dom/client"

type Job = { stage: string }
type Select = (stage: string) => void

export function mount(container: HTMLElement) {
  const root = createRoot(container)
  return (stages: string[], jobs: Job[], active: string, select: Select) => {
    const counts = new Map<string, number>()
    for (const job of jobs) {
      counts.set(job.stage, (counts.get(job.stage) ?? 0) + 1)
    }
    root.render(stages.map(stage => {
      const count = counts.get(stage) ?? 0
      const selected = stage === active
      return (
        <button key={stage} aria-pressed={selected}
          className={selected ? "active" : ""}
          onClick={() => select(selected ? "" : stage)}>
          {stage}
          <b>{count}</b>
          <meter aria-label={stage + " share"} min={0}
            max={jobs.length || 1} value={count} />
        </button>
      )
    }))
  }
}
