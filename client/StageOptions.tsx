import { createContext, useContext } from 'react'
import { standardStages, kindOf } from './stages.ts'
export const StageContext = createContext(standardStages)
export function useStageName() {
  const options = useContext(StageContext)
  return (id: string) => options.find((o) => o.id === id)?.name ?? kindOf(id)
}
export function StageChoices() {
  const options = useContext(StageContext)
  return (
    <>
      {options.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </>
  )
}
