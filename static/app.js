const $=s=>document.querySelector(s), main=$('main'), fmt=n=>n.toLocaleString('en-US')
const icons=['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z','M3 5h18M3 12h18M3 19h18','M4 6l6 6-6 6M12 18h8','M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6','M2 12h5l4-9 4 18 3-9h4','M12 3 2 21h20zM12 10v4m0 3v.3','M12 2a10 10 0 1 0 .01 0M12 6v6l4 2','M4 4h16v6H4zM4 14h16v6H4zM8 7h1M8 17h1']
const icon=i=>`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[i]}"/></svg>`
const colors=['#42d5b4','#f8bc60','#ff7389','#87aaff','#bb9bff','#63d2f4'],levels=['INFO','WARN','ERROR'],pages=['Overview','Log explorer','SQL lab']
let db,services,page=0,hours=24,service='',level='',term='',offset=0,interval=null
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function query(sql,params=[]){const stmt=db.prepare(sql),rows=[]
 try{stmt.bind(params);while(stmt.step())rows.push(stmt.get())}finally{stmt.free()}return rows}
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
function filter(){
 let [a,b]=interval||[1440-hours*60,1440],sql=' WHERE time>=? AND time<?',args=[clock(a),clock(b)]
 for(const [key,v] of [['service',service],['level',level]])if(v){sql+=' AND '+key+'=?';args.push(v)}
 if(term){sql+=' AND instr(lower(message||" "||service||" "||status),lower(?))';args.push(term)}
 return [sql,args]
}
function logs(fields,suffix=''){let [where,args]=filter();return query('SELECT '+fields+' FROM logs'+where+' '+suffix,args)}
function select(name,opts,val,handler){return `<select aria-label="${name}" onchange="${handler}">${opts.map(([v,t])=>`<option value="${v}" ${v==val?'selected':''}>${t}</option>`).join('')}</select>`}
function resetAll(){hours=24;service='';go(0)}
function go(i){interval=null;term=level='';offset=0;page=i;render()}
function explore(s=service,t=null,l=''){page=1;service=s;interval=t;level=l;term='';offset=0;render()}
function render(){
 $('nav').innerHTML=pages.map((p,i)=>`<button class="${page===i?'on':''}" onclick="go(${i})">${icon(i)}${p}</button>`).join('')
 $('.tip').hidden=true
 main.innerHTML=`<div class=title><div><h1>${page?pages[page]:'System overview'}</h1><p>${page===2?'Query the full SQLite snapshot independently of dashboard filters.':'Dec 25, 2026 · UTC · Synthetic data'}</p></div>${page===2?'':`<div class="row wrap">${select('Service',[['','All services'],...services.map(x=>[x,x])],service,'service=this.value;offset=0;render()')}${select('Time range',[...(interval?[['slice',interval.map(clock).join(' – ')]]:[]),...[1,6,12,24].map(x=>[x,x===1?'Last hour':'Last '+x+' hours'])],interval?'slice':hours,'interval=null;hours=+this.value;offset=0;render()')}<button class=primary onclick="download()">${icon(3)} Export CSV</button></div>`}</div>`
 if(page===2)return lab()
 if(!page)overview()
 main.insertAdjacentHTML('beforeend',`<article class=table><div class="row section wrap">${page?`<input type=search placeholder="Search messages, services or status codes" value="${esc(term)}" oninput="term=this.value;offset=0;table()">${select('Severity',[['','All levels'],...levels.map(x=>[x,x])],level,'level=this.value;offset=0;table()')}<button onclick="service='';hours=24;go(1)">Reset</button>`:'<h2>Recent logs</h2><button class="push link" onclick="go(1)">View all logs →</button>'}</div><div id=rows></div></article>`)
 table()
}
function spark(data,c,i){
 let max=Math.max(...data,1),min=Math.min(...data),pts=data.map((v,k)=>[k*110/(data.length-1),31-27*(v-min)/(max-min||1)].join(',')).join(' ')
 return `<svg class=spark viewBox="0 0 110 38"><defs><linearGradient id="g${i}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".32"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><polygon fill="url(#g${i})" points="0,38 ${pts} 110,38"/><polyline fill="none" stroke="${c}" stroke-width="2" points="${pts}"/></svg>`
}
function overview(){
 let size=hours===1?2:hours*60/48,start=1440-hours*60
 let data=logs(`cast(((substr(time,1,2)*60+substr(time,4,2))-${start})/${size} as integer),sum(level='INFO'),sum(level='WARN'),sum(level='ERROR'),count(*),avg(latency_ms),count(distinct service)`,'GROUP BY 1 ORDER BY 1')
 let [[total,errors,avg,count]]=logs("count(*),sum(level='ERROR'),round(avg(latency_ms)),count(distinct service)")
 const metrics=[['Total logs',fmt(total),0,4,r=>r[4]],['Error rate',(100*errors/total).toFixed(2)+'%',2,5,r=>r[3]/r[4]],['Avg latency',avg+' ms',3,6,r=>r[5]],['Active services',count,4,7,r=>r[6]]]
 let top=Math.ceil(Math.max(...data.map(r=>r[4]))/4/10)*40
 let breakdown=logs('service,count(*)','GROUP BY service ORDER BY 2 DESC')
 main.insertAdjacentHTML('beforeend',`<div class=cards>${metrics.map(([label,value,k,j,f],i)=>`<article><div class=metric style="--c:${colors[k]}">${icon(j)}${label}</div><div class="row value"><span class=num>${value}</span>${spark(data.map(f),colors[k],i)}</div></article>`).join('')}</div>
 <div class=charts><article><div class="row charthead"><h2>Log volume</h2><div class="push legend">${['Info','Warning','Error'].map((x,i)=>`<span><i class=dot style="color:${colors[i]}"></i>${x}</span>`).join('')}</div></div>
 <div class=plot><div class=scale>${[4,3,2,1,0].map(x=>'<span>'+fmt(x*top/4)+'</span>').join('')}</div><div class=bars>${data.map(([i,...r])=>{
 let a=start+i*size,b=a+size,tip=clock(a)+' – '+clock(b)+' | '+r[0]+' info · '+r[1]+' warn · '+r[2]+' error'
 return `<button class=bar aria-label="${tip}" onmousemove="showTip(event,this)" onmouseleave="$('.tip').hidden=true" onclick="explore(service,[${a},${b}])">${r.slice(0,3).map((n,k)=>`<i style="height:${100*n/top}%;background:${colors[k]}"></i>`).join('')}</button>`
 }).join('')}</div></div><div class=axis>${Array.from({length:7},(_,i)=>'<span>'+clock(start+i*hours*10)+'</span>').join('')}</div></article>
 <article><div class=row><h2>Logs by service</h2>${service?'<button class="link push" onclick="resetAll()">Reset</button>':''}</div>${breakdown.map(([s,n],i)=>`<button class=service onclick="explore('${s}')"><span class=row>${s}<span class=push>${fmt(n)}</span></span><span class=track><i style="width:${100*n/breakdown[0][1]}%;background:${colors[[0,3,4,1,5,2][i]]}"></i></span></button>`).join('')}</article></div>`)
}
function showTip(e,el){let t=$('.tip');t.textContent=el.ariaLabel;t.hidden=false;t.style.left=Math.max(0,Math.min(innerWidth-t.offsetWidth,e.clientX+10))+'px';t.style.top=e.clientY-55+'px'}
const fields='id,time,level,service,message,status,latency_ms'
function grid(headers,body){return '<div class=scroll><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'}
function table(){
 let total=logs('count(*)')[0][0],rows=logs(fields,'ORDER BY time DESC,id DESC LIMIT '+(page?25:8)+' OFFSET '+offset)
 $('#rows').innerHTML=grid(['Timestamp ↓','Level','Service','Message','Status','Latency'],rows.map(([id,t,l,s,m,c,d])=>`<tr tabindex=0 data-id="${id}" onclick="detail(${id})" onkeydown="if(event.key==='Enter')detail(${id})"><td>${t}</td><td><b class="tag ${l}">${l}</b></td><td>${s}</td><td>${esc(m)}</td><td>${c}</td><td>${fmt(d)} ms</td></tr>`).join(''))+(!total?'<div class=empty>No matching events. Try clearing filters.</div>':page?`<div class="section row">${offset+1}–${offset+rows.length} of ${fmt(total)}<button class=push ${offset?'':'disabled'} onclick="offset-=25;table();scrollTo(0,0)">Previous</button><button ${offset+25>=total?'disabled':''} onclick="offset+=25;table();scrollTo(0,0)">Next</button></div>`:'')
}
function detail(id){
 let [r]=query('SELECT '+fields+' FROM logs WHERE id=?',[id]),d=$('dialog')
 d.innerHTML='<div class=row><h2>Event #'+id+'</h2><button class=push onclick="this.closest(\'dialog\').close()">Close</button></div><pre>'+fields.split(',').map((k,i)=>k+'   '+esc(r[i])).join('\n')+'</pre><button class=primary>Show similar events</button>'
 d.querySelector('.primary').onclick=()=>{d.close();term=String(r[5]);page=1;offset=0;service=r[3];level=r[2];render()};d.showModal()
}
function download(){
 let csv=[fields,...logs(fields,'ORDER BY time DESC,id DESC').map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','))].join('\r\n')
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='loglens.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
const examples={
'Timeout investigation':`SELECT service, status, COUNT(*) AS timeouts,
       MIN(time) AS first_seen, MAX(time) AS last_seen,
       ROUND(AVG(latency_ms)) AS avg_ms
FROM logs WHERE status = 504
GROUP BY service, status`,
'Error rates':`SELECT service, COUNT(*) AS requests,
       ROUND(100.0 * AVG(level = 'ERROR'), 2) AS error_pct
FROM logs GROUP BY service ORDER BY error_pct DESC`,
'Index usage':`EXPLAIN QUERY PLAN
SELECT * FROM logs
WHERE service = 'payments' AND time >= '21:30'
ORDER BY time DESC`}
let worker,timer
function lab(){
 main.insertAdjacentHTML('beforeend',`<article><div class="row wrap"><h2>Query editor</h2>${select('Example',Object.keys(examples).map(v=>[v,v]),'', " $('textarea').value=examples[this.value];run()")}<button class="push primary" onclick="run()">▶ Run query</button></div><p>logs (${fields.split(',').join(', ')})</p><textarea aria-label="SQLite query" spellcheck=false>${Object.values(examples)[0]}</textarea><small>One SELECT or EXPLAIN QUERY PLAN statement · Up to 500 rows · 8 second timeout</small></article><br><article class=table id=result></article>`)
 run()
}
function run(){
 let result=$('#result'),sql=$('textarea').value.trim()
 if(worker)worker.terminate()
 clearTimeout(timer)
 worker=new Worker('query.js')
 result.innerHTML='<div class=section>Running query…</div>'
 function done(html){clearTimeout(timer);worker.terminate();result.innerHTML=html}
 timer=setTimeout(()=>done('<div class=section>Timed out. Narrow your query.</div>'),8000)
 worker.onerror=()=>done('<div class=section>Could not start SQL worker.</div>')
 worker.onmessage=({data:{error,columns,rows,more}})=>done(error?'<div class=section>'+esc(error)+'</div>':'<div class=section>'+rows.length+(more?' of more than 500':'')+' rows</div>'+grid(columns,rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')))
 worker.postMessage(sql)
}
async function start(){
 const SQL=await initSqlJs()
 db=new SQL.Database(new Uint8Array(await (await fetch('logs.db')).arrayBuffer()))
 db.run('PRAGMA query_only=ON')
 services=query('SELECT DISTINCT service FROM logs ORDER BY service').flat()
 render()
}
start().catch(e=>{main.textContent='Could not load the database. Serve dist over HTTP. '+e.message})
