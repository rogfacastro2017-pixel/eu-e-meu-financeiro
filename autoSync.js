import {check,rows,extra} from './financeEngine.js?v=20261220e'

export const hasRecords=d=>Boolean(d.entries.length||d.cards.length||d.audit.length)
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)

// Preserve the Drive audit prefix required by push(). Never infer a deletion
// from an older copy. Edited records carry `updated` (last write wins);
// deletions are flags (deleted/voided), never removals.
export function merge(local,cloud){
 rows(local);rows(cloud)
 const out=structuredClone(cloud)
 const localLog=new Set(local.audit.map(e=>e.id))
 const cloudLog=new Set(cloud.audit.map(e=>e.id))
 const changes=(a,known,id)=>a.audit.filter(e=>!known.has(e.id)&&e.target===id&&e.action==='Contemplação alterada').length
 for(const key of ['audit','cards','accounts','entries','payments','transactions','statements','closings',...extra.filter(k=>!['accounts','transactions','statements','closings'].includes(k))]){
   const byId=new Map(out[key].map(x=>[x.id,x]))
   for(const item of local[key]){
     const old=byId.get(item.id)
     if(!old){out[key].push(structuredClone(item));continue}
     if(same(item,old))continue
     if((item.updated||'')!==(old.updated||'')){
       // Registros editados: vale a alteração mais recente (updated em ISO UTC).
       if((item.updated||'')>(old.updated||'')){for(const k of Object.keys(old))delete old[k];Object.assign(old,structuredClone(item))}
       continue
     }
     if(key==='entries'&&item.category==='Consórcios'){
       const left=changes(local,cloudLog,item.id)%2
       const right=changes(cloud,localLog,item.id)%2
       check((item.awarded!==old.awarded)===Boolean(left^right),'Conflito na contemplação do consórcio.')
       if(left)old.awarded=!old.awarded
       check(same({...item,awarded:old.awarded},old),'Conflito nos dados do consórcio.')
     }else check(same(item,old),'Mesmo identificador com conteúdos diferentes.')
   }
 }
 out.revision=out.audit.length
 if(out.payments.length!==cloud.payments.length)
   out.payments.sort((a,b)=>a.date.localeCompare(b.date))
 try{rows(out)}catch(e){throw Error('Conflito entre dispositivos. '+e.message)}
 return out
}

// Coalesce overlapping polls and edits. Never apply an old response over
// a newer local save, including a save made during upload verification.
export function synchronizer({drive,read,apply,bind,report}){
 let running=false,again=false,generation=0
 async function run(){
   if(running){again=true;return}
   if(!drive.connected()){report('Conecte ao Google para sincronizar');return}
   running=true
   const session=generation
   try{
     do{
       again=false
       const cloud=await drive.readDrive()
       if(session!==generation)return
       check(cloud,'Arquivo não encontrado. Confira a conta Google e a lixeira do Drive.')
       const local=read()
       bind(cloud,local)
       const result=merge(local,cloud.db)
       if(!same(result,cloud.db)){
         report('Enviando alterações…')
         await drive.push(result,cloud)
       }
       if(session!==generation)return
       if(read()!==local){again=true;continue}
       if(!same(result,local))apply(result)
       report('Sincronizado às '+new Date().toLocaleTimeString('pt-BR'))
     }while(again&&session===generation)
   }catch(e){
     if(session===generation)report(drive.connected()?'Sincronização pendente · '+e.message:'Sessão expirada · Reconecte ao Google')
   }finally{
     running=false
     if(again&&drive.connected())queueMicrotask(run)
   }
 }
 return {run,stop(){generation++;again=false;drive.disconnect()}}
}
