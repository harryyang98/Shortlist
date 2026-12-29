import { useCareer } from './Career.tsx'
import { practice } from './skillDemand.ts'
export function Learning({ skills }: { skills: string[] }) {
  const { data, busy, save } = useCareer()
  const plan = data.learning?.values ?? {}
  const names = Object.keys(plan)
  const done = names.filter((s) => plan[s] === 'Completed').length
  function update(skill: string, value: string) {
    const next = { ...plan }
    if (value) next[skill] = value
    else delete next[skill]
    void save('learning', next)
  }
  return (
    <section className="learning">
      <h2>
        Learning plan · {done} of {names.length} completed
      </h2>
      <p>
        Add a skill from this sample. Practice suggestions stay available when the sample changes.
        Completion does not change your profile.
      </p>
      <label>
        Add skill to plan
        <select value="" disabled={busy} onChange={(e) => update(e.target.value, 'Planned')}>
          <option disabled value="">
            Choose a skill
          </option>
          {skills
            .filter((s) => !Object.hasOwn(plan, s))
            .map((s) => (
              <option key={s}>{s}</option>
            ))}
        </select>
      </label>
      <progress aria-label="Learning progress" value={done} max={names.length || 1} />
      {names.map((s, i) => (
        <div className="practice plan-row" key={s}>
          <div>
            <strong>
              {i + 1}. {s}
            </strong>
            <p>{practice(s)}</p>
          </div>
          <label>
            Progress for {s}
            <select disabled={busy} value={plan[s]} onChange={(e) => update(s, e.target.value)}>
              {['Planned', 'Practicing', 'Completed'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button disabled={busy} onClick={() => update(s, '')}>
            Remove from plan
          </button>
        </div>
      ))}
    </section>
  )
}
