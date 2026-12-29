import { useLayoutEffect, useRef } from 'react'
import type { Job } from './rules.ts'

export function EditorConfirmation({
  action,
  initial,
  keep,
  confirm,
  row,
}: {
  row?: import('./rules.ts').ApplicationRow
  action: 'discard' | 'delete'
  initial: Job
  keep: () => void
  confirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const deleting = action === 'delete'
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Closing before unmount restores focus to the control that opened this prompt.
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="editor-confirm"
      role="alertdialog"
      aria-labelledby="confirm-heading"
      aria-describedby="confirm-description"
      onCancel={(event) => {
        event.preventDefault()
        keep()
      }}
    >
      <h2 id="confirm-heading">{deleting ? 'Delete application?' : 'Discard unsaved changes?'}</h2>
      <p id="confirm-description">
        {deleting
          ? 'This will permanently delete ' +
            initial.role +
            ' at ' +
            initial.company +
            ', including all interviews, tasks, notes, submission copies and reapplication dates. Library documents stay. Export copies before deletion.'
          : 'Your changes will be lost. Keep editing to review or save them.'}
      </p>
      {deleting && row && (
        <p>
          {row.rounds.length} interviews · {row.tasks?.length ?? 0} tasks ·{' '}
          {row.packets?.length ?? 0} submission copies
        </p>
      )}
      <footer>
        <button type="button" onClick={keep}>
          Keep editing
        </button>
        <button type="button" className="danger" onClick={confirm}>
          {deleting ? 'Delete application' : 'Discard changes'}
        </button>
      </footer>
    </dialog>
  )
}
