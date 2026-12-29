import { hits } from './rules.ts'
const questions: Record<string, string[]> = {
  'Recruiter screen': [
    'Why this role now?',
    'Which constraints should you clarify before the next round?',
  ],
  'Online assessment': [
    'Which edge cases will you check first?',
    'How will you divide time between tasks and tests?',
  ],
  'Technical phone': ['How did you diagnose a production issue?', 'How did you verify the fix?'],
  Coding: [
    'Which assumptions should you confirm before coding?',
    'How does your approach scale in time and memory?',
    'Which test exposes a boundary error?',
  ],
  'System design': [
    'What load and latency targets matter?',
    'What happens when a dependency fails?',
    'How would you migrate without downtime?',
  ],
  Behavioral: [
    'When did you disagree with a teammate?',
    'How did you respond to difficult feedback?',
  ],
  'Hiring manager': [
    'How did you prioritize competing requests?',
    'What outcome did you own and measure?',
  ],
  Final: ['What would success look like after 90 days?', 'Which questions remain about the team?'],
  Other: ['Which example demonstrates your impact?', 'What would you do differently today?'],
}
export function prompts(kind: string, jd: string) {
  return [
    ...(questions[kind] ?? questions.Other),
    ...hits(jd)
      .slice(0, 4)
      .map((skill) => 'Where have you used ' + skill + ', and what trade-off did you make?'),
  ]
}
export const debrief =
  'Debrief\nQuestions asked: \nWhat went well: \nWhat to improve: \nNext practice: '
export function appendNote(notes: string, addition: string) {
  const next = notes + (notes ? '\n\n' : '') + addition
  return next.length <= 4000 ? next : null
}
