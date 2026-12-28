import * as React from 'react'
import {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {duplicate, hits, link, norm, nameError} from './web/rules.js'

// Only the Pages build defines this constant. Local clients retain the private board.
declare const SHORTLIST_DEMO: boolean
const publicDemo = typeof SHORTLIST_DEMO !== 'undefined' && SHORTLIST_DEMO

const stages = ['Saved','Applied','Interview','Offer','Rejected','Closed']
const colors = ['#6774ce','#238676','#e49c43','#95ba53','#cb6870','#98a3ad']
const blank = {company:'', role:'', stage:'Saved', url:'', until:'', jd:'', notes:''}
type Job = typeof blank
type Board = {revision:string, jobs:Job[]}

const sample = [
  ['Cedar Labs','Backend Engineer','Interview','C# .NET PostgreSQL AWS'],
  ['Pacific Works','Full Stack Developer','Applied','React TypeScript Node.js SQL'],
  ['Orbit Example','Data Engineer','Saved','Python Spark PostgreSQL AWS'],
  ['Pine Systems','Software Engineer II','Interview','React TypeScript C# .NET'],
  ['Heron Cloud','Platform Engineer','Applied','AWS Python PostgreSQL'],
  ['Fieldstone','Senior Developer','Offer','C# .NET React SQL'],
  ['Blue Peak','Product Engineer','Saved','React TypeScript Node.js'],
  ['Elm Studio','Full Stack Engineer','Applied','React TypeScript PostgreSQL AWS'],
  ['Delta Example','API Developer','Rejected','Java AWS PostgreSQL'],
  ['Northline','Cloud Engineer','Closed','AWS Python'],
  ['Fern Works','Backend Developer','Applied','C# .NET PostgreSQL'],
  ['Daymark','Software Developer','Saved','TypeScript React Java']
].map(([company,role,stage,jd])=>({...blank,company,role,stage,jd}))

function cooldown(jobs:Job[], company:string) {
  const now = new Date()
  now.setHours(0,0,0,0)
  return jobs.filter(j=>norm(j.company)===norm(company) &&
    new Date(j.until+'T00:00:00')>now).map(j=>j.until).sort().pop()
}

type Field = 'company' | 'role' | 'url'
function fieldError(job:Job, field:Field) {
  if (field!=='url') return nameError(job[field],field)
  try { link(job.url.trim()); return '' }
  catch { return 'Use a complete posting URL, e.g. https://example.org/jobs/123.' }
}

function validate(job:Job) {
  if (!job || Object.keys(blank).some(k=>typeof job[k as keyof Job] !== 'string'))
    throw Error('Missing application fields.')
  const issue = nameError(job.company,'company') || nameError(job.role,'role')
  if (issue) throw Error(issue)
  if (!job.company.trim() || !job.role.trim() || !stages.includes(job.stage) ||
      job.company.length>120 || job.role.length>160 || job.jd.length>100000 ||
      job.notes.length>20000 || job.url.length>4096)
    throw Error('Check the company, role, stage and field lengths.')
  if (job.until && (!/^\d{4}-\d{2}-\d{2}$/.test(job.until) ||
      new Date(job.until+'T00:00:00Z').toISOString().slice(0,10)!==job.until))
    throw Error('Invalid reapplication date.')
  if (job.url) {
    const url = new URL(link(job.url))
    if (url.username || url.password) throw Error('Remove credentials from the posting URL.')
  }
}

function Overview({jobs, stage, skill, filter}:{
  jobs:Job[],stage:string,skill:string,filter:(stage:string,skill:string)=>void
}) {
  const totals = stages.map(s=>jobs.filter(j=>j.stage===s).length)
  const counts = new Map<string,number>()
  for (const job of jobs) {
    for (const name of hits(job.jd)) counts.set(name,(counts.get(name)??0)+1)
  }
  const top = [...counts].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,5)
  let angle = 0
  const wedges = totals.map((n,i)=>{
    const start = angle
    angle += 360*n/(jobs.length||1)
    return colors[i]+' '+start+'deg '+angle+'deg'
  })
  return <section className="charts">
    <article>
      <h2>Application stages</h2>
      <div className="distribution">
        <button className="ring" aria-label="Clear chart filters" onClick={()=>filter('','')}
          style={{background:jobs.length?'conic-gradient('+wedges.join(',')+')':'#eef1f2'}}>
          <span><b>{jobs.length}</b>total</span>
        </button>
        <div className="legend">{stages.map((s,i)=>
          <button key={s} aria-pressed={stage===s} onClick={()=>filter(stage===s?'':s,skill)}>
            <i style={{background:colors[i]}}/>{s}<strong>{totals[i]}</strong>
          </button>)}</div>
      </div>
    </article>
    <article>
      <h2>Most requested skills</h2>
      <p>Number of postings mentioning each skill</p>
      {top.length===0 && <p>Add a job description to see skill counts.</p>}
      {top.map(([s,n])=><button key={s} className="bar" aria-pressed={skill===s}
        onClick={()=>filter(stage,skill===s?'':s)}>
        {s}<span><i style={{width:(100*n/top[0][1])+'%'}}/></span><b>{n}</b>
      </button>)}
    </article>
  </section>
}

