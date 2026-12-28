import { useLayoutEffect, useRef } from 'react'
import type { Job } from './rules.ts'

export function EditorConfirmation({
  action,
  initial,
  keep,
  confirm,
}: {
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
            ', including its notes and reapplication date.'
          : 'Your changes will be lost. Keep editing to review or save them.'}
      </p>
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
