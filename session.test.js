import test from 'node:test'
import assert from 'node:assert/strict'
import * as drive from './driveSync.js'

const memory=()=>{
 const entries=new Map()
 return {getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k),all:()=>[...entries.values()].join('')}
}
const origin='https://rogfacastro2017-pixel.github.io',pathname='/eu-e-meu-financeiro/'
let request
globalThis.location={origin,pathname,hash:'',replace:url=>request=new URL(url)}
globalThis.history={replaceState:()=>location.hash=''}
globalThis.localStorage=memory()
globalThis.sessionStorage=memory()
test.beforeEach(()=>{
 drive.disconnect()
 globalThis.sessionStorage=memory()
 globalThis.localStorage=memory()
 location.hash=''
})
function response(){
 const p=request.searchParams
 return '#'+new URLSearchParams({state:p.get('state'),scope:p.get('scope'),expires_in:'3600',access_token:'test-transient'})
}
test('retomada silenciosa, estado descartável, sem salvar token',async()=>{
 drive.startResume({page:3})
 assert.equal(request.searchParams.get('prompt'),'none')
 assert.equal(request.searchParams.get('redirect_uri'),origin+pathname)
 const fragment=response()
 location.hash=fragment
 assert.deepEqual(drive.finishResume(),{page:3})
 assert.ok(drive.connected())
 assert.equal(location.hash,'')
 assert.ok(!(sessionStorage.all()+localStorage.all()).includes('test-transient'))
 const original=globalThis.fetch
 try{
   globalThis.fetch=async()=>Response.json({user:{emailAddress:'test@example.org'}})
   await drive.remember()
 }finally{globalThis.fetch=original}
 drive.disconnect();location.hash=fragment
 assert.throws(()=>drive.finishResume())
 drive.startResume({page:0})
 assert.equal(request.searchParams.get('login_hint'),'test@example.org')
 assert.throws(()=>drive.startResume({}),/Aguarde/)
})
test('rejeita estado falso e recusa login sem consentimento',()=>{
 drive.startResume({})
 location.hash='#state=invalid&access_token=bad'
 assert.throws(()=>drive.finishResume())
 drive.startResume({})
 location.hash='#error=login_required&state='+request.searchParams.get('state')
 assert.throws(()=>drive.finishResume())
 assert.equal(location.hash,'')
 assert.ok(!drive.connected())
})
test('desconectar cancela retorno em curso e impede nova tentativa',()=>{
 drive.startResume({})
 location.hash=response()
 drive.forget()
 assert.throws(()=>drive.finishResume())
 assert.throws(()=>drive.startResume({}))
 assert.ok(!localStorage.all().includes('example.org'))
})
