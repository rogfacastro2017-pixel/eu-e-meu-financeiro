import {rows,check} from './financeEngine.js'
export const filename='eu-e-meu-financeiro-db.json'
const scope='https://www.googleapis.com/auth/drive.file'
const root='https://www.googleapis.com/'
let token='',expires=0
export async function loadGoogle(){
 if(window.google?.accounts?.oauth2)return
 await new Promise((resolve,reject)=>{
   let script=document.createElement('script')
   script.src='https://accounts.google.com/gsi/client'
   script.onload=resolve
   script.onerror=()=>reject(Error('Google indisponível. Confira a rede.'))
   document.head.append(script)
 })
}
export function connect(client_id){
 check(client_id.endsWith('.apps.googleusercontent.com'),'Informe o ID OAuth Web.')
 return new Promise((resolve,reject)=>{
 const fail=()=>reject(Error('Autorização cancelada ou indisponível. Confira a origem e os pop-ups.'))
 google.accounts.oauth2.initTokenClient({client_id,scope,error_callback:fail,callback:r=>{
   if(!r.access_token)return fail()
   token=r.access_token;expires=Date.now()+r.expires_in*1000;resolve()
 }}).requestAccessToken({prompt:'select_account'})
 })
}
export function disconnect(){token='';expires=0}
export function connected(){return token&&Date.now()<expires}
async function api(path,method='GET',body,type){
 check(connected(),'Conecte novamente ao Google.')
 let headers={Authorization:'Bearer '+token}
 if(type)headers['Content-Type']=type
 const r=await fetch(root+path,{method,headers,body,cache:'no-store',signal:AbortSignal.timeout(30000)})
 if(r.status===401)disconnect()
 check(r.ok,'Google Drive HTTP '+r.status+'. Confira permissões e conexão.')
 return r.json()
}
export async function readDrive(){
 const q=encodeURIComponent("trashed=false and name='"+filename+"'")
 const {files,nextPageToken}=await api('drive/v3/files?q='+q+'&fields=nextPageToken,files(id,version)')
 check(!nextPageToken&&files.length<=1,'Arquivos homônimos no Drive. Renomeie as cópias.')
 if(!files.length)return null
 let {id,version}=files[0]
 let db=await api('drive/v3/files/'+id+'?alt=media')
 rows(db)
 return {id,version,db}
}
export async function push(db,previous){
 rows(db)
 const current=await readDrive()
 check(previous?.id===current?.id&&previous?.version===current?.version,'O Drive mudou. Reabra a sincronização.')
 if(current && (current.db.entries.length || current.db.cards.length)){
   check(db.id===current.db.id && current.db.audit.every((event,i)=>db.audit[i]?.id===event.id),
     'A cópia do Drive tem alterações que faltam neste dispositivo. Exporte a base local antes de usar a do Drive.')
 }
 const json=JSON.stringify(db)
 check(new Blob([json]).size<4900000,'Arquivo grande demais para este envio.')
 if(current)await api('upload/drive/v3/files/'+current.id+'?uploadType=media','PATCH',json,'application/json')
 else{
   const b=crypto.randomUUID()
   let body=[JSON.stringify({name:filename,mimeType:'application/json'}),json].map(x=>'--'+b+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+x+'\r\n').join('')+'--'+b+'--'
   await api('upload/drive/v3/files?uploadType=multipart','POST',body,'multipart/related; boundary='+b)
 }
 const saved=await readDrive()
 check(JSON.stringify(saved?.db)===json,'Não foi possível confirmar a gravação. Confira o Drive.')
 return saved
}
