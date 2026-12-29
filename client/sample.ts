import { exampleRow } from './tracking.ts'
import { blank } from './rules.ts'
export const sample = [
  ['Cedar Labs', 'Backend Engineer', 'Interview', 'C# .NET PostgreSQL AWS'],
  ['Pacific Works', 'Full Stack Developer', 'Applied', 'React TypeScript Node.js SQL'],
  ['Orbit Example', 'Data Engineer', 'Saved', 'Python Spark PostgreSQL AWS'],
  ['Pine Systems', 'Software Engineer II', 'Interview', 'React TypeScript C# .NET'],
  ['Heron Cloud', 'Platform Engineer', 'Applied', 'AWS Python PostgreSQL'],
  ['Fieldstone', 'Senior Developer', 'Offer', 'C# .NET React SQL'],
  ['Blue Peak', 'Product Engineer', 'Saved', 'React TypeScript Node.js'],
  ['Elm Studio', 'Full Stack Engineer', 'Applied', 'React TypeScript PostgreSQL AWS'],
  ['Delta Example', 'API Developer', 'Rejected', 'Java AWS PostgreSQL'],
  ['Northline', 'Cloud Engineer', 'Closed', 'AWS Python'],
  ['Fern Works', 'Backend Developer', 'Applied', 'C# .NET PostgreSQL'],
  ['Daymark', 'Software Developer', 'Saved', 'TypeScript React Java'],
].map(([company, role, stage, jd]) => ({ ...blank, company, role, stage, jd }))

export function sampleBoard() {
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  return sample.map((j, index) => {
    const row = exampleRow(j, undefined, true)
    if (j.stage !== 'Saved') {
      row.resumeId = index % 3 === 0 ? null : index % 2 ? 'backend' : 'fullstack'
      const at = (days: number) => new Date(now.getTime() - days * 86400000).toISOString()
      row.history = [{ stage: 'Applied', at: at(14) }]
      if (j.stage === 'Offer') row.history.push({ stage: 'Interview', at: at(7) })
      if (j.stage !== 'Applied') row.history.push({ stage: j.stage, at: at(2) })
    }
    if (j.stage === 'Interview')
      row.rounds = [
        {
          kind: 'Coding',
          date: today,
          status: 'Scheduled',
          notes: '',
          outcome: '',
          followUp: 'Send a thank-you note',
          due: today,
        },
      ]
    return row
  })
}
