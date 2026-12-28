const skills={'C#':'c#|c sharp','.NET':'(?:asp)?[.]net','React':'react(?:js)?','TypeScript':'typescript','JavaScript':'javascript','Node.js':'node[.]?js','PostgreSQL':'postgres(?:ql)?','SQL':'sql','AWS':'aws|amazon web services','Spark':'spark','Java':'java','Python':'python','Cypress':'cypress','MongoDB':'mongodb','Redux':'redux'}

function hits(s){return Object.keys(skills).filter(k=>new RegExp('(?:^|[^a-z0-9])(?:'+skills[k]+')(?=$|[^a-z])','i').test(s))}

const norm=s=>s.trim().toLowerCase().replace(/\s+/g,' ')

// Compare a normalized copy. Preserve the spelling users enter.
function nameError(value, field) {
  const company = field === 'company'
  const label = company ? 'company name' : 'job title'
  const example = company ? 'Cedar Labs' : 'QA Engineer'
  const clean = value.normalize('NFKC').replace(/\p{Cf}/gu,'').trim()
  if (!clean) return 'Enter a '+label+'.'
  if (value.length > (company ? 120 : 160)) return 'Shorten the '+label+'.'
  if (/[\p{Cc}<>]|(?:https?:\/\/|www\.)/iu.test(value))
    return 'Use a '+label+' without links, markup or line breaks.'
  if (!/\p{L}/u.test(clean))
    return 'Include a letter in the '+label+'.'
  const token = clean.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  if (/^(?:test|tetst|tset|testtest|testing|testcompany|testrole|testjob|dummy|placeholder|asdf(?:gh(?:jkl)?)?|qwerty(?:uiop)?|abc123|none|null|undefined|tbd|companyname|jobtitle)\d*$/u.test(token)
      || /^n\s*\/\s*a$/i.test(clean) || /^(.)\1{2,}$/u.test(token)
      || (company ? token==='company' : ['role','job','title'].includes(token)))
    return 'Replace the placeholder with a '+label+', e.g. '+example+'.'
  if (!company && /^[a-z]$/i.test(token)) return 'Enter a job title, e.g. QA or Developer.'
  return ''
}

function link(s) {
  if (!s) return ''
  if (!/^https?:\/\/[^/\s]/i.test(s) || /[\s\\]/.test(s) || s.length>4096)
    throw Error('Enter a full posting URL starting with https:// or http://.')
  const u=new URL(s)
  const labels=u.hostname.split('.')
  if (u.username || u.password || labels.length<2 || u.hostname.length>253 ||
      labels.some(x=>! /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i.test(x)))
    throw Error('Enter a valid posting domain without credentials.')
  u.hash=''
  for (const key of [...u.searchParams.keys()])
    if (/^utm_/i.test(key)) u.searchParams.delete(key)
  u.searchParams.sort()
  u.pathname=u.pathname.replace(/\/+$/,'')
  return u.href.replace(/\/$/,'')
}

function duplicate(a,b) {
  if (a.url && b.url) {
    // Legacy boards may contain obsolete links. Allow correcting them one by one.
    try { return link(a.url)===link(b.url) } catch { return a.url===b.url }
  }
  return norm(a.company)===norm(b.company) && norm(a.role)===norm(b.role)
}
export {hits, norm, link, duplicate, nameError}