function Editor({initial,others,close,submit,remove}:{
  initial:Job,others:Job[],close:()=>void,submit:(j:Job)=>void,remove?:()=>void
}){
  const ref=useRef<HTMLDialogElement>(null)
  const [job,set]=useState(initial)
  const [touched,touch]=useState<Partial<Record<Field,boolean>>>({})
  const [error,warn]=useState('')
  useEffect(()=>{ref.current?.showModal()},[])
  const props=(k:keyof Job)=>({value:job[k],onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>{
    set({...job,[k]:e.target.value})
    warn('')
  }})
  function input(field:Field,label:string,limit:number) {
    const message=touched[field] ? fieldError(job,field) : ''
    return <div>
      <label htmlFor={field} style={{display:'block'}}>{label}</label>
      <input id={field} name={field} style={{width:'100%'}} {...props(field)}
        required={field!=='url'} maxLength={limit} type={field==='url'?'url':'text'}
        placeholder={field==='url'?'https://example.org/jobs/123':undefined}
        aria-invalid={!!message} aria-describedby={message?field+'-error':undefined}
        onBlur={()=>touch(previous=>({...previous,[field]:true}))}/>
      {message && <p id={field+'-error'} className="alert" role="alert">{message}</p>}
    </div>
  }
  const until=cooldown(others,job.company)
  return <dialog ref={ref} onCancel={close} aria-label="Application editor">
    <form noValidate onSubmit={e=>{
      e.preventDefault()
      touch({company:true,role:true,url:true})
      const invalid=(['company','role','url'] as const).find(field=>fieldError(job,field))
      if(invalid){
        ref.current?.querySelector<HTMLInputElement>('#'+invalid)?.focus()
        return
      }
      const date=e.currentTarget.querySelector<HTMLInputElement>('input[type=date]')
      if(date && !date.reportValidity())return
      try {
        const next={...job,company:job.company.trim(),role:job.role.trim(),url:job.url.trim()}
        validate(next)
        if (others.some(j=>duplicate(j,next))) throw Error('Already tracked. Check the original posting.')
        submit(next)
      } catch(err){warn((err as Error).message)}
    }}>
      <header><h2>{remove?'Edit application':'New application'}</h2>
        <button type="button" onClick={close}>Cancel</button></header>
      {input('company','Company',120)}
      {until && <p className="alert">Company cooldown until {until}</p>}
      {input('role','Role',160)}
      {input('url','Posting URL',4096)}
      <div className="pair"><label>Stage<select {...props('stage')}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Reapply from<input type="date" {...props('until')}/></label></div>
      <label>Job description<textarea rows={4} {...props('jd')}/></label>
      <p>{hits(job.jd).join(' · ')||'Paste a description to identify skill keywords.'}</p>
      <label>Notes<textarea rows={2} {...props('notes')}/></label>
      <p className="alert" role="alert">{error}</p>
      <footer>{remove && <button type="button" className="alert" onClick={remove}>Delete</button>}
        <button className="primary">Save application</button></footer>
    </form>
  </dialog>
}

