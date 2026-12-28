import {hits, norm, link, duplicate, nameError} from './rules.js'
const el=id=>document.getElementById(id)
function append(parent,tag,value,cls=''){let n=document.createElement(tag);n.textContent=value;n.className=cls;parent.append(n);return n}

const stages=['Saved','Applied','Interview','Offer','Rejected','Closed'],form=el('job'),f=form.elements
function options(node){stages.forEach(s=>node.add(new Option(s,s)))}
options(f.stage);options(el('filter'))
const sample=[['Cedar Labs','Backend Engineer','Interview','C# .NET PostgreSQL AWS'],['Pacific Works','Full Stack Developer','Saved','React TypeScript Node.js'],['Orbit Example','Data Engineer','Applied','Spark SQL Python']].map(([company,role,stage,jd])=>({company,role,stage,jd,url:'',until:'',notes:''}))
let demo=true,jobs=[],index=-1,examples=structuredClone(sample),revision,loading=false
let chart
function validate(data){
 if(!Array.isArray(data)||data.some(j=>!j||['company','role','url','stage','until','jd','notes'].some(k=>typeof j[k]!=='string')||nameError(j.company,'company')||nameError(j.role,'role')||!stages.includes(j.stage)||(j.until&&!/^\d{4}-\d\d-\d\d$/.test(j.until))||(j.url&&!link(j.url))))throw Error('Invalid backup')
 return data
}
async function save(){
 if(demo){ render(); return }
 const board = {jobs,revision}
 loading=true
 el('tracker').inert=true
 try{
  const response=await fetch('/api/board',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(board)})
  if(!response.ok)throw Error(response.status===409?'Another tab saved first. Reload to fetch its changes.':'Save failed. Check for duplicates, invalid fields or oversized entries.')
  revision=(await response.json()).revision
  el('notice').textContent='Saved'
 }catch(error){
  el('notice').textContent=error.message+' Unsaved changes remain here. Export before reloading.'
 }finally{
  loading=false
  el('tracker').inert=false
  render()
  if(location.hash!=='#tracker')route()
 }
}
function cooldown(company,skip=-1){
 let today=new Date();today.setHours(0,0,0,0)
 return jobs.filter((j,i)=>i!==skip&&norm(j.company)===norm(company)&&new Date(j.until+'T00:00:00')>today).map(j=>j.until).sort().pop()
}
function validLink(url){try{return !!link(url)}catch{return false}}
function render(){
 const rows=el('rows'),summary=el('summary');rows.replaceChildren();if(!chart)summary.replaceChildren()
 if(chart) chart(stages,jobs,el('filter').value,stage=>{el('filter').value=stage;render()})
 else for(const stage of stages){
  const tile=append(summary,'button',stage)
  append(tile,'b',jobs.filter(j=>j.stage===stage).length)
  tile.onclick=()=>{el('filter').value=el('filter').value===stage?'':stage;render()}
 }
 jobs.forEach((j,i)=>{
 if((el('filter').value&&j.stage!==el('filter').value)||!norm([j.company,j.role,j.notes].join(' ')).includes(norm(el('search').value)))return
 const row=append(rows,'article','','row flex'),info=append(row,'div','')
 append(info,'h3',j.company+' · '+j.role)
 if(j.url && validLink(j.url)){let a=append(info,'a','View posting ↗');a.href=link(j.url);a.target='_blank';a.rel='noopener noreferrer'}
 const until=cooldown(j.company);if(until)append(info,'p','Reapply from '+until,'warn')
 if(j.jd)append(info,'p','Skill keywords · '+(hits(j.jd).join(', ')||'No matches'))
 if(j.notes)append(info,'p',j.notes)
 const select=append(row,'select','');options(select);select.value=j.stage;select.setAttribute('value',j.stage);select.setAttribute('aria-label',j.company+' stage');select.onchange=()=>{j.stage=select.value;save()}
 append(row,'button','Edit','alt').onclick=()=>edit(i)
 })
 if(!rows.children.length)append(rows,'p',jobs.length?'No matching jobs.':'Add your first job to start tracking applications.')
}
async function route(){
 if(loading)return
 demo=location.hash!=='#tracker'
 document.querySelectorAll('nav a').forEach(a=>a.toggleAttribute('aria-current',a.hash===(demo?'#demo':'#tracker')))
 el('notice').textContent=''
 el('filter').value=el('search').value=''
 el('tracker').inert=false
 if(demo){
  jobs=examples
  el('mode').textContent='Sample board · Fictional data. Changes reset on reload.'
 }else{
  loading=true
  el('tracker').inert=true
  el('mode').textContent='Loading your board…'
  try{
   const response=await fetch('/api/board',{cache:'no-store'})
   if(!response.ok)throw Error()
   const board=await response.json()
   jobs=board.jobs
   revision=board.revision
   el('mode').textContent='Personal board · Stored on your local server.'
   el('tracker').inert=false
  }catch{
   jobs=[]
   el('mode').textContent='Board unavailable. Start the ASP.NET server and refresh.'
  }finally{loading=false}
  if(location.hash!=='#tracker')return route()
 }
 render()
}
function read(){return Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]))}
function check(){
 const j=read(),until=cooldown(j.company,index)
 el('match').textContent='Skill keywords · '+(hits(j.jd).join(', ')||'No matches yet')
 let msg=nameError(j.company,'company')||nameError(j.role,'role')
 try{link(j.url);if(!msg&&jobs.some((x,i)=>i!==index&&duplicate(j,x)))msg='Already tracked. Edit the existing job or use distinct posting URLs.'}catch{msg='Enter a valid HTTP or HTTPS address.'}
 el('warning').textContent=msg||(until?'Company cooldown · Reapply from '+until:'')
 return !msg
}
function edit(i){index=i;form.reset();if(i>=0)for(const k of ['company','role','stage','url','until','jd','notes'])f[k].value=jobs[i][k]
 el('remove').hidden=i<0;check();if(i<0)el('warning').textContent='';el('editor').showModal();el('editor').scrollTop=0}
el('add').onclick=()=>edit(-1);el('cancel').onclick=()=>el('editor').close()
form.oninput=check;form.onsubmit=e=>{e.preventDefault();if(!check())return;if(index<0)jobs.unshift(read());else jobs[index]=read();el('editor').close();el('filter').value=el('search').value='';save()}
el('remove').onclick=()=>{if(confirm('Delete this job and its cooldown record?')){jobs.splice(index,1);el('editor').close();save()}}
el('search').oninput=el('filter').onchange=render
el('backup').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(jobs,null,2)],{type:'application/json'}));a.download='shortlist.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
el('restore').onclick=()=>el('file').click()
el('file').onchange=async e=>{const file=e.target.files[0];if(!file)return;const target=jobs;try{const items=validate(JSON.parse(await file.text()));if(target!==jobs)return;let count=0;for(const j of items)if(!jobs.some(x=>duplicate(x,j))){jobs.push(j);count++}save();el('notice').textContent+=' Imported '+count+' jobs. Duplicates skipped.'}catch{alert('Could not read this Shortlist backup.')}e.target.value=''}
if(document.querySelector('meta[name=dashboard]')){
 const module=await import('./dashboard.js')
 chart=module.mount(el('summary'))
}
window.onhashchange=()=>{el('editor').close();route()};route()
