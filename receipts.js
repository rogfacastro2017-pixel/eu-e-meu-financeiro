// Arquivos de comprovante guardados no navegador (IndexedDB) até o envio ao Drive.
const NAME='eemf.receipts',STORE='files'
export const types=['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']
export const maxSize=10*1024*1024
function open(){
 return new Promise((resolve,reject)=>{
   const r=indexedDB.open(NAME,1)
   r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'})
   r.onsuccess=()=>resolve(r.result)
   r.onerror=()=>reject(Error('Não foi possível guardar o comprovante neste navegador.'))
 })
}
async function tx(mode,fn){
 const db=await open()
 return new Promise((resolve,reject)=>{
   const t=db.transaction(STORE,mode),store=t.objectStore(STORE)
   let out
   const req=fn(store)
   if(req)req.onsuccess=()=>{out=req.result}
   t.oncomplete=()=>{db.close();resolve(out)}
   t.onerror=t.onabort=()=>{db.close();reject(Error('Falha ao acessar os comprovantes deste navegador.'))}
 })
}
export const put=record=>tx('readwrite',s=>s.put(record))
export const get=id=>tx('readonly',s=>s.get(id))
export const pending=async()=>(await tx('readonly',s=>s.getAll())||[]).filter(r=>!r.uploaded)
export async function markUploaded(id){
 const r=await get(id);if(r){r.uploaded=true;await put(r)}
}
