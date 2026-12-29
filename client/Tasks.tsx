import type { BoardTask } from './rules.ts'
import { shiftDay } from './agenda.ts'
export function TaskActions({
  done,
  due,
  today,
  change,
}: {
  done: boolean
  due: string
  today: string
  change: (patch: Partial<BoardTask>) => void
}) {
  return (
    <div className="task-actions">
      <button type="button" onClick={() => change({ done: !done })}>
        {done ? 'Reopen task' : 'Mark done'}
      </button>
      {!done && due && due < '9999-12-31' && (
        <button
          type="button"
          onClick={() => change({ due: shiftDay(due < today ? today : due, 1) })}
        >
          Postpone one day
        </button>
      )}
    </div>
  )
}
export function Tasks({
  tasks,
  today,
  change,
}: {
  tasks: BoardTask[]
  today: string
  change: (next: BoardTask[]) => void
}) {
  return (
    <>
      <header>
        <h3 id="tasks-heading" tabIndex={-1}>
          Tasks
        </h3>
        <button
          type="button"
          disabled={tasks.length >= 30}
          onClick={() => change([...tasks, { title: '', done: false, due: today }])}
        >
          + Add task
        </button>
      </header>
      {tasks.map((task, i) => {
        const update = (patch: Partial<BoardTask>) =>
          change(tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)))
        return (
          <fieldset data-task="" key={i} className="round">
            <legend>
              {task.done ? 'Completed' : 'Open'} task {i + 1}
            </legend>
            <div className="pair">
              <label>
                Task title
                <input
                  required
                  pattern=".*\S.*"
                  maxLength={200}
                  value={task.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label>
                Task due
                <input
                  required
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={task.due}
                  onChange={(e) => update({ due: e.target.value, done: false })}
                />
              </label>
            </div>
            <TaskActions {...task} today={today} change={update} />
            <button
              type="button"
              className="alert"
              onClick={() => change(tasks.filter((_, j) => j !== i))}
            >
              Remove task
            </button>
          </fieldset>
        )
      })}
    </>
  )
}
