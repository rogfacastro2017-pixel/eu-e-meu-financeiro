import {categories as cats,incomes,modes,uid,check,number,money,date,today,shift,invoice,schedule,settle,empty,sum,rows} from './financeEngine.js'
import * as drive from './driveSync.js?v=3'
import * as receipts from './receipts.js?v=1'
import {synchronizer,hasRecords} from './autoSync.js?v=2'
import {areas,incomeSubs,legacy,subsFor,areaOfEntry,areaOf} from './catalog.js?v=1'
import * as ofx from './ofx.js?v=1'
import {decode} from './codes.js?v=1'
import * as scanner from './scanner.js?v=1'
import {suggest,apply as applyStatement,classifyLater,balances,fresh,closed,assertOpen,lastDay as monthEnd} from './reconcile.js?v=1'
const $=s=>document.querySelector(s),main=$('main'),dlg=$('dialog')
const key='eemf.v1',now=()=>today().slice(0,7),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const startPage=9
let db=empty(),all=[],everything=[],month=now(),page=startPage,days=7,filter={},snapshot=null,googleReady=false
let syncLabel='Somente neste dispositivo · Conectar ao Drive',invalidLocal=false
const bindingKey=key+'.driveFile'
let restoring=false,resumeBlocked=false,manualLogin=false
try{
 const view=drive.finishResume()
 if(view){
   if(Number.isInteger(view.page)&&view.page>=0&&view.page<=10)page=view.page
   if(/^\d{4}-\d{2}$/.test(view.month))month=view.month
 }
}catch{resumeBlocked=true;syncLabel='Reconecte ao Google para confirmar sua conta.'}
let timer
function toast(msg){
 const el=$('[role=status]');el.textContent=msg;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,5000)
}
function fail(e){
 if(dlg.open)dlg.querySelector('output').textContent=e.message
 else toast(e.message)
}
try{
 snapshot=localStorage.getItem(key)
 if(snapshot){let data=JSON.parse(snapshot);rows(data);db=data}
 document.body.classList.toggle('dark',localStorage.theme==='dark')
 if(localStorage.getItem(bindingKey)&&!resumeBlocked)syncLabel=drive.connected()?'Sincronizando…':'Reconecte ao Google para sincronizar'
}catch(e){invalidLocal=true;alert('Não foi possível abrir a base local. Faça backup antes de restaurar. '+e.message)}
function report(message){
 syncLabel=message
 if($('#drive-state'))$('#drive-state').textContent=message
 if($('#drive-detail'))$('#drive-detail').textContent=message
 if($('#drive-controls'))$('#drive-controls').innerHTML=driveControls()
}
function current(){
 check(!invalidLocal,'Restaure a base local antes de sincronizar.')
 check(localStorage.getItem(key)===snapshot,'Outra aba alterou a base. Recarregue a página.')
 return db
}
const automatic=synchronizer({
 drive,read:current,report,
 bind(cloud,local){
   const previous=localStorage.getItem(bindingKey)
   check(!previous||previous===cloud.id,'Arquivo diferente. Reconecte com a conta original.')
   if(!previous&&hasRecords(local)&&local.id!==cloud.db.id){
     if(!confirm('Este navegador já tem dados. Combinar esses registros com a conta do Drive selecionada?')){
       automatic.stop();render();report('Conexão cancelada');throw Error('Cancelado')
     }
   }
   localStorage.setItem(bindingKey,cloud.id)
   if(manualLogin||localStorage.getItem(drive.preference)===null){
     manualLogin=false
     drive.remember().catch(()=>{})
   }
 },
 apply(data){
   current()
   const json=JSON.stringify(data)
   localStorage.setItem(key,json);snapshot=json;db=data
   if(!dlg.open)render()
   else dlg.addEventListener('close',()=>render(),{once:true})
 }
})
function sync(){
 if(restoring||invalidLocal)return
 if(!drive.connected()){
   if(localStorage.getItem(drive.preference)==='off')return
   if(drive.hosted()&&localStorage.getItem(bindingKey)&&!resumeBlocked&&navigator.onLine&&
      !document.hidden&&!dlg.open&&!busy&&window.top===window){
     restoring=true
     report('Retomando a sessão do Google…')
     try{drive.startResume({page,month});return}
     catch{restoring=false;resumeBlocked=true}
   }
   if(localStorage.getItem(bindingKey))report('Reconecte ao Google para sincronizar')
   return
 }
 if(!navigator.onLine)return report('Sem conexão · alterações locais aguardando envio')
 return automatic.run().then(flushReceipts)
}
let flushing=false
async function flushReceipts(){
 if(flushing||!drive.connected())return
 flushing=true
 try{
   const used=new Set(db.payments.map(p=>p.receipt?.id).filter(Boolean))
   for(const r of await receipts.pending()){
     if(!drive.connected())break
     if(!used.has(r.id))continue
     await drive.uploadReceipt(r.id,r.blob,r.type,r.name)
     await receipts.markUploaded(r.id)
   }
 }catch(e){report('Comprovante aguardando envio ao Drive · '+e.message)}
 finally{flushing=false}
}
function save(data,action,target){
 if(action)data.audit.push({id:uid(),action,target,at:new Date().toISOString()}),data.revision++
 rows(data)
 check(localStorage.getItem(key)===snapshot,'Outra aba alterou os dados. Recarregue a página.')
 const json=JSON.stringify(data)
 localStorage.setItem(key,json);snapshot=json;db=data;invalidLocal=false;filter={};dlg.close();render()
 if(drive.connected())report('Salvo localmente · sincronizando…')
 else toast('Salvo neste navegador')
 sync()
}
const titles=['Resumo do mês','Despesas a pagar','Despesas pessoais','Despesas de casa','Consórcios','Financiamentos','Cartões de crédito','Valores a receber','Dados e Google Drive','Início','Fechamento do mês']
const paths=[
'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
'M5 3h14v18l-4-2-3 2-3-2-4 2z M9 8h6M9 12h4',
'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
'M3 10l9-8 9 8v11H3z M10 21v-7h4v7',
'M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',
'M2 8l10-5 10 5z M5 11v7m7-7v7m7-7v7M2 21h20',
'M2 5h20v14H2z M2 10h20 M6 15h3',
'M4 4v16h16M8 15l5-6 3 3 6-8',
'M6 19a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8z',
'M12 5v14M5 12h14','M6 16V9a6 6 0 0 1 12 0v7l2 2H4zM10 21h4',
'M4 13a8 8 0 0 0 16 0A9 9 0 0 1 11 3a9 9 0 0 0-7 10',
'M6 18L18 6M6 6h12v12','M18 6L6 18M6 6v12h12','M4 6h16v15H4zM8 3v5m8-5v5M4 11h16',
'M5 16l5-6 4 3 6-8M15 5h5v5','M3 6h18M3 12h18M3 18h18','M9 5l7 7-7 7','M4 4l16 16M4 20L20 4',
'M9 11l3 3 8-8M20 12v7H4V5h11','M4 20h4L19 9l-4-4L4 16z','M3 10h18M5 10v7m5-7v7m4-7v7m5-7v7M3 21h18M12 3l9 5H3z','M12 16V4M6 10l6-6 6 6M4 20h16']
const icon=i=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`
const btn=(a,s,c='')=>`<button type="button" data-a="${a}" class="${c}">${s}</button>`
const fmt=(m,short=false)=>new Date(m+'-01T12:00').toLocaleDateString('pt-BR',{month:short?'short':'long',year:short?undefined:'numeric'}).replace(' de ',' ').replace('.','')
const field=(k,s,v='',type='text',extra='')=>`<label>${s}<input name="${k}" type="${type}" value="${esc(v)}" maxlength="120" ${extra}></label>`
const select=(k,s,a,v)=>`<label>${s}<select name="${k}">${a.map(x=>{
 let [value,name]=Array.isArray(x)?x:[x,x]
 return `<option value="${esc(value)}" ${value==v?'selected':''}>${esc(name)}</option>`
}).join('')}</select></label>`
const emptyMsg=s=>`<p class="empty">${s}</p>`
function metric(name,value,i,color=''){
 return `<article><small><i class="${color}">${icon(i)}</i>${name}</small><strong>${value}</strong></article>`
}
const monthly=(m=month)=>all.filter(x=>x.due.startsWith(m))
const income=x=>x.income,out=x=>!x.income,total=x=>x.left+x.paid
function list(a){
 return a.length?`<div class="list">${a.map(x=>`<div class="row">
 <i class="${x.income?'green':''}">${icon(x.income?13:x.t.card?6:1)}</i>
 <div><b>${esc(x.t.name)} ${x.t.count>1?`· ${x.i}/${x.t.count}`:''}</b><small>${esc(x.t.sub||x.t.category)}${x.t.card?' · '+esc(db.cards.find(c=>c.id===x.t.card)?.name||'cartão'):''} ${esc(x.t.party)}</small></div>
 <div>${date(x.due)}<small class="${x.overdue?'red':''}">${x.status}${x.overdue&&x.paid?' em atraso':''}</small></div>
 <div><b>${money(x.left||x.paid)}</b><small>${x.left?'Em aberto':'Liquidado'}</small></div>
 ${btn('pay:'+x.id,x.left?(x.income?'Receber':'Pagar'):'Detalhes','soft')}</div>`).join('')}</div>`:emptyMsg('Nenhum lançamento neste período.')
}
function dashboard(){
 const a=monthly(),exp=a.filter(out),inc=a.filter(income),pay=sum(exp,total),receive=sum(inc,total)
 const months=Array.from({length:6},(_,i)=>shift(month+'-01',i-5).slice(0,7))
 const receipts=db.payments.filter(p=>!p.voided&&months.includes(p.date.slice(0,7))&&all.some(x=>x.id===p.row&&x.income))
 const loans=exp.filter(x=>modes.slice(1,4).includes(x.t.mode))
 const weight=sum(loans,'principal')
 const rate=weight?(sum(loans,x=>x.principal*x.t.rate)/weight/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'% a.m.':'—'
 const d=today(),alerts=all.filter(x=>!x.income&&x.left&&(Date.parse(x.due)-Date.parse(d))<=days*86400000)
 const groups=[alerts.filter(x=>x.overdue),alerts.filter(x=>x.due===d),alerts.filter(x=>x.due>d)]
 let bars=months.map(m=>[sum(monthly(m).filter(income),total),sum(monthly(m).filter(out),total)])
 let max=Math.max(1,...bars.flat())
 let groups2=new Map();for(const x of exp){const k=x.t.sub||legacy[x.t.category]||x.t.category;groups2.set(k,(groups2.get(k)||0)+total(x))}
 let parts=[...groups2].filter(x=>x[1]).sort((a,b)=>b[1]-a[1])
 if(parts.length>10)parts=[...parts.slice(0,9),['Demais tipos',sum(parts.slice(9),1)]]
 let colors=['#16ab89','#6485ef','#f6ae49','#f07577','#956cd9','#42adcd','#da739b','#68b450','#ab8562','#758697'],offset=0
 let gradient=parts.map(([,v],i)=>`${colors[i]} ${offset}% ${offset+=100*v/pay}%`).join(',')
 return `<section class="metrics">
 ${metric('Saldo projetado',money(receive-pay),15)}
 ${metric('A pagar no mês',money(pay),12,'red')}
 ${metric('A receber no mês',money(receive),13,'green')}
 ${metric('Falta para quitar o mês',money(Math.max(0,pay-receive)),1,'gold')}
 ${metric('Juros médios ponderados',rate,5)}
 ${metric('Média recebida · 6 meses',money(Math.round(sum(receipts,'value')/6)),7,'green')}</section>
 <details><summary>Como interpretar os valores</summary>Totais por vencimento, incluindo baixas e encargos. O saldo considera todas as entradas previstas e realizadas do mês, sem caixa inicial. Em aberto ${money(sum(exp,'left'))}. Juros mensais ponderados pelo principal amortizado, sem taxas fixas. Média por data de recebimento, incluindo meses zerados e o mês selecionado.</details>
 <article><header><h2>${icon(10)}Central de alertas</h2>${select('days','',[3,7,15].map(n=>[n,'Próximos '+n+' dias']),days)}</header>
 <div class="groups">${groups.map((g,i)=>`<div class="${['red','gold','green'][i]}">${['Vencidas','Vencem hoje','A vencer'][i]} (${g.length}) <b>${money(sum(g,'left'))}</b></div>`).join('')}</div>
 ${alerts.length?list(alerts):emptyMsg('Tudo em dia. Nenhuma conta pendente nessa janela.')}</article>
 <section class="charts"><article><h2>Despesas por tipo</h2><div class="pie"><div style="background:${pay?'conic-gradient('+gradient+')':'var(--line)'}"></div><section>${parts.map(([c,v],i)=>`<small><em style="background:${colors[i]}"></em>${c} <b>${money(v)}</b></small>`).join('')||'Sem despesas'}</section></div></article>
 <article><h2>Evolução mensal</h2><small><em></em>Entradas <em class="blue"></em>Despesas</small>
 <div class="bars">${bars.map(([a,b],i)=>`<div title="${money(a)} / ${money(b)}"><span style="height:${100*a/max}%"></span><span class="blue" style="height:${100*b/max}%"></span><small>${fmt(months[i],true)}</small></div>`).join('')}</div></article></section>`
}

const home=cats.slice(5,8)
const homeShortcuts=['Supermercado','Itens do dia a dia (limpeza e higiene)','Energia elétrica','Água e esgoto','Aluguel','Internet, TV e telefone fixo']
function ledger(){
 let options=page===7?incomes:page===3?[cats[2],...home]:page===1?cats:[cats[page-1]]
 const area=page===2?cats[1]:page===3?cats[2]:''
 let subset=all.filter(x=>area?areaOfEntry(x.t)===area:options.includes(x.t.category))
 const subs=[...new Set(subset.map(x=>x.t.sub||legacy[x.t.category]).filter(Boolean))].sort()
 let shown=subset.filter(x=>(filter.range==='Tudo'||x.due.startsWith(month))&&(!filter.category||x.t.category===filter.category)&&(!filter.sub||(x.t.sub||legacy[x.t.category])===filter.sub)&&(!filter.status||x.status===filter.status||filter.status==='Vencida'&&x.overdue)&&(!filter.due||filter.due===x.due))
 let contracts=[...new Set(subset.map(x=>x.t))]
 return (page===3?`<header class="shortcuts">${homeShortcuts.map(c=>btn('newsub:'+c,'+ '+c,'soft')).join('')}</header>`:page===2?`<header class="shortcuts">${['Farmácia e medicamentos','Restaurantes e lanches','Combustível','Transporte por aplicativo','Vestuário e calçados'].map(c=>btn('newsub:'+c,'+ '+c,'soft')).join('')}</header>`:'')+
 ([4,5].includes(page)?contracts.map(t=>{
 let a=subset.filter(x=>x.t===t),n=a.filter(x=>!x.left).length
 return `<article><h2>${esc(t.name)}</h2>${n} pagas · ${a.length-n} restantes · Saldo com encargos ${money(sum(a,'left'))}
 <p>${page===4?`Grupo ${esc(t.group)} · Cota ${esc(t.quota)} · Lance ${money(t.bid)} · ${t.awarded?'Contemplado':'Não contemplado'} ${btn('award:'+t.id,'Alterar situação')}`:`${rateLabel(t)} · Principal amortizado ${money(sum(a,x=>Math.max(0,x.principal-x.base)))} de ${money(t.value)}`}</p></article>`
 }).join(''):'')+`<article><header>${page===7?'Entradas previstas':'Despesas'} ${money(sum(shown,total))} · ${page===7?'Recebido':'Pago'} ${money(sum(shown,'paid'))} · Pendente ${money(sum(shown,'left'))}</header>
 <section class="filters">${select('range','Período',['Mês','Tudo'],filter.range)}${select('status','Situação',[['','Todas'],'Aberta','Vencida','Parcial',page===7?'Recebida':'Paga'],filter.status)}
 ${select('category','Categoria',[['','Todas'],...options],filter.category)}${subs.length?select('sub','Tipo',[['','Todos'],...subs],filter.sub):''}${field('due','Vencimento',filter.due,'date')}</section>${list(shown)}</article>`
}
function cards(){
 return btn('card','+ Cadastrar cartão')+(db.cards.length?db.cards.map(c=>{
 let a=all.filter(x=>x.t.card===c.id),bill=a.filter(x=>x.due.startsWith(month))
 return `<article><header><h2>${icon(6)}${esc(c.name)} · ${esc(c.brand)}</h2>${btn('buy:'+c.id,'+ Compra','soft')}</header>
 Fecha dia ${c.close} · Vence dia ${c.day}<p>Disponível <b>${money(c.limit-sum(a,'base'))}</b> de ${money(c.limit)}</p>
 Fatura ${money(sum(bill,total))} · A pagar ${money(sum(bill,'left'))}${list(bill)}</article>`
 }).join(''):emptyMsg('Cadastre um cartão para lançar compras.'))
}
function driveControls(){
 if(drive.connected()&&syncLabel.includes('Arquivo não encontrado')&&!localStorage.getItem(bindingKey))
   return btn('create-drive','Criar arquivo nesta conta')+btn('disconnect','Desconectar')
 return drive.connected()?btn('sync','Verificar agora')+btn('disconnect','Desconectar'):btn('connect',googleReady?'Conectar ao Google':'Preparar conexão','primary')
}
function dataPage(){
 return `<article><h2>Google Drive · Sincronização automática</h2><p id="drive-detail">${esc(syncLabel)}</p>
 <p>Use a mesma conta nos dois dispositivos. O app envia as alterações ao salvar e consulta o Drive a cada 15 segundos com a aba visível. Aguarde “Sincronizado” antes de fechar.</p>
 ${drive.hosted()?'<p>Ao reabrir, o app tenta retomar a sessão do Google neste navegador. Desconectar desativa a retomada e mantém os lançamentos locais.</p>':''}
 ${location.origin==='https://rogfacastro2017-pixel.github.io'?'':field('client','ID do cliente OAuth Web',localStorage.client||'')}
 <header id="drive-controls">${driveControls()}</header></article>
 <article><h2>Armazenamento local</h2><p>Revisão ${db.revision} · ${db.entries.length} lançamentos · ${db.payments.length} baixas</p>${btn('export','Exportar JSON')} ${btn('import','Importar JSON')}<input hidden type="file" accept=".json" id="file"></article>
 <article><h2>Histórico de alterações</h2>${db.audit.slice().reverse().map(x=>`<p>${new Date(x.at).toLocaleString('pt-BR')} · ${esc(x.action)} <small>${esc(x.target)}</small></p>`).join('')}</article>`
}
function landing(){
 const period=monthly()
 const pay=sum(period.filter(out),total),receive=sum(period.filter(income),total)
 const colors={1:'red',7:'green',6:'',3:'gold',2:'',4:'green',5:'gold',8:'',10:'green'}
 return `<header class="top welcome"><h1>Início</h1>${btn('theme',icon(11)+'<span>Tema</span>')}</header>
 <button type="button" class="overview" data-a="page:0">
 <span class="overview-title">${icon(14)}${fmt(month)}<span>Resumo do mês ${icon(17)}</span></span>
 <span class="balance">Saldo projetado<strong>${money(receive-pay)}</strong></span>
 <span class="totals"><span>Entradas<b>${money(receive)}</b></span><span>Despesas<b>${money(pay)}</b></span></span>
 </button>
 <div class="quick">${btn('register',icon(1)+'Registrar pagamento','primary')}${btn('scan',icon(0)+'Lançamento genérico · boleto ou Pix','primary')}${btn('new',icon(12)+'Nova despesa','soft')}${btn('income',icon(13)+'Nova entrada','soft')}</div>
 <h2 class="modules-title">Módulos</h2><section class="modules" aria-label="Módulos financeiros">
 ${[1,7,6,3,2,10,5,4,8].map(i=>btn('page:'+i,`<i class="${colors[i]}">${icon(i===10?19:i)}</i><span>${titles[i]}</span>${icon(17)}`)).join('')}</section>`
}
function menu(open){
 const toggle=$('#menu-toggle')
 toggle.setAttribute('aria-expanded',String(open))
 toggle.innerHTML=icon(open?18:16)+(open?'Fechar':'Menu')
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('#menu-toggle')?.getAttribute('aria-expanded')==='true'){
   menu(false);$('#menu-toggle').focus()
 }
})
function render(){
 everything=rows(db);all=everything.filter(x=>!x.deleted)
 const wasOpen=$('#menu-toggle')?.getAttribute('aria-expanded')==='true'
 $('aside').innerHTML=`<button type="button" class="brand" data-a="page:9" aria-label="Eu e Meu Financeiro · Início"><i>${icon(15)}</i>Eu e Meu<br>Financeiro</button>
 <button type="button" id="menu-toggle" aria-controls="sections" data-a="menu"></button>
 <nav id="sections" aria-label="Navegação principal">${[9,0,1,2,3,4,5,6,7,10,8].map(i=>btn('page:'+i,icon(i===9?3:i===10?19:i)+titles[i],page===i?'active':'')).join('')}</nav><small>● &nbsp; Base local · v${db.revision}</small>`
 menu(wasOpen)
 $('nav .active').setAttribute('aria-current','page')
 main.innerHTML=page===startPage?landing():`<header class="top"><h1>${titles[page]}</h1><section>${page!==8?`<div class="month">${btn('prev','‹')}${btn('today',icon(14)+fmt(month))}${btn('next','›')}</div>`:''}${btn('theme',icon(11)+'<span>Tema</span>')}${page===10?btn('ofx',icon(22)+'Importar extrato','primary'):page===1?btn('scan',icon(0)+'Boleto ou Pix','soft')+btn('new',icon(9)+'Novo lançamento','primary'):btn(page===7?'income':'new',icon(9)+(page===7?'Nova entrada':'Novo lançamento'),'primary')}</section></header>`+
 (page===0?dashboard():page===6?cards():page===8?dataPage():page===10?closingPage():ledger())
 const status=document.createElement('button')
 status.id='drive-state';status.dataset.a='page:8';status.textContent=syncLabel
 status.style.cssText='white-space:normal;overflow-wrap:anywhere;margin-bottom:12px;max-width:100%;font-size:12px'
 if(page===startPage)main.append(status)
 else if(page!==8)main.querySelector('.top').after(status)
}
const amount=(k,s,v='0')=>field(k,s,v,'text','required inputmode="decimal"')
const integer=(k,s,v,max)=>field(k,s,v,'number',`required min="1" max="${max}"`)
const required=(k,s)=>field(k,s,'','text','required')
const rateLabel=t=>t.mode===modes[4]?money(t.rate)+' fixos':t.mode===modes[0]?t.mode:t.mode+' · '+(t.rate/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'%'
function modal(title,html,onSave,preview,submit='Salvar'){
 dlg.innerHTML=`<form><header><h2>${title}</h2>${btn('close','Fechar ×')}</header>${html}<section id="preview"></section><output></output>${onSave?`<button class="primary">${submit}</button>`:''}</form>`
 let f=$('form')
 const read=()=>Object.fromEntries([...f.elements].filter(el=>el.name&&(el.type!=='checkbox'||el.checked)).map(el=>[el.name,el.value]))
 f.oninput=()=>{try{$('output').textContent='';$('#preview').innerHTML=preview?.(read())||''}catch(e){$('#preview').innerHTML='';fail(e)}}
 f.onsubmit=async e=>{
   e.preventDefault()
   const submit=f.querySelector('button.primary:not([type])')
   if(submit?.disabled)return
   try{if(submit)submit.disabled=true;await onSave?.(read())}catch(err){fail(err)}finally{if(submit)submit.disabled=false}
 }
 dlg.showModal()
 if(preview)f.oninput()
}
function add(collection,item,action){
 let data=structuredClone(db);data[collection].push(item);save(data,action,item.id)
}
function newCard(){
 modal('Novo cartão',`<section class="grid">${required('name','Nome')}${required('brand','Bandeira')}${amount('limit','Limite R$','')}${integer('close','Fechamento',20,31)}${integer('day','Vencimento',27,31)}</section>`,v=>add('cards',{...v,id:uid(),limit:number(v.limit),day:+v.day,close:+v.close},'Cartão cadastrado'))
}
const perOptions=[['parcela','Valor de cada parcela / mês'],['total','Valor total (dividido nas parcelas)']]
const subOptions=(category)=>{
 const list=subsFor(category)
 if(category===cats[8])return [['','Escolha o tipo de gasto'],...Object.entries(areas).flatMap(([a,l])=>l.filter(x=>list.includes(x)).map(x=>[x,x+' · '+a.replace('Despesas ','')]))]
 return list.length?[['','Escolha o tipo'],...list]:[['','Sem subdivisão']]
}
const scheduleKeys=['category','issued','due','card','value','count','mode','rate','fine','daily']
function lockedPayments(t){
 const ids=new Set(schedule(t,db.cards).map(r=>r.id))
 return db.payments.filter(p=>!p.voided&&ids.has(p.row)&&closed(db,p.date.slice(0,7)))
}
function entry(cat,cardId,incoming=false,sub='',editing=null,prefill=null){
 let start=month===now()?today():month+'-01'
 const t0=editing,d=editing||prefill
 if(t0)incoming=incomes.includes(t0.category)
 let id=t0?.id||uid()
 const initialCat=d?.category||cat||(page>=2&&page<=5?cats[page-1]:incoming?incomes[0]:cats[0])
 const defaultPer=c=>[cats[1],cats[2],...home].includes(c)?'parcela':'total'
 function build(v){
   const card=db.cards.find(c=>c.id===v.card),cc=v.category===cats[8]
   check(!cc||card,'Cadastre e selecione um cartão primeiro.')
   const count=incoming?1:+v.count
   const typed=number(v.value)
   const value=v.per==='parcela'?typed*count:typed
   let t={id,category:v.category,name:v.name.trim(),party:v.party.trim(),issued:v.issued,due:cc?invoice(v.issued,card):v.due,card:cc?v.card:'',value,count,mode:v.mode||modes[0],rate:incoming||v.mode===modes[0]?0:number(v.rate,v.mode===modes[4]?2:4),fine:incoming?0:number(v.fine,4),daily:incoming?0:number(v.daily,4)}
   const s2=v.sub||legacy[v.category]||''
   if(s2)t.sub=s2
   check(!subsFor(v.category).length||t.sub||incoming,'Escolha o tipo de gasto (submódulo).')
   if(t.category===cats[3])Object.assign(t,{group:v.group,quota:v.quota,bid:number(v.bid),awarded:!!v.awarded})
   if(t0){for(const k of ['source','code'])if(t0[k])t[k]=t0[k];t.updated=new Date().toISOString()}
   if(prefill?.code)t.code=prefill.code
   return t
 }
 const cents=x=>(x/100).toFixed(2).replace('.',',')
 const rateValue=t0?(t0.mode===modes[4]?cents(t0.rate):(t0.rate/10000).toString().replace('.',',')):'0'
 const pct=x=>(x/10000).toString().replace('.',',')
 modal(t0?'Editar lançamento':prefill?'Conferir lançamento lido':incoming?'Nova entrada':'Novo lançamento',`${prefill?.note?`<p class="note">${prefill.note}</p>`:''}<section class="grid">
 ${select('category','Categoria',incoming?incomes:cats,initialCat)}
 ${select('sub',incoming?'Tipo de entrada':'Tipo de gasto (submódulo)',subOptions(initialCat),d?.sub||sub)}
 ${required('name','Descrição').replace('value=""',`value="${esc(d?.name||sub||'')}"`)}${field('party',incoming?'Pagador':'Credor / estabelecimento',d?.party||'')}
 ${incoming?'':select('per','O valor informado é',perOptions,d?.per||(t0?'total':defaultPer(initialCat)))}
 ${amount('value',incoming?'Valor R$':'Valor R$',d?cents(d.value):'')}
 ${field('issued','Emissão / compra',d?.issued||start,'date','required')}${field('due','Primeiro vencimento',d?.due||start,'date','required')}
 ${incoming?'':`${select('card','Cartão · fatura automática',[['','Escolha'],...db.cards.map(c=>[c.id,c.name])],t0?.card||cardId)}
 ${integer('count','Parcelas / meses',d?.count||1,360)}${select('mode','Juros',modes,t0?.mode||(page===5?modes[3]:modes[0]))}${amount('rate','Taxa mensal % ou total R$',rateValue)}${amount('fine','Multa única %',t0?pct(t0.fine):'0')}${amount('daily','Mora diária %',t0?pct(t0.daily):'0')}
 ${field('group','Grupo',t0?.group||'')}${field('quota','Cota',t0?.quota||'')}${amount('bid','Lance R$',t0?.bid?cents(t0.bid):'0')}${field('awarded','Contemplado','sim','checkbox',t0?.awarded?'checked':'')}`}
 </section>${t0?`<p class="danger-zone">${btn('del:'+t0.id,icon(18)+'Excluir lançamento','danger')}</p>`:''}`,v=>{
 let t=build(v),a=schedule(t,db.cards)
 const others=all.filter(x=>x.t.id!==t.id)
 if(t.card)check(sum(others.filter(x=>x.t.card===t.card),'base')+sum(a,'amount')<=db.cards.find(c=>c.id===t.card).limit,'Limite insuficiente.')
 if(!t0&&db.entries.some(x=>!x.deleted&&['name','issued','due','value','category','card'].every(k=>x[k]===t[k]))&&!confirm('Lançamento semelhante já existe. Salvar outro?'))return
 if(!t0)assertOpen(db,t.due,'O primeiro vencimento')
 month=t.due.slice(0,7)
 if(page>=2&&page<=6&&t.category!==cats[page-1]&&!(page===3&&areaOfEntry(t)===cats[2])&&!(page===2&&areaOfEntry(t)===cats[1])&&!(page===6&&t.card))page=1
 if(!t0&&t.code){const dup=db.entries.find(x=>!x.deleted&&x.code===t.code);check(!dup,'Este código já foi lançado: '+(dup?.name||'')+'. Abra o lançamento existente para conferir.')}
 if(!t0)return add('entries',t,'Lançamento criado')
 if(scheduleKeys.some(k=>t[k]!==t0[k]))check(!lockedPayments(t0).length,'Este lançamento tem baixas em mês fechado. Só a descrição e o tipo podem mudar; para alterar valores, reabra o mês.')
 const data=structuredClone(db),i=data.entries.findIndex(x=>x.id===t.id)
 data.entries[i]=t
 try{rows(data)}catch(e){throw Error('Não foi possível aplicar a edição: '+e.message+' Estorne as baixas afetadas antes de mudar valores ou parcelas.')}
 save(data,'Lançamento editado',t.id)
 },v=>{
 let cc=v.category===cats[8]
 const subEl=$('[name=sub]')
 if(subEl&&subEl.dataset.cat!==v.category){
   const keep=subEl.value
   subEl.innerHTML=subOptions(v.category).map(x=>{let [value,name]=Array.isArray(x)?x:[x,x];return `<option value="${esc(value)}" ${value===keep?'selected':''}>${esc(name)}</option>`}).join('')
   const changed=!!subEl.dataset.cat
   subEl.dataset.cat=v.category
   subEl.parentElement.hidden=subEl.options.length<2&&!subEl.value
   const per=$('[name=per]');if(per&&!t0&&changed)per.value=defaultPer(v.category)
 }
 for(let k of ['group','quota','bid','awarded','card','due','rate']){
 let el=$('[name='+k+']')
 if(el)el.disabled=el.parentElement.hidden=k==='card'?!cc:k==='due'?cc:k==='rate'?v.mode===modes[0]:v.category!==cats[3]
 }
 if(cc&&!db.cards.length)return 'Cadastre primeiro um cartão na aba Cartões de crédito.'
 if(!v.value||!v.name)return 'Informe a descrição e o valor para ver a prévia.'
 const b=build({...v,per:$('[name=per]')?.value||v.per,sub:$('[name=sub]')?.value||'x'})
 let a=schedule(b,db.cards).map(x=>settle(x,[]))
 return `<p>Total ${money(b.value)} em ${b.count} ${b.count>1?'parcelas':'parcela'} · Parcelas a partir de ${money(Math.min(...a.map(x=>x.amount)))} · Atraso ${money(sum(a,x=>x.fine+x.mora))} · Total hoje <b>${money(sum(a,'left'))}</b></p><details ${b.count<=12?'open':''}><summary>Prévia das parcelas</summary>${a.map(x=>`<p>${x.i} · ${date(x.due)} · ${money(x.left)}<small>Amortização ${money(x.principal)} · Juros ${money(x.interest)} · Saldo principal ${money(x.balance)}</small></p>`).join('')}</details>`
 },t0?'Salvar alterações':'Salvar')
}
function removeEntry(id){
 const t=db.entries.find(x=>x.id===id)
 check(t&&!t.deleted,'Lançamento não encontrado.')
 check(!lockedPayments(t).length,'Este lançamento tem baixas em mês fechado. Reabra o mês para excluir.')
 const ids=new Set(schedule(t,db.cards).map(r=>r.id)),paid=db.payments.filter(p=>!p.voided&&ids.has(p.row))
 if(!confirm(`Excluir "${t.name}"?${paid.length?` As ${paid.length} baixas registradas serão estornadas e os movimentos de extrato ligados voltam a ficar pendentes.`:''} O registro fica no histórico.`))return
 const data=structuredClone(db),at=new Date().toISOString()
 Object.assign(data.entries.find(x=>x.id===id),{deleted:true,updated:at})
 for(const p of data.payments)if(!p.voided&&ids.has(p.row))unlink(data,p,at)
 for(const x of data.transactions)if(x.entry===id&&x.kind!=='pendente')resetTx(x,at)
 save(data,'Lançamento excluído',id)
}
function resetTx(x,at){for(const k of ['entry','row','payment','sub','card','target','pair'])delete x[k];x.kind='pendente';x.updated=at}
function unlink(data,p,at){
 Object.assign(p,{voided:true,updated:at})
 const x=p.tx&&data.transactions.find(y=>y.id===p.tx)
 if(!x||x.kind==='pendente')return
 if(x.kind==='vinculado'){resetTx(x,at);return}
 // Movimento do extrato que pagou esta conta volta a ficar pendente.
 const others=data.payments.filter(q=>q.tx===x.id&&!q.voided)
 for(const q of others)Object.assign(q,{voided:true,updated:at})
 if(x.entry&&['despesa','receita'].includes(x.kind)){const e=data.entries.find(t=>t.id===x.entry);if(e&&!e.deleted)Object.assign(e,{deleted:true,updated:at})}
 resetTx(x,at)
}
function voidPayment(pid){
 const p=db.payments.find(x=>x.id===pid)
 check(p&&!p.voided,'Baixa não encontrada.')
 assertOpen(db,p.date,'A baixa')
 if(!confirm(`Estornar a baixa de ${money(p.value)} em ${date(p.date)}?${p.tx?' O movimento do extrato ligado volta a ficar pendente no fechamento.':''}`))return
 const data=structuredClone(db);unlink(data,data.payments.find(x=>x.id===pid),new Date().toISOString())
 save(data,'Baixa estornada',pid)
}

function pay(id){
 if(dlg.open)dlg.close()
 let x=all.find(x=>x.id===id),p=db.payments.filter(y=>y.row===id&&!y.voided)
 check(x,'Lançamento não encontrado.')
 const own=db.accounts.filter(a=>a.kind!=='cartão')
 const title=x.left?(x.income?'Registrar recebimento':'Registrar pagamento')+' · '+esc(x.t.name):esc(x.t.name)
 modal(title,`<p class="paid-line">${date(x.due)} · ${esc(x.t.sub||x.t.category)} · ${rateLabel(x.t)} ${btn('edit:'+x.t.id,icon(20)+'Editar lançamento','soft')}</p>
 ${x.t.code?`<p class="paid-line"><small>${x.t.code.startsWith('000201')?'Pix copia e cola':'Linha digitável'}</small> <code class="code">${esc(x.t.code)}</code> ${btn('copy:'+x.t.id,'Copiar código','soft')}</p>`:''}
 <p>Principal ${money(x.principal)} · Juros ${money(x.interest)} · Multa ${money(x.fine)} · Mora ${money(x.mora)}</p>
 ${p.map(y=>`<p class="paid-line">Baixa ${date(y.date)} · ${money(y.value)}${y.account?' · '+esc(db.accounts.find(a=>a.id===y.account)?.name||''):''}${y.tx?' · <small>conciliada com extrato</small>':''} ${y.receipt?btn('receipt:'+y.receipt.id,icon(1)+'Ver comprovante','soft'):'<small>sem comprovante</small>'} ${btn('void:'+y.id,'Estornar','soft')}</p>`).join('')}
 ${x.left?`<section class="grid">${field('date','Data da baixa',today(),'date',`min="${p.at(-1)?.date||x.t.issued}" max="${today()}" required`)}${amount('value','Valor R$',(x.left/100).toFixed(2).replace('.',','))}
 ${own.length?select('account',x.income?'Recebido em':'Pago com',[['','Não informar'],...own.map(a=>[a.id,a.name])],''):''}
 <label class="file">Comprovante (opcional) · foto ou PDF<input name="receipt" type="file" accept="image/*,application/pdf"></label></section>`:''}`,
 x.left?async v=>{
   assertOpen(db,v.date,'A baixa')
   const payment={id:uid(),row:id,date:v.date,value:number(v.value)}
   if(v.account)payment.account=v.account
   const file=dlg.querySelector('[name=receipt]')?.files?.[0]
   let record=null
   if(file){
     const type=file.type||(/\.pdf$/i.test(file.name)?'application/pdf':'')
     check(receipts.types.includes(type)||type.startsWith('image/'),'Use uma foto ou um PDF como comprovante.')
     check(file.size>0&&file.size<=receipts.maxSize,'O comprovante deve ter até 10 MB.')
     payment.receipt={id:uid(),name:file.name.slice(-120)||'comprovante',type,size:file.size}
     record={id:payment.receipt.id,blob:file,type,name:payment.receipt.name,uploaded:false}
   }
   const test=structuredClone(db);test.payments.push(payment);rows(test)
   if(record)await receipts.put(record)
   add('payments',payment,x.income?'Recebimento':'Pagamento')
 }:null,
 x.left?v=>'Saldo na data · '+money(settle(x,p,v.date).left):null,'Confirmar baixa')
}
function chooser(){
 const open=all.filter(x=>!x.income&&x.left)
 modal('Registrar pagamento',open.length?`<p>Escolha a conta em aberto. Você poderá anexar o comprovante na próxima etapa.</p>${list(open)}`:emptyMsg('Nenhuma conta em aberto.'),null)
}
async function viewReceipt(rid){
 const p=db.payments.find(x=>x.receipt?.id===rid)
 check(p,'Comprovante não encontrado.')
 let blob=(await receipts.get(rid))?.blob
 if(!blob){
   check(drive.connected(),'Este comprovante foi anexado em outro aparelho. Conecte ao Google Drive para abri-lo.')
   blob=await drive.downloadReceipt(rid)
   check(blob,'O comprovante ainda não chegou ao Drive. Abra o app no aparelho em que ele foi anexado.')
   await receipts.put({id:rid,blob,type:p.receipt.type,name:p.receipt.name,uploaded:true})
 }
 const url=URL.createObjectURL(new Blob([blob],{type:p.receipt.type}))
 if(dlg.open)dlg.close()
 const r=p.receipt,image=r.type.startsWith('image/')&&!/hei[cf]/.test(r.type)
 modal('Comprovante',`<p>${esc(r.name)} · Baixa ${date(p.date)} · ${money(p.value)}</p>
 ${image?`<img class="receipt" src="${url}" alt="Comprovante do pagamento">`:r.type==='application/pdf'?`<iframe class="receipt" src="${url}" title="Comprovante do pagamento"></iframe>`:''}
 <p><a class="receipt-link" href="${url}" download="${esc(r.name)}" target="_blank" rel="noopener">Abrir ou baixar o arquivo</a></p>`,null)
 dlg.addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(url),1000),{once:true})
}
// ---------- Lançamento genérico: boleto (código de barras) ou Pix (QR Code) ----------
let scanMode='boleto'
function scanLaunch(){
 modal('Lançamento genérico',`<p>Leia o código de barras de um boleto ou o QR Code de um Pix. O app preenche valor, vencimento e, no Pix, o nome de quem recebe.</p>
 <div class="scan-modes">${btn('scanmode:boleto',icon(1)+'Código de barras (boleto)','primary')}${btn('scanmode:pix',icon(0)+'QR Code Pix','primary')}</div>
 <div id="cam" hidden><video muted playsinline></video><small id="cam-tip"></small>${btn('scanstop','Parar câmera','soft')}</div>
 <section class="grid"><label class="file">Ou tire/escolha uma foto do código<input name="photo" type="file" accept="image/*" capture="environment"></label>
 <label class="wide-field">Ou digite a linha digitável / cole o Pix copia e cola<textarea name="code" rows="2" inputmode="text" autocomplete="off"></textarea></label></section>`,v=>{
   check(v.code.trim(),'Leia um código, tire uma foto ou digite a linha digitável.')
   afterCode(decode(v.code))
 },()=>{
   const photo=dlg.querySelector('[name=photo]'),file=photo?.files?.[0]
   if(file&&photo.dataset.done!==file.name+file.size){
     photo.dataset.done=file.name+file.size
     const out=dlg.querySelector('output');out.textContent='Lendo a foto…'
     scanner.fromImage(file,scanMode).then(list=>{
       for(const raw of list){try{const r=decode(raw);out.textContent='';return afterCode(r)}catch{}}
       out.textContent='Não encontrei um código válido na foto. Aproxime, evite reflexo e tente de novo, ou digite o código.'
     }).catch(e=>out.textContent=e.message)
   }
   return ''
 },'Continuar')
}
async function camera(kind){
 scanMode=kind
 const box=$('#cam'),tip=$('#cam-tip');box.hidden=false
 tip.textContent=kind==='pix'?'Aponte para o QR Code Pix.':'Deixe o código de barras na horizontal, ocupando a largura da tela.'
 let last=''
 await scanner.start(box.querySelector('video'),kind,raw=>{
   try{const r=decode(raw);afterCode(r);return true}
   catch(e){if(raw!==last){last=raw;tip.textContent=e.message}return false}
 },()=>{})
}
function afterCode(r){
 scanner.stop()
 const code=r.type==='pix'?r.code:r.line
 const dup=db.entries.find(x=>!x.deleted&&x.code===code)
 const facts=r.type==='pix'?[['Recebedor',r.name||'não informado'],['Cidade',r.city],['Chave',r.key||(r.dynamic?'QR dinâmico':'')],['Valor',r.value?money(r.value):'não informado no QR']]
  :r.type==='boleto'?[['Banco emissor',r.bankName],['Vencimento',r.due?date(r.due):'não informado'],['Valor',r.value?money(r.value):'em aberto no boleto'],['Linha digitável',r.line]]
  :[['Tipo',r.segment],['Vencimento',r.due?date(r.due):'confira na conta'],['Valor',r.value?money(r.value):'não informado'],['Código',r.line]]
 modal(r.type==='pix'?'Pix lido':r.type==='boleto'?'Boleto lido':'Conta de consumo lida',`
 ${dup?`<p class="note red">Atenção: este código já está lançado em "${esc(dup.name)}". Para não duplicar, feche e abra o lançamento existente.</p>`:''}
 <dl class="facts">${facts.filter(f=>f[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
 ${r.type==='boleto'?'<p><small>O código do boleto não traz o nome de quem cobra. Informe o credor na próxima tela.</small></p>':''}
 <section class="grid">${select('how','Este pagamento é',[['vista','À vista (pagamento único)'],['parcela','Parcela de um parcelamento ou carnê']],'vista')}
 ${integer('n','Quantas parcelas faltam, contando esta',2,360)}
 ${amount('value','Valor desta parcela R$',r.value?(r.value/100).toFixed(2).replace('.',','):'')}
 ${field('due','Vencimento',r.due||today(),'date','required')}</section>`,v=>{
   check(!dup,'Este código já foi lançado.')
   const n=v.how==='parcela'?+v.n:1
   check(n>=1&&n<=360,'Informe de 1 a 360 parcelas.')
   const value=number(v.value)
   const sub=r.sub||''
   const category=areaOf(sub)||cats[0]
   const name=r.type==='pix'?(r.name?'Pix · '+r.name:'Pix'):r.type==='boleto'?'Boleto · '+r.bankName:r.segment
   entry(category,null,false,sub,null,{category,sub,name:name.slice(0,120),party:r.type==='pix'?[r.name,r.city].filter(Boolean).join(' · ').slice(0,120):'',value,per:'parcela',count:n,due:v.due,issued:today(),code,
     note:r.type==='boleto'?'Preencha o credor e o tipo de gasto. O código fica guardado para você copiar na hora de pagar.':'Confira o tipo de gasto antes de salvar.'})
 },v=>{const el=$('[name=n]');if(el)el.parentElement.hidden=v.how!=='parcela';return ''},'Continuar')
}
// ---------- Fechamento do mês e conciliação bancária ----------
const kinds={pendente:'Pendente',ignorar:'Ignorado',despesa:'Nova despesa',receita:'Nova entrada',conciliado:'Conciliado com conta do sistema',vinculado:'Vinculado a baixa existente',fatura:'Pagamento de fatura',transferência:'Transferência entre contas',compra:'Compra no cartão'}
const signed=v=>`<b class="${v<0?'red':v>0?'green':''}">${money(v)}</b>`
function closingPage(){
 const list=balances(db,everything,month),isClosed=closed(db,month)
 const record=db.closings.filter(c=>c.month===month).at(-1)
 const cardsAcc=db.accounts.filter(a=>a.kind==='cartão')
 const txs=db.transactions.filter(t=>t.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date))
 const pending=list.flatMap(b=>b.pending).concat(db.transactions.filter(t=>t.kind==='pendente'&&cardsAcc.some(a=>a.id===t.account)&&t.date<=monthEnd(month)))
 const diffs=list.filter(b=>b.diff)
 const name=id=>esc(db.accounts.find(a=>a.id===id)?.name||'')
 return `<article class="${isClosed?'closed':''}"><header><h2>${icon(19)}${isClosed?'Mês fechado':'Fechamento de '+fmt(month)}</h2>
 ${isClosed?btn('reopen','Reabrir mês','soft'):btn('close-month',icon(19)+'Fechar mês','primary')}</header>
 ${isClosed?`<p>Fechado em ${new Date(record.at).toLocaleString('pt-BR')}. Baixas, estornos e importações com data neste mês ficam bloqueados até reabrir.</p>`:
 `<ol class="steps"><li class="${db.accounts.length?'ok':''}">Cadastre suas contas bancárias e cartões</li><li class="${list.length&&list.every(b=>b.statement!==null)?'ok':''}">Importe o extrato OFX de cada conta e de cada cartão</li><li class="${pending.length?'':'ok'}">Classifique os movimentos pendentes (${pending.length})</li><li class="${list.length&&!diffs.length&&list.every(b=>b.statement!==null)?'ok':''}">Confira saldo do extrato × saldo do sistema</li><li>Feche o mês</li></ol>`}</article>
 <article><header><h2>${icon(21)}Contas e saldos</h2><span>${btn('account','+ Conta',' soft')}${btn('ofx',icon(22)+'Importar OFX','primary')}</span></header>
 ${list.length?`<div class="table">${list.map(b=>`<div class="acc">
 <div><b>${esc(b.account.name)}</b><small>${esc(b.account.bank||b.account.kind)}${b.account.number?' · '+esc(b.account.number):''}</small></div>
 <div><small>Saldo inicial${b.openingDate?' ('+date(b.openingDate)+')':''}</small>${money(b.opening)}</div>
 <div><small>Entradas / saídas no mês</small><span class="green">${money(b.in)}</span> / <span class="red">${money(b.out)}</span></div>
 <div><small>Saldo no sistema</small><b>${money(b.system)}</b></div>
 <div><small>Saldo do extrato${b.statementDate?' em '+date(b.statementDate):''}</small><b>${b.statement===null?'—':money(b.statement)}</b></div>
 <div><small>Diferença</small>${b.diff===null?'<span>importe o extrato</span>':b.diff?signed(b.diff):'<b class="green">Conciliado ✓</b>'}</div>
 <div class="acts">${btn('ofx:'+b.account.id,icon(22)+'OFX','soft')}${btn('accedit:'+b.account.id,icon(20),'soft')}</div></div>`).join('')}</div>`:emptyMsg('Cadastre a conta corrente, a poupança e a carteira (dinheiro) para comparar o caixa.')}
 ${cardsAcc.length?`<h3>Extratos de cartão</h3>${cardsAcc.map(a=>`<p class="paid-line"><b>${esc(a.name)}</b> <small>${db.transactions.filter(t=>t.account===a.id&&t.date.startsWith(month)).length} movimentos no mês</small> ${btn('ofx:'+a.id,icon(22)+'OFX','soft')}${btn('accedit:'+a.id,icon(20),'soft')}</p>`).join('')}`:''}
 <details><summary>Como a conciliação evita duplicidade</summary>O saldo do sistema soma o saldo inicial, as baixas registradas com a conta escolhida e as transferências. Cada movimento do extrato só entra uma vez (pelo código FITID). Se já existe conta lançada com o mesmo valor e vencimento próximo, o sistema sugere baixar essa conta em vez de criar outra. Pagamento de fatura no extrato do banco baixa as compras do cartão, que já foram lançadas pelo extrato do cartão; não vira despesa nova. Transferências entre suas contas são pareadas pelo valor oposto e não contam como gasto nem como entrada.</details></article>
 <article><header><h2>${icon(10)}Pendentes de classificação (${pending.length})</h2></header>
 ${pending.length?`<div class="list">${pending.map(t=>`<div class="row"><i class="${t.amount>0?'green':''}">${icon(t.amount>0?13:12)}</i><div><b>${esc(t.memo)}</b><small>${name(t.account)}</small></div><div>${date(t.date)}</div><div>${signed(t.amount)}</div>${btn('classify:'+t.id,'Classificar','soft')}</div>`).join('')}</div>`:emptyMsg('Nenhum movimento pendente.')}</article>
 <article><details ${txs.length&&txs.length<=15?'open':''}><summary>Movimentos importados no mês (${txs.length})</summary>
 ${txs.map(t=>`<p class="paid-line">${date(t.date)} · ${esc(t.memo)} · ${signed(t.amount)} <small>${name(t.account)} · ${kinds[t.kind]||t.kind}${t.sub?' · '+esc(t.sub):''}${t.target?' · '+name(t.target):''}</small></p>`).join('')||emptyMsg('Nada importado neste mês.')}</details></article>`
}
function accountForm(id){
 const a=db.accounts.find(x=>x.id===id)
 const cents=x=>x===undefined||x===null||x===''?'':(x<0?'-':'')+(Math.abs(x)/100).toFixed(2).replace('.',',')
 modal(a?'Editar conta':'Nova conta',`<section class="grid">${required('name','Nome (ex.: Nubank, Itaú corrente)').replace('value=""',`value="${esc(a?.name||'')}"`)}
 ${select('kind','Tipo',[['corrente','Conta corrente'],['poupança','Poupança / investimento'],['cartão','Cartão de crédito'],['dinheiro','Dinheiro (carteira)']],a?.kind||'corrente')}
 ${field('bank','Banco',a?.bank||'')}${field('number','Número da conta (para reconhecer o OFX)',a?.number||'')}
 ${select('card','Cartão cadastrado',[['','Escolha'],...db.cards.map(c=>[c.id,c.name])],a?.card||'')}
 ${field('opening','Saldo inicial R$ (vazio = pegar do 1º OFX)',cents(a?.opening),'text','inputmode="decimal"')}${field('openingDate','Data do saldo inicial',a?.openingDate||'','date')}</section>`,v=>{
   const opening=v.opening.trim()?(v.opening.trim().startsWith('-')?-number(v.opening.trim().slice(1)):number(v.opening)):undefined
   const acc={...(a||{}),id:a?.id||uid(),name:v.name.trim(),kind:v.kind,bank:v.bank.trim(),number:v.number.trim(),updated:new Date().toISOString()}
   if(v.kind==='cartão'){check(v.card,'Escolha o cartão. Cadastre-o antes em Cartões de crédito.');acc.card=v.card}else delete acc.card
   if(opening===undefined){delete acc.opening;delete acc.openingDate}else{acc.opening=opening;acc.openingDate=v.openingDate||today()}
   const data=structuredClone(db)
   if(a)data.accounts[data.accounts.findIndex(x=>x.id===a.id)]=acc;else data.accounts.push(acc)
   save(data,a?'Conta alterada':'Conta cadastrada',acc.id)
 },v=>{const el=$('[name=card]');if(el)el.parentElement.hidden=v.kind!=='cartão'})
}
const subSelect=(name,credit,cardAcc,value)=>{
 const groups=credit?Object.entries(incomeSubs).map(([k,l])=>['Entradas · '+k,l]):Object.entries(areas).filter(([k])=>!cardAcc||k!=='Despesas a Pagar').map(([k,l])=>[k,l])
 return `<select name="${name}" aria-label="Tipo"><option value="">Escolha o tipo</option>${groups.map(([g,l])=>`<optgroup label="${esc(g)}">${l.map(x=>`<option ${x===value?'selected':''}>${esc(x)}</option>`).join('')}</optgroup>`).join('')}</select>`
}
function reviewRows(acc,items){
 return `<div class="review">${items.map(({x,s},i)=>`<div class="tx" data-i="${i}">
 <div><b>${esc(x.memo)}</b><small>${date(x.date)} · ${signed(x.amount)}</small></div>
 <label>Ação<select name="a_${i}">${s.opts.map(([v,l])=>`<option value="${esc(v)}" ${v===s.value?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
 <label class="sub-pick">Tipo${subSelect('s_'+i,x.amount>0,acc.kind==='cartão',s.sub)}</label>
 ${s.transfer&&!s.value.startsWith('transf')?'<small class="gold">Parece transferência: se for entre suas contas, escolha Transferência.</small>':''}</div>`).join('')}</div>`
}
function toggleSubs(){
 for(const el of dlg.querySelectorAll('.tx')){
   const a=el.querySelector('[name^=a_]').value
   el.querySelector('.sub-pick').hidden=!['despesa','receita','compra'].includes(a)
 }
}
function importOfx(accountId){
 const choices=db.accounts.map(a=>[a.id,a.name+(a.kind==='cartão'?' · cartão':'')])
 check(choices.length,'Cadastre primeiro a conta (botão + Conta).')
 modal('Importar extrato OFX',`<p>No app ou site do banco, exporte o extrato do mês em OFX (Money/Quicken). Movimentos já importados são ignorados automaticamente.</p>
 <section class="grid">${select('account','Conta do extrato',[['','Reconhecer pelo arquivo'],...choices],accountId||'')}
 <label class="file">Arquivo OFX<input name="file" type="file" accept=".ofx,.OFX,application/x-ofx,text/plain" required></label></section>`,async v=>{
   const file=dlg.querySelector('[name=file]').files[0]
   check(file,'Escolha o arquivo OFX.')
   const parsed=ofx.parse(await ofx.readFile(file))
   const digits=x=>String(x||'').replace(/\D/g,'')
   let acc=db.accounts.find(a=>a.id===v.account)||db.accounts.find(a=>digits(a.number).length>=4&&(digits(parsed.number).includes(digits(a.number))||digits(a.number).includes(digits(parsed.number))&&digits(parsed.number).length>=4))
   check(acc,'Não reconheci a conta deste arquivo (número '+(parsed.number||'não informado')+'). Escolha a conta na lista ou informe o número no cadastro da conta.')
   check(parsed.card===(acc.kind==='cartão')||confirm(parsed.card?'O arquivo é de cartão de crédito, mas a conta escolhida não é cartão. Continuar?':'O arquivo é de conta bancária, mas a conta escolhida é cartão. Continuar?'),'Importação cancelada.')
   const novos=fresh(db,acc.id,parsed.transactions)
   const items=novos.map(x=>({x,s:suggest(db,everything,acc.id,x)}))
   review(acc,parsed,items)
 },null,'Ler arquivo')
}
function review(acc,parsed,items){
 const repeated=parsed.transactions.length-items.length
 modal('Conferir extrato · '+esc(acc.name),`<p>${parsed.start?date(parsed.start)+' a '+date(parsed.end||parsed.balanceDate)+' · ':''}${items.length} movimentos novos${repeated?` · ${repeated} já importados (ignorados)`:''}${parsed.balance!==null&&acc.kind!=='cartão'?` · Saldo do extrato ${money(parsed.balance)} em ${date(parsed.balanceDate)}`:''}</p>
 ${acc.kind!=='cartão'&&(acc.opening===undefined)&&parsed.balance!==null?`<p><small>O saldo inicial desta conta será calculado pelo arquivo: ${money(parsed.balance-parsed.transactions.reduce((s,x)=>s+x.amount,0))}.</small></p>`:''}
 ${items.length?reviewRows(acc,items):emptyMsg('Nenhum movimento novo. O saldo do extrato será registrado.')}`,v=>{
   const chosen=items.map(({x},i)=>({x,choice:v['a_'+i],sub:v['s_'+i]}))
   const data=structuredClone(db)
   const r=applyStatement(data,acc.id,chosen,parsed)
   save(data,`Extrato importado · ${acc.name} · ${chosen.length} movimentos`,acc.id)
   toast(`${chosen.length} movimentos importados · ${r.created} lançamentos criados · ${r.linked} conciliados`)
 },()=>{toggleSubs();return ''},'Aplicar conciliação')
}
function classifyTx(id){
 const t=db.transactions.find(x=>x.id===id),acc=db.accounts.find(a=>a.id===t.account)
 const x={fitid:t.fitid,date:t.date,amount:t.amount,memo:t.memo}
 const s=suggest({...db,transactions:db.transactions.filter(y=>y.id!==id)},everything,acc.id,x)
 if(s.value==='pendente'&&s.opts.some(o=>o[0]==='despesa'||o[0]==='receita'))s.value=t.amount>0?'receita':'despesa'
 modal('Classificar movimento · '+esc(acc.name),reviewRows(acc,[{x,s}]),v=>{
   check(v.a_0!=='pendente','Escolha uma ação.')
   const data=structuredClone(db);classifyLater(data,id,v.a_0,v.s_0)
   save(data,'Movimento classificado',id)
 },()=>{toggleSubs();return ''},'Salvar')
}
function closeMonth(){
 const list=balances(db,everything,month)
 const pending=db.transactions.filter(t=>t.kind==='pendente'&&t.date<=monthEnd(month))
 check(!pending.length,`Há ${pending.length} movimentos pendentes de classificação até ${date(monthEnd(month))}.`)
 const missing=list.filter(b=>b.statement===null&&b.account.kind!=='dinheiro'),diff=list.filter(b=>b.diff)
 if((missing.length||diff.length)&&!confirm(`${missing.length?missing.length+' conta(s) sem extrato importado. ':''}${diff.length?'Diferenças: '+diff.map(b=>b.account.name+' '+money(b.diff)).join(', ')+'. ':''}Fechar mesmo assim?`))return
 const data=structuredClone(db),c={id:uid(),month,at:new Date().toISOString(),balances:list.map(b=>({account:b.account.id,system:b.system,statement:b.statement}))}
 data.closings.push(c);save(data,'Mês fechado · '+month,c.id)
}
function reopenMonth(){
 const c=db.closings.filter(x=>x.month===month&&!x.reopened).at(-1)
 if(!c||!confirm('Reabrir '+fmt(month)+'? As baixas e importações deste mês voltam a poder ser alteradas.'))return
 const data=structuredClone(db);Object.assign(data.closings.find(x=>x.id===c.id),{reopened:true,updated:new Date().toISOString()})
 save(data,'Mês reaberto · '+month,c.id)
}
function restore(data,action){
 rows(data)
 if(confirm('Substituir a cópia local? Ao sincronizar, os registros importados serão combinados com os do Drive.'))save(structuredClone(data),action,data.id)
}
main.onchange=async e=>{
 try{
 if(e.target.id==='file'){
 let file=e.target.files[0];if(!file)return
 e.target.value='';restore(JSON.parse(await file.text()),'Importação')
 }else if(e.target.name==='days'){days=+e.target.value;render()}
 else if(page!==8){filter[e.target.name]=e.target.value;render()}
 }catch(err){fail(err)}
}
let busy=false
dlg.addEventListener('close',()=>scanner.stop())
document.onclick=async e=>{
 let button=e.target.closest('[data-a]')
 if(!button||busy)return
 let [a,k]=button.dataset.a.split(':')
 try{
 switch(a){
 case 'menu':return menu(button.getAttribute('aria-expanded')!=='true')
 case 'page':menu(false);$('[role=status]').hidden=true;page=+k;if(page===startPage)month=now();filter={};window.scrollTo(0,0);break
 case 'theme':localStorage.theme=document.body.classList.toggle('dark')?'dark':'light';break
 case 'prev':case 'next':month=shift(month+'-01',a==='prev'?-1:1).slice(0,7);filter={};break
 case 'today':month=now();filter={};break
 case 'close':return dlg.close()
 case 'new':return entry(k|| (page===6?cats[8]:undefined))
 case 'income':return entry('',null,true)
 case 'buy':return entry(cats[8],k)
 case 'pay':return pay(k)
 case 'edit':{if(dlg.open)dlg.close();return entry(null,null,false,'',db.entries.find(x=>x.id===k))}
 case 'del':{if(dlg.open)dlg.close();return removeEntry(k)}
 case 'void':{if(dlg.open)dlg.close();return voidPayment(k)}
 case 'copy':{const t=db.entries.find(x=>x.id===k);try{await navigator.clipboard.writeText(t.code);toast('Código copiado')}catch{prompt('Copie o código:',t.code)}return}
 case 'newsub':return entry(areaOf(k)||cats[0],null,false,k)
 case 'scan':return scanLaunch()
 case 'scanmode':return await camera(k)
 case 'scanstop':scanner.stop();$('#cam').hidden=true;return
 case 'account':return accountForm()
 case 'accedit':return accountForm(k)
 case 'ofx':return importOfx(k)
 case 'classify':return classifyTx(k)
 case 'close-month':return closeMonth()
 case 'reopen':return reopenMonth()
 case 'register':return chooser()
 case 'receipt':return await viewReceipt(k)
 case 'card':return newCard()
 case 'award':{
 let copy=structuredClone(db),t=copy.entries.find(x=>x.id===k)
 t.awarded=!t.awarded;return save(copy,'Contemplação alterada',k)
 }
 case 'export':{
 let link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([snapshot||JSON.stringify(db,null,2)],{type:'application/json'}))
 link.download=drive.filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);return
 }
 case 'import':return $('#file').click()
 case 'disconnect':automatic.stop();manualLogin=false;drive.forget();report('Desconectado · dados locais preservados');break
 case 'create-drive':{
   check(!localStorage.getItem(bindingKey),'Confira a conta conectada.')
   if(!confirm('Criar um novo arquivo financeiro nesta conta Google com os registros deste navegador?'))return
   busy=true
   const created=await drive.push(current(),null)
   localStorage.setItem(bindingKey,created.id)
   sync();break
 }
 case 'connect':
 if($('[name=client]'))localStorage.client=$('[name=client]').value.trim()
 busy=true
 if(!googleReady){await drive.loadGoogle();googleReady=true;break}
 await drive.connect(drive.hosted()?drive.clientId:localStorage.client)
 manualLogin=true;resumeBlocked=false
 case 'sync':report('Sincronizando…');sync();break
 }
 render()
 }catch(err){if(busy)render();fail(err)}finally{busy=false}
}
let lastDay=today()
window.addEventListener('focus',()=>{if(today()!==lastDay&&!dlg.open){lastDay=today();render()}sync()})
window.addEventListener('online',sync)
window.addEventListener('offline',sync)
window.addEventListener('storage',e=>{
 if(e.key===drive.preference&&e.newValue==='off'){
   automatic.stop();manualLogin=false;report('Desconectado · dados locais preservados');return
 }
 if(e.key!==key||!e.newValue)return
 try{
   const next=JSON.parse(e.newValue);rows(next)
   if(localStorage.getItem(key)!==e.newValue)return
   snapshot=e.newValue;db=next
   if(!dlg.open)render()
   else dlg.addEventListener('close',()=>render(),{once:true})
   sync()
 }catch(e){report(e.message)}
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
setInterval(()=>{if(!document.hidden)sync()},15000)
render()
if(drive.hosted())sync()
