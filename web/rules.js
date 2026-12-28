const skills={'C#':'c#|c sharp','.NET':'(?:asp)?[.]net','React':'react(?:js)?','TypeScript':'typescript','JavaScript':'javascript','Node.js':'node[.]?js','PostgreSQL':'postgres(?:ql)?','SQL':'sql','AWS':'aws|amazon web services','Spark':'spark','Java':'java','Python':'python','Cypress':'cypress','MongoDB':'mongodb','Redux':'redux'}

function hits(s){return Object.keys(skills).filter(k=>new RegExp('(?:^|[^a-z0-9])(?:'+skills[k]+')(?=$|[^a-z])','i').test(s))}

const norm=s=>s.trim().toLowerCase().replace(/\s+/g,' ')

function link(s){if(!s)return '';let u=new URL(s);if(!['https:','http:'].includes(u.protocol))throw Error('Invalid URL');u.hash='';for(const k of [...u.searchParams.keys()])if(k.startsWith('utm_'))u.searchParams.delete(k);return u.href.replace(/\/$/,'')}

function duplicate(a,b){return (a.url&&link(a.url)===link(b.url))||(norm(a.company)===norm(b.company)&&norm(a.role)===norm(b.role)&&(!a.url||!b.url))}
export {hits, norm, link, duplicate}