function App(){
  const [demo,mode]=useState(true)
  const [examples,update]=useState(sample)
  const [board,setBoard]=useState<Board|null>(null)
  const [busy,lock]=useState(false)
  const [notice,say]=useState('')
  const [stage,byStage]=useState('')
  const [skill,bySkill]=useState('')
  const [query,search]=useState('')
  const [editing,edit]=useState<number|null>(null)
  const file=useRef<HTMLInputElement>(null)
  const jobs=demo?examples:board?.jobs??[]
  const filter=(s='',k='')=>{byStage(s);bySkill(k)}
  function reset(){filter();search('')}

  async function open(isDemo:boolean){
    if(publicDemo || busy)return
    reset()
    say('')
    if(!isDemo){
      lock(true)
      try{
        const res=await fetch('/api/board',{cache:'no-store'})
        if(!res.ok)throw Error()
        setBoard(await res.json())
      }catch{say('Could not load your board. Start the local API and try again.');return}
      finally{lock(false)}
    }
    mode(isDemo)
  }

  async function save(next:Job[],message=''){
    if(busy)return
    if(publicDemo || demo){update(next);edit(null);say(message);return}
    lock(true)
    try{
      const res=await fetch('/api/board',{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:board?.revision,jobs:next})
      })
      if(res.status===409)throw Error('Another tab saved first. Copy your edits, then reload My board.')
      if(!res.ok)throw Error('Save rejected. Check duplicate URLs, field sizes and dates.')
      setBoard(await res.json())
      edit(null)
      say(message||'Saved')
    }catch(e){
      const reason=(e as Error).message
      say('Changes were not saved. '+reason)
      if(editing!==null)window.alert(reason)
    }finally{lock(false)}
  }

  function backup(){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(jobs,null,2)],{type:'application/json'}))
    a.download='shortlist.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }

  async function restore(input:HTMLInputElement){
    const item=input.files?.[0]
    input.value=''
    if(!item)return
    lock(true)
    try{
      const incoming=JSON.parse(await item.text())
      if(!Array.isArray(incoming)||incoming.length>2000)throw Error()
      const merged=[...jobs]
      for(const j of incoming){
        validate(j)
        if(!merged.some(x=>duplicate(x,j)))merged.push(j)
      }
      await save(merged,'Imported '+(merged.length-jobs.length)+' applications. Duplicates skipped.')
    }catch{say('Invalid backup. No applications imported.')}
    finally{lock(false)}
  }

  const visible=jobs.map((j,i)=>({j,i})).filter(({j})=>
    (!stage||stage===j.stage)&&(!skill||hits(j.jd).includes(skill))&&
    norm([j.company,j.role,j.notes].join(' ')).includes(norm(query)))
  return <>
    <nav><div><strong><span>✓</span> Shortlist</strong>
      {publicDemo ? <div className="controls">
        <button onClick={()=>{update(sample);reset();say('Sample data restored.')}}>Reset demo</button>
        <a href="https://github.com/harryyang98/Shortlist" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div> : <div className="switch">{['Sample board','My board'].map((s,i)=>
        <button key={s} disabled={busy} aria-pressed={demo===(i===0)} onClick={()=>open(i===0)}>{s}</button>)}</div>}
    </div></nav>
    <main aria-busy={busy}>
      <header><div><h1>Application dashboard</h1>
        <p>{publicDemo?'Interactive demo · Use fictional data only. Changes disappear on refresh.':demo?'Fictional sample data · Resets on refresh':'Personal data · Saved on your local server'}</p></div>
        <button className="primary" disabled={busy} onClick={()=>edit(-1)}>+ Add job</button></header>
      <div role="status">{busy?'Working…':notice}</div>
      <Overview jobs={jobs} stage={stage} skill={skill} filter={filter}/>
      <article className="list">
        <header><h2>Applications <small>{visible.length}</small></h2>
          <div className="controls">
            <input type="search" placeholder="Search company, role or notes" aria-label="Search" value={query} onChange={e=>search(e.target.value)}/>
            <select value={stage} aria-label="Filter stage" onChange={e=>byStage(e.target.value)}>
              <option value="">All stages</option>{stages.map(s=><option key={s}>{s}</option>)}
            </select>
          </div>
        </header>
        {(skill||stage||query)&&<button className="clear" onClick={reset}>Clear filters {skill} ×</button>}
        {!visible.length&&<p>{jobs.length?'No results for these filters.':publicDemo?'Add a job or reset the demo.':'Add your first job or import a Shortlist JSON backup.'}</p>}
        {visible.map(({j,i})=>{
          const until=cooldown(jobs,j.company)
          return <div className="row" key={i}>
            <div className="company"><b style={{color:colors[i%4]}}>{j.company.slice(0,2).toUpperCase()}</b>
              <div><strong>{j.role}</strong><br/>
                {j.url?<a href={j.url} target="_blank" rel="noopener noreferrer">{j.company} ↗</a>:j.company}
                {until&&<div className="alert">Reapply from {until}</div>}
              </div>
            </div>
            <div className="tags">{hits(j.jd).slice(0,3).map(s=><span key={s}>{s}</span>)}</div>
            <select disabled={busy} aria-label={j.company+' stage'} value={j.stage}
              style={{borderLeft:'4px solid '+colors[stages.indexOf(j.stage)]}}
              onChange={e=>save(jobs.map(x=>x===j?{...j,stage:e.target.value}:x))}>
              {stages.map(s=><option key={s}>{s}</option>)}
            </select>
            <button disabled={busy} onClick={()=>edit(i)}>Edit</button>
          </div>
        })}
        {!publicDemo && <footer><button onClick={backup}>Export JSON</button>
          <button disabled={busy} onClick={()=>file.current?.click()}>Import JSON</button>
          <input hidden ref={file} type="file" accept=".json" onChange={e=>restore(e.target)}/></footer>}
      </article>
    </main>
    {editing!==null&&<Editor initial={jobs[editing]??blank} others={jobs.filter((_,i)=>i!==editing)}
      close={()=>edit(null)} submit={j=>{reset();save(editing<0?[j,...jobs]:jobs.map((x,i)=>i===editing?j:x))}}
      remove={editing<0?undefined:()=>{if(confirm('Delete this application and its cooldown?'))save(jobs.filter((_,i)=>i!==editing))}}/>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
