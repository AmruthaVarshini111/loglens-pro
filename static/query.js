importScripts('sql-asm.js')
onmessage=async({data})=>{
 try{
  if(!/^(EXPLAIN\s+QUERY\s+PLAN\s+)?SELECT\b/i.test(data)||data.replace(/;$/,'').includes(';'))throw Error('Enter one SELECT or EXPLAIN QUERY PLAN statement.')
  const SQL=await initSqlJs(),db=new SQL.Database(new Uint8Array(await (await fetch('logs.db')).arrayBuffer()))
  db.run('PRAGMA query_only=ON')
  const s=db.prepare(data),columns=s.getColumnNames(),rows=[]
  while(rows.length<500&&s.step()) rows.push(s.get())
  postMessage({columns,rows,more:rows.length===500&&s.step()})
 }catch(e){postMessage({error:e.message})}
}
