const get=id=>document.getElementById(id)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const time=b=>new Date(b.observed_at).toISOString().slice(11,19)
const feed=new EventSource('/api/live')
let latest, paused=false
feed.onerror=()=>{get('state').textContent='Reconnecting…';get('scenario').disabled=true}
feed.onmessage=e=>{
 latest=JSON.parse(e.data)
 get('state').textContent='● Connected'
 get('scenario').disabled=latest.public
 document.querySelector('label[for=scenario]').textContent=latest.public?'Auto demo':'Traffic'
 if(document.activeElement!==get('scenario'))get('scenario').value=latest.mode
 if(!paused)paint(latest.history)
}
get('scenario').onchange=async e=>{
 try{
  const response=await fetch('/api/scenario/'+e.target.value,{method:'POST'})
  if(!response.ok)throw Error()
  if(paused)get('pause').click()
  get('caption').textContent='Traffic mode changed. Waiting for the next batch…'
 }catch{get('state').textContent='Could not change traffic'}
}
get('pause').onclick=()=>{
 paused=!paused
 get('pause').textContent=paused?'Resume live':'Pause view'
 if(!paused&&latest)paint(latest.history)
}
function paint(history){
 const b=history[0], alerts=b.metrics.filter(m=>m.anomaly), incidents=history.filter(x=>x.findings.length)
 get('caption').textContent='PostgreSQL · '+(b.source==='simulator'?'Synthetic traffic':'API traffic')+' · Batch #'+b.id+' · '+time(b)+' UTC'
 const cards=b.metrics.map(m=>`<article><div class="metric">${esc(m.service)}<b class="push tag ${m.anomaly?'ERROR':'INFO'}">${m.anomaly?'ALERT':m.count<20?'LOW DATA':'NO ALERT'}</b></div>
 <div class=num>${m.p95} <small>ms p95</small></div><p>${m.errors}% errors · ${m.count} spans</p><small>Model margin ${m.margin}</small></article>`).join('')
 const diagnosis=b.findings.map(f=>`<article class=incident><h2>Likely source · ${esc(f.service)} · HTTP ${f.status}</h2>
 <p>${esc(f.reason)}. Matched ${f.hits} of ${f.total} failed gateway traces in this batch.</p>
 <p>${esc(f.advice)}</p><button class=link onclick="inspectBatch(${b.id},'${f.trace}')">Inspect trace ${f.trace} →</button></article>`).join('')
 const bars=history.slice().reverse().map(x=>{
  const rate=Math.max(...x.metrics.map(m=>m.errors))
  return `<button aria-label="Batch ${x.id}" title="${time(x)} UTC · ${rate}% peak errors" style="height:${rate}%;background:${x.findings.length?'var(--red)':x.metrics.some(m=>m.anomaly)?'var(--yellow)':'var(--mint)'}" onclick="inspectBatch(${x.id})"></button>`
 }).join('')
 get('body').innerHTML=`<div class=cards>${cards}</div>${diagnosis||`<article class=good><h2>${alerts.length?'Unusual metrics · insufficient trace evidence':'No correlated incident detected'}</h2><p>Alerts require a negative model margin and repeated slow errors. Attribution requires matching gateway traces.</p></article>`}
 <article><div class="row wrap"><h2>Highest service error rate</h2><small class=push>0–100% · Last ${history.length} batches</small></div><div class=timeline>${bars}</div><div class="row wrap"><small>${time(history.at(-1))}</small><small class=push>${time(b)} UTC</small></div>
 <p>Green denotes normal activity, amber a confirmed alert and red a correlated incident. Select a bar to see events.</p><button class=link onclick="inspectBatch(${b.id})">Explore current batch →</button></article>
 <article class=table><h2 class=section>Recent suspected origins</h2>${incidents.length?`<div class=scroll><table><thead><tr><th>UTC</th><th>Source</th><th>Likely origin</th><th>Evidence</th><th>Traces</th></tr></thead><tbody>${incidents.flatMap(x=>x.findings.map(f=>`<tr><td>${time(x)}</td><td>${x.source}</td><td>${f.service}</td><td>${esc(f.reason)}</td><td><button class=link onclick="inspectBatch(${x.id},'${f.trace}')">${f.hits} matches ↗</button></td></tr>`)).join('')}</tbody></table></div>`:'<p class=section>Select Payment timeouts to simulate an incident.</p>'}</article>`
}
async function inspectBatch(key,trace){
 const d=document.querySelector('dialog')
 d.innerHTML='<button onclick="this.closest(\'dialog\').close()">Close</button><p>Loading events…</p>'
 if(!d.open)d.showModal()
 try{
  const response=await fetch('/api/batches/'+key)
  if(!response.ok)throw Error()
  const b=await response.json()
  d.innerHTML=`<div class=row><h2>Batch #${key} · ${time(b)} UTC</h2><button class=push onclick="this.closest('dialog').close()">Close</button></div>
  ${trace?`<button class=link onclick="inspectBatch(${key})">Show all events</button>`:''}
  <div class=scroll><table><thead><tr><th>Trace</th><th>Service</th><th>Status</th><th>Latency</th><th>Message</th></tr></thead><tbody>${b.events.filter(e=>!trace||e.trace===trace).map(e=>`<tr><td><button class=link onclick="inspectBatch(${key},'${e.trace}')">${e.trace}</button></td><td>${e.service}</td><td class="${e.status>=500?'ERROR':'INFO'}">${e.status}</td><td>${e.latency_ms} ms</td><td>${esc(e.message)}</td></tr>`).join('')}</tbody></table></div>`
 }catch{d.querySelector('p').textContent='Batch unavailable or expired.'}
}
