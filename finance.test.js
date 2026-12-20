import test from 'node:test'
import assert from 'node:assert/strict'
import {empty,number,uid,shift,invoice,schedule,sum,settle,modes,rows} from './financeEngine.js'
import {push,connect,disconnect} from './driveSync.js'
import {merge,synchronizer} from './autoSync.js'
const t={id:uid(),name:'Teste',party:'',issued:'2024-01-01',due:'2024-01-31',value:10000,count:3,category:'Aluguel',mode:modes[0],card:'',fine:0,daily:0,rate:0}
function withEntry(base){
 const data=structuredClone(base),entry={...t,id:uid()}
 data.entries.push(entry);data.revision++
 data.audit.push({id:uid(),at:new Date().toISOString(),target:entry.id,action:'Lançamento criado'})
 return data
}
test('edições independentes convergem sem duplicação',()=>{
 const base=empty(),a=withEntry(base),b=withEntry(base)
 const combined=merge(a,b)
 assert.equal(combined.entries.length,2)
 assert.deepEqual(merge(b,combined),combined)
 assert.deepEqual(merge(a,combined),combined)
 assert.deepEqual(merge(empty(),combined),combined)
})
test('baixas concorrentes não podem ultrapassar o saldo',()=>{
 const a=withEntry(empty()),b=structuredClone(a)
 for(let d of [a,b])d.payments.push({id:uid(),row:a.entries[0].id+'/1',date:t.due,value:2500})
 assert.throws(()=>merge(a,b),/Conflito/)
 assert.equal(a.payments.length,1)
})
test('falha de rede, edição durante envio e retorno da conexão',async()=>{
 let cloud=empty(),local=withEntry(cloud),attempts=0,status
 const api={connected:()=>true,readDrive:async()=>({db:cloud}),push:async result=>{
   attempts++
   if(attempts===1)throw Error('offline')
   if(attempts===2)local=withEntry(local)
   cloud=result
 }}
 const sync=synchronizer({drive:api,read:()=>local,apply:d=>local=d,bind:()=>{},report:s=>status=s})
 await sync.run();assert.match(status,/pendente/);assert.equal(local.entries.length,1)
 await sync.run();assert.deepEqual(local,cloud);assert.equal(cloud.entries.length,2)
 cloud=withEntry(cloud);await sync.run();assert.deepEqual(local,cloud);assert.equal(attempts,3)
})
test('desconectar ignora leituras ainda em trânsito',async()=>{
 let release,changed=false
 const api={connected:()=>true,disconnect(){},readDrive:()=>new Promise(r=>release=r)}
 const sync=synchronizer({drive:api,read:empty,apply:()=>changed=true,bind:()=>{},report:()=>{}})
 const task=sync.run();sync.stop();release({db:withEntry(empty())});await task
 assert.equal(changed,false)
})
test('BRL',()=>{
 assert.equal(number('1.250,04'),125004)
 for(const s of ['1.20','-1','NaN','1,234'])assert.throws(()=>number(s))
})
test('centavos e fim de mês',()=>{
 const a=schedule(t)
 assert.deepEqual(a.map(x=>x.amount),[3334,3333,3333])
 assert.deepEqual(a.map(x=>x.due),['2024-01-31','2024-02-29','2024-03-31'])
 assert.equal(shift('2023-01-31',1),'2023-02-28')
})
test('fechamento inclusivo',()=>{
 const c={day:5,close:20}
 assert.equal(invoice('2024-12-20',c),'2025-01-05')
 assert.equal(invoice('2024-12-21',c),'2025-02-05')
})
test('juros simples, compostos, Price e fixos',()=>{
 const a=modes.map((mode,i)=>schedule({...t,mode,rate:i?10000:0}))
 assert.deepEqual(a.slice(1).map(x=>sum(x,'amount')),[10300,10303,10201,20000])
 assert.equal(sum(a[3],'principal'),10000)
 assert.equal(a[3].at(-1).balance,0)
})
test('multa única, mora após parcial e quitação',()=>{
 let [x]=schedule({...t,count:1,fine:20000,daily:1000})
 let p=[{date:'2024-02-10',value:5300}]
 let y=settle(x,p,'2024-02-20')
 assert.deepEqual([y.fine,y.mora,y.left],[200,150,5050])
 assert.equal(settle(x,[...p,{date:'2024-02-20',value:5050}],'2024-05-01').left,0)
 assert.throws(()=>settle(x,[{date:t.due,value:10001}]))
 assert.equal(settle(x,[{date:t.due,value:5000}],'2024-02-01').left,5105)
})
test('importação, duplicatas e referências inválidas',()=>{
 let db=empty();db.entries=[t]
 assert.equal(rows(JSON.parse(JSON.stringify(db))).length,3)
 assert.throws(()=>rows({...db,entries:[t,t]}))
 assert.throws(()=>rows({...db,payments:[{id:uid(),row:'x'}]}))
 assert.throws(()=>rows({...db,version:2}))
 for(let bad of [{count:0},{count:1201},{value:0},{due:'2024-02-30'},{rate:-1}])assert.throws(()=>schedule({...t,...bad}))
})
test('Drive simulado cria, confere versão e atualiza',async()=>{
 const original=globalThis.fetch
 globalThis.google={accounts:{oauth2:{initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:'mock',expires_in:60})})}}}
 let contents,version=0
 globalThis.fetch=async(url,{method,body})=>{
 if(method==='POST')contents=JSON.parse(body.split('\r\n')[7]),version++
 if(method==='PATCH')contents=JSON.parse(body),version++
 return Response.json(url.includes('?q=')?{files:contents?[{id:'abc',version}]:[]}:contents)
 }
 try{
 await connect('test.apps.googleusercontent.com')
 let db=empty(),first=await push(db,null)
 db.entries.push(t)
 db.audit.push({id:uid(),at:new Date().toISOString(),target:t.id,action:'Criado'})
 db.revision++
 const second=await push(db,first)
 assert.deepEqual(second.db,db)
 await assert.rejects(()=>push(db,first))
 await assert.rejects(()=>push(empty(),second),/alterações/)
 await assert.rejects(()=>push(first.db,second),/alterações/)
 assert.equal(version,2)
 }finally{disconnect();globalThis.fetch=original;delete globalThis.google}
})
