import {rows,check} from './financeEngine.js?v=20261220f'
export const filename='eu-e-meu-financeiro-db.json'
const scope='https://www.googleapis.com/auth/drive.file'
const root='https://www.googleapis.com/'
let token='',expires=0
const callback='https://rogfacastro2017-pixel.github.io/eu-e-meu-financeiro/'
export const clientId='140076238569-6kl2jk7d30jnmugl5tmt6dh3aiivb8vh.apps.googleusercontent.com'
export const preference='eemf.v1.remember'
const pending='eemf.v1.oauthPending'
const hintKey='eemf.v1.accountHint'
export function hosted(){
 return location.origin+location.pathname===callback||location.origin+location.pathname===callback+'index.html'
}
export function forget(){
 localStorage.setItem(preference,'off')
 localStorage.removeItem(hintKey)
 sessionStorage.removeItem(pending)
}
export async function remember(){
 if(!hosted()||!connected())return
 localStorage.setItem(preference,'on')
 const active=token
 try{
   const info=await api('drive/v3/about?fields=user(emailAddress)')
   if(token===active&&info.user?.emailAddress&&localStorage.getItem(preference)==='on')
     localStorage.setItem(hintKey,info.user.emailAddress)
 }catch{ /* Without a hint Google may need an explicit account choice. */ }
}
export function startResume(view){
 check(hosted()&&localStorage.getItem(preference)!=='off','Reconexão desativada.')
 const last=Number(sessionStorage.getItem('eemf.v1.lastResume'))
 check(!last||Date.now()-last>15000,'Aguarde antes de tentar novamente.')
 const state=crypto.randomUUID()
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
 url.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,
   response_type:'token',scope,state,prompt:'none'}).toString()
 const hint=localStorage.getItem(hintKey)
 if(hint)url.searchParams.set('login_hint',hint)
 sessionStorage.setItem(pending,JSON.stringify({state,at:Date.now(),view}))
 sessionStorage.setItem('eemf.v1.lastResume',String(Date.now()))
 location.replace(url.href)
}
export function finishResume(){
 if(!hosted())return null
 const params=new URLSearchParams(location.hash.slice(1))
 if(!params.has('access_token')&&!params.has('error')&&!params.has('state'))return null
 // Clear the OAuth response before rendering or contacting another service.
 history.replaceState(null,'',location.pathname)
 const record=sessionStorage.getItem(pending)
 sessionStorage.removeItem(pending)
 sessionStorage.removeItem('eemf.v1.lastResume')
 const request=JSON.parse(record||'null')
 const age=Date.now()-request?.at
 const seconds=Number(params.get('expires_in'))
 check(request?.state&&request.state===params.get('state')&&age>=0&&age<300000&&
   localStorage.getItem(preference)!=='off'&&!params.has('error')&&
   params.get('access_token')&&seconds>0&&seconds<=86400&&
   params.get('scope')?.split(' ').includes(scope),'Reconecte ao Google para confirmar sua conta.')
 token=params.get('access_token')
 expires=Date.now()+seconds*1000
 return request.view
}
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

// Comprovantes: um arquivo por baixa no Drive, fora do JSON e do GitHub.
const receiptName=id=>'eemf-comprovante-'+id
async function findReceipt(id){
 const q=encodeURIComponent("trashed=false and name='"+receiptName(id)+"'")
 const {files}=await api('drive/v3/files?q='+q+'&fields=files(id,mimeType)')
 return files[0]||null
}
export async function uploadReceipt(id,blob,type,original){
 if(await findReceipt(id))return
 const b=crypto.randomUUID()
 const meta=JSON.stringify({name:receiptName(id),mimeType:type,description:'Comprovante · '+original})
 const body=new Blob(['--'+b+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+'\r\n--'+b+'\r\nContent-Type: '+type+'\r\n\r\n',blob,'\r\n--'+b+'--'])
 await api('upload/drive/v3/files?uploadType=multipart','POST',body,'multipart/related; boundary='+b)
}
export async function downloadReceipt(id){
 const file=await findReceipt(id)
 if(!file)return null
 const r=await fetch(root+'drive/v3/files/'+file.id+'?alt=media',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(60000)})
 if(r.status===401)disconnect()
 check(r.ok,'Google Drive HTTP '+r.status+' ao abrir o comprovante.')
 return r.blob()
}
