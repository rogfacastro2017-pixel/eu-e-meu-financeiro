import {categories as cats,incomes,modes,uid,check,number,money,date,today,shift,invoice,schedule,settle,empty,sum,rows} from './financeEngine.js?v=20261220r'
import * as drive from './driveSync.js?v=20261220r'
import * as receipts from './receipts.js?v=20261220r'
import {synchronizer,hasRecords} from './autoSync.js?v=20261220r'
import {areas,incomeSubs,legacy,subsFor,areaOfEntry,areaOf,categoryFor,special,hidden} from './catalog.js?v=20261220r'
import * as ofx from './ofx.js?v=20261220r'
import {textPages,parsePayslip,groupOf,payroll as calcPayroll} from './payslip.js?v=20261220r'
import {decode} from './codes.js?v=20261220r'
import {lendModes,lendParcels,lendStatus,checkLend,whats,foldName,nextCode,codeTxt,findPerson,linkPeople} from './lends.js?v=20261220r'
import * as scanner from './scanner.js?v=20261220r'
import {buildPdf,download as downloadPdf} from './report.js?v=20261220r'
import {suggest,apply as applyStatement,classifyLater,balances,fresh,closed,assertOpen,lastDay as monthEnd,recurring,createRecurring,normalize,linkPayroll} from './reconcile.js?v=20261220r'
const dlg=document.querySelector("dialog"),$=s=>(dlg.open&&dlg.querySelector(s))||document.querySelector(s),main=document.querySelector("main")
const key='eemf.v1',now=()=>today().slice(0,7),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const startPage=9
let db=empty(),all=[],everything=[],month=now(),page=startPage,days=7,filter={},snapshot=null,googleReady=false
let syncLabel='Somente neste dispositivo · Conectar ao Drive',invalidLocal=false
const bindingKey=key+'.driveFile'
let restoring=false,resumeBlocked=false,manualLogin=false
try{
 const view=drive.finishResume()
 if(view){
   if(Number.isInteger(view.page)&&view.page>=0&&view.page<=13)page=view.page
   if(/^\d{4}-\d{2}$/.test(view.month))month=view.month
 }
}catch{resumeBlocked=true;syncLabel='Reconecte ao Google para confirmar sua conta.'}
let timer
function toast(msg,kind='',ms=5000){
 const el=$('[role=status]');el.textContent=msg;el.className=kind;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,ms)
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
 upperAll(data)
 const before=db.entries.find(e=>e.id===target),after=data.entries.find(e=>e.id===target)
 const watch=after&&!after.deleted&&!incomes.includes(after.category)&&(!before||before.value!==after.value||before.due!==after.due)?after:null
 if(action)data.audit.push({id:uid(),action,target,at:new Date().toISOString()}),data.revision++
 rows(data)
 check(localStorage.getItem(key)===snapshot,'Outra aba alterou os dados. Recarregue a página.')
 const json=JSON.stringify(data)
 localStorage.setItem(key,json);snapshot=json;db=data;invalidLocal=false;filter={};dlg.close();render()
 if(drive.connected())report('Salvo localmente · sincronizando…')
 else toast('Salvo neste navegador')
 if(watch){const r=all.find(x=>x.t.id===watch.id);if(r)equilibriumAlert(r.due.slice(0,7))}
 sync()
}
// Ponto de equilíbrio: despesas do mês x recebimentos previstos do mesmo mês.
function equilibrium(m=month){
 const a=monthly(m),inc=sum(a.filter(income),total),exp=sum(a.filter(out),total)
 return {inc,exp,ok:inc>0&&exp<=inc,pct:inc?Math.round(100*exp/inc):0,rest:inc-exp}
}
function equilibriumAlert(m){
 const e=equilibrium(m),when=fmt(m)
 if(!e.inc)return toast(`Cuidado: não há recebimentos previstos em ${when}. Lance o salário ou as entradas do mês para acompanhar o verdinho.`,'alert-red',9000)
 if(e.ok)toast(`Você está no verdinho! ${when}: despesas de ${money(e.exp)} para ${money(e.inc)} previstos (${e.pct}% usado, sobram ${money(e.rest)}).`,'alert-green',9000)
 else toast(`Cuidado, você não está mais no verdinho. Atenção com as despesas! ${when}: as despesas passaram ${money(-e.rest)} do previsto para receber (${e.pct}%).`,'alert-red',10000)
}
function equilibriumBox(m=month){
 const e=equilibrium(m)
 const msg=!e.inc?'Sem recebimentos previstos neste mês. Lance o salário ou as entradas para acompanhar.':e.ok?`Você está no verdinho. Sobram ${money(e.rest)} das entradas previstas.`:`Cuidado, você não está mais no verdinho. As despesas passaram ${money(-e.rest)} do previsto.`
 return `<button type="button" class="equil ${e.ok?'green':'red'}" data-a="goto:1">
 <span class="equil-head"><b>Ponto de equilíbrio · ${fmt(m)}</b><strong>${e.inc?e.pct+'%':'—'}</strong></span>
 <span class="equil-bar"><i style="width:${Math.min(100,e.pct)}%"></i></span>
 <small>${msg} Despesas ${money(e.exp)} · Entradas previstas ${money(e.inc)}</small></button>`
}
const titles=['Resumo geral','Despesas a pagar','Despesas pessoais','Despesas de casa','Consórcios','Financiamentos','Cartões de crédito','Valores a receber','Dados e Google Drive','Início','Fechamento do mês','Juros e multas','Emprestei','Empréstimos']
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
'M9 11l3 3 8-8M20 12v7H4V5h11','M4 20h4L19 9l-4-4L4 16z','M3 10h18M5 10v7m5-7v7m4-7v7m5-7v7M3 21h18M12 3l9 5H3z','M12 16V4M6 10l6-6 6 6M4 20h16','M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2']
const icon=i=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`
const btn=(a,s,c='')=>`<button type="button" data-a="${a}" class="${c}">${s}</button>`
const fmt=(m,short=false)=>new Date(m+'-01T12:00').toLocaleDateString('pt-BR',{month:short?'short':'long',year:short?undefined:'numeric'}).replace(' de ',' ').replace('.','')
const field=(k,s,v='',type='text',extra='')=>`<label>${s}<input name="${k}" type="${type}" value="${esc(v)}" maxlength="120" ${extra}></label>`
const select=(k,s,a,v)=>`<label>${s}<select name="${k}">${a.map(x=>{
 let [value,name]=Array.isArray(x)?x:[x,x]
 return `<option value="${esc(value)}" ${value==v?'selected':''}>${esc(name)}</option>`
}).join('')}</select></label>`
const emptyMsg=s=>`<p class="empty">${s}</p>`
function metric(name,value,i,color='',go=''){
 return go?`<button type="button" class="metric-link" data-a="goto:${go}"><article><small><i class="${color}">${icon(i)}</i>${name}</small><strong>${value}</strong></article></button>`:`<article><small><i class="${color}">${icon(i)}</i>${name}</small><strong>${value}</strong></article>`
}
const monthly=(m=month)=>all.filter(x=>x.due.startsWith(m))
const income=x=>x.income,out=x=>!x.income,total=x=>x.left+x.paid
function list(a){
 return a.length?`<div class="list">${a.map(x=>`<div class="row" data-a="pay:${x.id}" role="button" tabindex="0">
 <i class="${x.income?'green':''}">${icon(x.income?13:x.t.card?6:1)}</i>
 <div><b>${esc(x.t.name)} ${x.t.count>1?`· ${x.i}/${x.t.count}`:''}</b><small>${esc(x.t.sub==='Cartão de crédito'&&!x.t.card?'Cartão de crédito (fatura)':x.t.sub||x.t.category)}${x.t.bill?' · <span class="gold">na fatura do cartão</span>':''}${x.t.original?' · detalhada (total '+money(x.t.original)+')':''}${x.t.estimate&&x.left?' · <span class="gold">valor estimado</span>':''}${x.t.card?' · '+esc(db.cards.find(c=>c.id===x.t.card)?.name||'cartão'):''} ${esc(x.t.party)}</small></div>
 <div>${date(x.due)}<small class="${x.overdue?'red':''}">${x.status}${x.overdue&&x.paid?' em atraso':''}</small></div>
 <div><b>${money(x.left||x.paid)}</b><small>${x.left?'Em aberto':'Liquidado'}</small></div>
 <div class="row-acts">${btn('edit:'+x.t.id,icon(20)+'<span>Editar</span>','soft edit')}${btn('pay:'+x.id,x.left?(x.income?'Receber':'Pagar'):'Detalhes','soft')}</div></div>`).join('')}</div>`:emptyMsg('Nenhum lançamento neste período.')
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
 return equilibriumBox()+`<section class="metrics">
 ${metric('Saldo projetado',money(receive-pay),15)}
 ${metric('A pagar no mês',money(pay),12,'red','1')}
 ${metric('A receber no mês',money(receive),13,'green','7')}
 ${metric('Falta para quitar o mês',money(Math.max(0,pay-receive)),1,'gold','1:status=Aberta')}
 ${metric('Juros e multas pagos no mês',money(sum(a,x=>x.feesPaid+x.extraPaid)),5,'red','11')}
 ${metric('Média recebida · 6 meses',money(Math.round(sum(receipts,'value')/6)),7,'green','7:range=Tudo')}</section>
 <p class="hint">Juros médios dos financiamentos: ${rate}. Toque em qualquer valor para ver a origem.</p>
 <details><summary>Como interpretar os valores</summary>Totais por vencimento, incluindo baixas e encargos. O saldo considera todas as entradas previstas e realizadas do mês, sem caixa inicial. Em aberto ${money(sum(exp,'left'))}. Juros mensais ponderados pelo principal amortizado, sem taxas fixas. Média por data de recebimento, incluindo meses zerados e o mês selecionado.</details>
 <article><header><h2>${icon(10)}Central de alertas</h2>${select('days','',[3,7,15].map(n=>[n,'Próximos '+n+' dias']),days)}</header>
 <div class="groups">${groups.map((g,i)=>`<button type="button" data-a="goto:1:${['status=Vencida','due='+d,'range=Tudo'][i]}" class="${['red','gold','green'][i]}">${['Vencidas','Vencem hoje','A vencer'][i]} (${g.length}) <b>${money(sum(g,'left'))}</b></button>`).join('')}</div>
 ${alerts.length?list(alerts):emptyMsg('Tudo em dia. Nenhuma conta pendente nessa janela.')}</article>
 <section class="charts"><article><h2>Despesas por tipo</h2><div class="pie"><div style="background:${pay?'conic-gradient('+gradient+')':'var(--line)'}"></div><section>${parts.map(([c,v],i)=>c==='Demais tipos'?`<small><em style="background:${colors[i]}"></em>${c} <b>${money(v)}</b></small>`:`<button type="button" class="legend" data-a="goto:1:sub=${encodeURIComponent(c)}"><em style="background:${colors[i]}"></em>${esc(c)} <b>${money(v)}</b></button>`).join('')||'Sem despesas'}</section></div></article>
 <article><h2>Evolução mensal</h2><small><em></em>Entradas <em class="blue"></em>Despesas</small>
 <div class="bars">${bars.map(([a,b],i)=>`<div title="${money(a)} / ${money(b)}" data-a="gomonth:${months[i]}" role="button" tabindex="0"><span style="height:${100*a/max}%"></span><span class="blue" style="height:${100*b/max}%"></span><small>${fmt(months[i],true)}</small></div>`).join('')}</div></article></section>`
}

const home=cats.slice(5,8)
const homeShortcuts=['Supermercado','Itens do dia a dia (limpeza e higiene)','Energia elétrica','Água e esgoto','Aluguel','Internet, TV e telefone fixo']
function ledger(){
 let options=page===7?incomes:page===3?[cats[2],...home]:page===1?cats:page===13?[cats[4]]:[cats[page-1]]
 const area=page===2?cats[1]:page===3?cats[2]:''
 let subset=all.filter(x=>area?areaOfEntry(x.t)===area:options.includes(x.t.category)).filter(x=>page===13?x.t.sub==='Empréstimos pessoais':page===5?x.t.sub!=='Empréstimos pessoais':true)
 const subs=[...new Set(subset.map(x=>x.t.sub||legacy[x.t.category]).filter(Boolean))].sort()
 let shown=subset.filter(x=>(filter.range==='Tudo'||x.due.startsWith(month))&&(!filter.category||x.t.category===filter.category)&&(!filter.sub||(x.t.sub||legacy[x.t.category])===filter.sub)&&(!filter.status||x.status===filter.status||filter.status==='Vencida'&&x.overdue)&&(!filter.due||filter.due===x.due))
 let contracts=[...new Set(subset.map(x=>x.t))]
 return (page===7?salaryBox():'')+
 ([4,5,13].includes(page)?contracts.map(t=>{
 let a=subset.filter(x=>x.t===t),n=a.filter(x=>!x.left).length
 return `<article><h2>${esc(t.name)}</h2>${n} pagas · ${a.length-n} restantes · Saldo com encargos ${money(sum(a,'left'))}
 <p>${page===4?`Grupo ${esc(t.group)} · Cota ${esc(t.quota)} · Lance ${money(t.bid)} · ${t.awarded?'Contemplado':'Não contemplado'} ${btn('award:'+t.id,'Alterar situação')}`:`${rateLabel(t)} · Principal amortizado ${money(sum(a,x=>Math.max(0,x.principal-x.base)))} de ${money(t.value)}`}</p></article>`
 }).join(''):'')+`<article><header>${page===7?'Entradas previstas':'Despesas'} ${money(sum(shown,total))} · ${page===7?'Recebido':'Pago'} ${money(sum(shown,'paid'))} · Pendente ${money(sum(shown,'left'))}</header>
 <section class="filters">${select('range','Período',['Mês','Tudo'],filter.range)}${select('status','Situação',[['','Todas'],'Aberta','Vencida','Parcial',page===7?'Recebida':'Paga'],filter.status)}
 ${select('category','Categoria',[['','Todas'],...options],filter.category)}${subs.length?select('sub','Tipo',[['','Todos'],...subs],filter.sub):''}${field('due','Vencimento',filter.due,'date')}</section>${list(shown)}</article>`
}
function cards(){
 const live=all.filter(x=>!x.deleted)
 const orphan=live.filter(x=>x.t.sub==='Cartão de crédito'&&!x.t.card&&!x.t.billCard&&!x.income)
 return btn('card','+ Cadastrar cartão')+(orphan.length?`<article class="note warn"><b>${orphan.length} fatura(s) sem cartão vinculado.</b> Toque para escolher o cartão de cada uma:${list(orphan)}</article>`:'')+(db.cards.length?db.cards.map(c=>{
 const buys=live.filter(x=>x.t.card===c.id)                       // compras feitas no cartão
 const bills=live.filter(x=>x.t.billCard===c.id&&!x.t.card)         // faturas lançadas deste cartão
 const parts=live.filter(x=>x.t.bill&&bills.some(b=>b.t.id===x.t.bill)) // compras detalhadas pelo OFX dentro da fatura
 const inMonth=x=>x.due.startsWith(month)
 const mb=[...bills,...parts,...buys].filter(inMonth).sort((a,b)=>a.due.localeCompare(b.due))
 const usedLimit=sum(buys,'base')+sum(bills,'left')+sum(parts,'left')
 const next=bills.filter(x=>x.left&&x.due>=today()).sort((a,b)=>a.due.localeCompare(b.due))[0]
 return `<article><header><h2>${icon(6)}${esc(c.name)} · ${esc(c.brand)}</h2>${btn('cardedit:'+c.id,icon(20)+'<span>Editar</span>','soft edit')}${btn('buy:'+c.id,'+ Compra','soft')}</header>
 ${c.bank?`<small>Banco emissor: ${esc((c.bankCode?c.bankCode+' · ':'')+c.bank)}</small><br>`:`<small class="red">Sem banco emissor · ${btn('cardedit:'+c.id,'informar agora','link')}</small><br>`}Fecha dia ${c.close} · Vence dia ${c.day}<p>Disponível <b>${money(c.limit-usedLimit)}</b> de ${money(c.limit)}</p>
 Fatura de ${fmt(month)}: ${money(sum(mb,total))} · A pagar ${money(sum(mb,'left'))}${next&&!inMonth(next)?` · próxima ${date(next.due)} ${money(next.left)}`:''}
 ${bills.length?`<small class="muted">${bills.length} fatura(s) lançada(s) neste cartão</small>`:''}${list(mb)}</article>`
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
 const colors={1:'red',7:'green',6:'',3:'gold',2:'',4:'green',5:'gold',8:'',10:'green',12:'gold'}
 return `<header class="top welcome"><h1>Início</h1>${btn('theme',icon(11)+'<span>Tema</span>')}</header>
 ${equilibriumBox()}
 <button type="button" class="overview" data-a="goto:0">
 <span class="overview-title">${icon(14)}${fmt(month)}<span>Resumo geral ${icon(17)}</span></span>
 <span class="balance">Saldo projetado<strong>${money(receive-pay)}</strong></span>
 <span class="totals"><span>Entradas<b>${money(receive)}</b></span><span>Despesas<b>${money(pay)}</b></span></span>
 </button>
 <div class="quick">${btn('register',icon(1)+'Registrar pagamento','primary')}${btn('scan',icon(0)+'Lançamento genérico · boleto ou Pix','primary')}${btn('new',icon(12)+'Nova despesa','soft')}${btn('income',icon(13)+'Nova entrada','soft')}</div>
 <h2 class="modules-title">Módulos</h2><section class="modules" aria-label="Módulos financeiros">
 ${moduleTree.filter(([m])=>m!==9).map(([m,subs])=>`<div class="module-group${subs?' with-subs':''}">${btn('goto:'+m,`<i class="${colors[m]||'red'}">${pageIcon(m)}</i><span>${titles[m]}</span>${icon(17)}`)}${subs?`<div class="submodules">${subs.map(i=>btn('goto:'+i,`${pageIcon(i)}<span>${titles[i]}</span>`,'chip-mod')).join('')}</div>`:''}</div>`).join('')}
 ${btn('goto:8',`<i>${icon(8)}</i><span>${titles[8]}</span>${icon(17)}`)}</section>`
}
function menu(open){
 const toggle=$('#menu-toggle')
 toggle.setAttribute('aria-expanded',String(open))
 toggle.innerHTML=icon(open?18:16)+(open?'Fechar':'Menu')
}
document.addEventListener('input',e=>{
 if(!e.target.matches?.('[data-lendq]'))return
 filter.lendq=e.target.value;const pos=e.target.selectionStart;render()
 const el=document.querySelector('[data-lendq]');if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch{}}
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('#menu-toggle')?.getAttribute('aria-expanded')==='true'){
   menu(false);$('#menu-toggle').focus()
 }
})
function render(){
 try{setTimeout(saveView,0)}catch{}
 everything=rows(db);all=everything.filter(x=>!x.deleted)
 const wasOpen=$('#menu-toggle')?.getAttribute('aria-expanded')==='true'
 $('aside').innerHTML=`<button type="button" class="brand" data-a="page:9" aria-label="Eu e Meu Financeiro · Início"><i>${icon(15)}</i>Eu e Meu<br>Financeiro</button>
 <button type="button" id="menu-toggle" aria-controls="sections" data-a="menu"></button>
 <nav id="sections" aria-label="Navegação principal">${moduleTree.map(([m,subs])=>btn('page:'+m,pageIcon(m)+titles[m],(page===m?'active ':'')+(subs?'has-subs':''))+(subs?`<div class="subnav ${moduleOf(page)===m?'open':''}">${subs.map(i=>btn('page:'+i,pageIcon(i)+titles[i],'sub'+(page===i?' active':''))).join('')}</div>`:'')).join('')}${btn('page:8',icon(8)+titles[8],page===8?'active':'')}</nav><small>● &nbsp; Base local · v${db.revision}</small>`
 menu(wasOpen)
 $('nav .active').setAttribute('aria-current','page')
 main.innerHTML=(trail.length?`<p class="backbar">${btn('back','← Voltar para '+esc(titles[trail.at(-1).page]),'soft')}</p>`:'')+(page===startPage?landing():`<header class="top"><h1>${titles[page]}</h1><section>${page!==8&&page!==12?`<div class="month">${btn('prev','‹')}${btn('today',icon(14)+fmt(month))}${btn('next','›')}</div>`:''}${btn('theme',icon(11)+'<span>Tema</span>')}${page===0?btn('report:0',icon(22)+'Relatório geral','primary'):page!==8&&reportMods[page]?btn('report',icon(22)+'<span>PDF</span>','soft'):''}${page===12?btn('lend',icon(9)+'Novo empréstimo','primary'):page===10?btn('ofx',icon(22)+'Importar extrato','primary'):page===1?btn('scan',icon(0)+'Boleto ou Pix','soft')+btn('new',icon(9)+'Novo lançamento','primary'):(page===7?btn('slip',icon(22)+'Importar holerite','soft'):'')+btn(page===7?'income':'new',icon(9)+(page===7?'Nova entrada':'Novo lançamento'),'primary')}</section></header>`+
 (page===0?dashboard():page===6?cards():page===8?dataPage():page===10?closingPage():page===11?feesPage():page===12?lendsPage():ledger()))
 const status=document.createElement('button')
 status.id='drive-state';status.dataset.a='page:8';status.textContent=syncLabel
 status.style.cssText='white-space:normal;overflow-wrap:anywhere;margin-bottom:12px;max-width:100%;font-size:12px'
 if(page===startPage)main.append(status)
 else if(page!==8)main.querySelector('.top').after(status)
}
const amount=(k,s,v='0')=>field(k,s,v,'text','required inputmode="decimal"')
const integer=(k,s,v,max)=>field(k,s,v,'number',`required min="1"${max?` max="${max}"`:''}`)
const required=(k,s)=>field(k,s,'','text','required')
const rateLabel=t=>t.mode===modes[4]?money(t.rate)+' fixos':t.mode===modes[0]?t.mode:t.mode+' · '+(t.rate/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'%'
// Todo texto digitado fica em maiúsculas, menos códigos (Pix/boleto) e identificadores técnicos.
const upperField=el=>(el.type==='text'||el.tagName==='TEXTAREA')&&!['code','client'].includes(el.name)
const UP=s=>typeof s==='string'?s.toLocaleUpperCase('pt-BR'):s
function upperAll(data){
 const at=new Date().toISOString();let n=0
 const fix=(o,keys)=>{let ch=false;for(const k of keys)if(typeof o[k]==='string'&&o[k]!==UP(o[k])){o[k]=UP(o[k]);ch=true}if(ch){o.updated=at;n++}}
 for(const e of data.entries)fix(e,['name','party','group','quota'])
 for(const c of data.cards)fix(c,['name','brand','bank'])
 for(const a of data.accounts||[])fix(a,['name','bank'])
 for(const l of data.lends||[])fix(l,['name','notes'])
 for(const p of data.people||[])fix(p,['name','notes'])
 n+=linkPeople(data,uid,at)
 return n
}
function modal(title,html,onSave,preview,submit='Salvar'){
 dlg.innerHTML=`<form><header><h2>${title}</h2>${btn('close','← Voltar')}</header>${html}<section id="preview"></section><output></output>${onSave?`<button class="primary">${submit}</button>`:''}</form>`
 let f=$('form')
 const read=()=>Object.fromEntries([...f.elements].filter(el=>el.name&&(el.type!=='checkbox'||el.checked)).map(el=>[el.name,upperField(el)?el.value.toLocaleUpperCase('pt-BR'):el.value]))
 moneyMask(f)
 wireCombos(f)
 draftStart(f)
 const folds=foldFields(f)
 f.oninput=()=>{try{$('output').textContent='';$('#preview').innerHTML=preview?.(read())||''}catch(e){$('#preview').innerHTML='';fail(e)}finally{folds()}}
 f.onsubmit=async e=>{
   e.preventDefault()
   const submit=f.querySelector('button.primary:not([type])')
   if(submit?.disabled)return
   try{if(submit)submit.disabled=true;await onSave?.(read())}catch(err){fail(err)}finally{if(submit)submit.disabled=false}
 }
 dlg.showModal()
 if(preview)f.oninput();else folds()
}
// Tela mais limpa: cada campo aparece só com o nome e o valor atual; o campo abre ao tocar.
function foldFields(f){
 const items=[]
 const shown=c=>{
   if(c.tagName==='SELECT')return c.selectedOptions[0]?.text||'—'
   if(!c.value)return ''
   if(c.type==='date')return date(c.value)
   return upperField(c)?c.value.toLocaleUpperCase('pt-BR'):c.value
 }
 for(const lb of f.querySelectorAll('section.grid > label')){
   const c=lb.querySelector('input,select,textarea')
   if(!c||['checkbox','hidden','file','radio'].includes(c.type))continue
   const out=document.createElement('span');out.className='fold-val';c.after(out)
   lb.classList.add('fold')
   const open=()=>{if(lb.classList.contains('open'))return;lb.classList.add('open');c.focus();try{if(c.tagName==='SELECT'||c.type==='date')c.showPicker?.()}catch{}}
   lb.addEventListener('click',e=>{if(!lb.classList.contains('open')){e.preventDefault();open()}})
   lb.addEventListener('keydown',e=>{if(!lb.classList.contains('open')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open()}})
   lb.tabIndex=0
   c.addEventListener('focusout',()=>setTimeout(()=>{if(!lb.contains(document.activeElement)){lb.classList.remove('open');refresh(lb,c,out)}},150))
   if(c.tagName==='SELECT')c.addEventListener('change',()=>setTimeout(()=>{lb.classList.remove('open');refresh(lb,c,out)},50))
   items.push([lb,c,out])
 }
 function refresh(lb,c,out){
   const v=shown(c);out.textContent=v||(c.required?'Toque para preencher':'—')
   lb.classList.toggle('need',!v&&c.required);lb.classList.toggle('empty-val',!v)
 }
 // Antes de salvar, abre o que estiver faltando para o aviso do navegador aparecer no campo.
 f.querySelector('button.primary:not([type])')?.addEventListener('click',()=>{for(const [lb,c] of items)if(!c.disabled&&!lb.hidden&&!c.checkValidity())lb.classList.add('open')},true)
 return ()=>{for(const [lb,c,out] of items)if(!lb.classList.contains('open'))refresh(lb,c,out)}
}
function add(collection,item,action){
 let data=structuredClone(db);data[collection].push(item);save(data,action,item.id)
}
function newCard(after,id){
 const c0=id?db.cards.find(c=>c.id===id):null,cents=x=>(x/100).toFixed(2).replace('.',',')
 modal(c0?'Editar cartão':'Novo cartão',`${after?'<p class="note">Depois de salvar, você volta para o lançamento da fatura.</p>':''}<section class="grid">${required('name','Nome do cartão (ex.: NUBANK, ITAÚ PERSONNALITÉ)').replace('value=""',`value="${esc(c0?.name||'')}"`)}
 ${bankPicker(c0?.bank)}
 ${select('brand','Bandeira',brands,c0?.brand?brands.find(b=>b.toUpperCase()===c0.brand.toUpperCase())||'Outra':'Mastercard')}${amount('limit','Limite R$',c0?cents(c0.limit):'')}${select("close","Dia do fechamento da fatura",monthDays,String(c0?.close||20))}${select("day","Dia do vencimento da fatura",monthDays,String(c0?.day||27))}</section>`,v=>{
   const bank=bankValue(v);check(bank,'Escolha o banco emissor do cartão.')
   const card={...(c0||{}),id:c0?.id||uid(),name:v.name.trim(),brand:v.brand,bank,limit:number(v.limit),day:+v.day,close:+v.close,updated:new Date().toISOString()}
   const code=bankCode(bank);if(code&&code!=='—')card.bankCode=code;else delete card.bankCode
   if(c0){const data=structuredClone(db);data.cards[data.cards.findIndex(x=>x.id===c0.id)]=card;save(data,'Cartão alterado',card.id)}
   else add('cards',card,'Cartão cadastrado')
   if(after)setTimeout(()=>after(card.id),50)
 })
}
// Listas usadas nos formulários
const brands=['Visa','Mastercard','Elo','American Express','Hipercard','Diners Club','Discover','JCB','Cabal','Banescard','Sorocred','Outra']
const banks=['Nubank','Itaú','Bradesco','Banco do Brasil','Caixa Econômica Federal','Santander','Inter','C6 Bank','BTG Pactual','XP','Sicoob','Sicredi','Banrisul','BRB','Banestes','Banco do Nordeste','Safra','Banco Pan','Original','Neon','Next','PagBank','Mercado Pago','PicPay','Will Bank','Agibank','Daycoval','Cora','Stone','InfinitePay','Outro']
// Bancos com o número (código COMPE). Os emissores sem código ficam com '—'.
const bankList=[['001','Banco do Brasil'],['003','Banco da Amazônia'],['004','Banco do Nordeste'],['021','Banestes'],['025','Banco Alfa'],['033','Santander'],['037','Banpará'],['041','Banrisul'],['047','Banese'],['069','Crefisa'],['070','BRB (Banco de Brasília)'],['077','Inter'],['085','Ailos'],['104','Caixa Econômica Federal'],['121','Agibank'],['136','Unicred'],['197','Stone'],['208','BTG Pactual'],['212','Banco Original'],['218','BS2'],['237','Bradesco'],['237','Next (Bradesco)'],['254','Paraná Banco'],['260','Nubank (Nu Pagamentos)'],['280','Willbank'],['290','PagBank (PagSeguro)'],['318','BMG'],['323','Mercado Pago'],['335','Digio'],['336','C6 Bank'],['340','Superdigital'],['341','Itaú Unibanco'],['348','XP'],['368','Banco Carrefour (CSF)'],['380','PicPay'],['381','Banco Mercedes-Benz'],['393','Banco Volkswagen'],['394','Bradesco Financiamentos'],['389','Mercantil do Brasil'],['403','Cora'],['422','Safra'],['536','Neon Pagamentos'],['623','Banco Pan'],['633','Rendimento'],['654','Digimais'],['655','Banco BV (Votorantim)'],['707','Daycoval'],['735','Banco Neon'],['739','Cetelem'],['745','Citibank'],['746','Modal'],['748','Sicredi'],['756','Sicoob'],['—','Porto Bank (Porto Seguro)'],['—','Realize (Renner)'],['—','Midway (Riachuelo)']]
const bankLabel=([c,n])=>c==='—'?n:`${c} · ${n}`
// Campo único com lista suspensa: digita, a lista aparece embaixo, escolhe e o nome fica no campo.
function bankPicker(current,label='Banco emissor',req=true){
 return field('bank',label,current||'','text',`autocomplete="off" data-combo="banks" ${req?'required':''} placeholder="Digite o nome ou o número do banco"`)
}
const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function comboItems(kind){
 const bankItems=bankList.map(b=>({value:b[1],label:bankLabel(b)}))
 const usedItems=k=>used(k).map(x=>({value:x,label:x}))
 if(kind==='banks')return bankItems
 if(kind==='names')return usedItems('name')
 if(kind==='party'){
   const prof=dlg.dataset.profile
   const banky=['fin','consorcio','fatura'].includes(prof)
   const seen=new Set(),out=[]
   for(const it of [...usedItems('party'),...(banky?bankItems:[])]){const k=norm(it.value);if(!seen.has(k)){seen.add(k);out.push(it)}}
   return out
 }
 return []
}
function wireCombos(f){
 for(const el of f.querySelectorAll('[data-combo]')){
   if(el.dataset.comboOn)continue
   el.dataset.comboOn=1;el.removeAttribute('list');el.setAttribute('autocomplete','off')
   const lb=el.closest('label');lb.classList.add('combo')
   const box=document.createElement('div');box.className='combo-list';box.hidden=true;box.setAttribute('role','listbox');el.after(box)
   let items=[],idx=-1
   const close=()=>{box.hidden=true;idx=-1}
   const pick=it=>{el.value=it.value.toLocaleUpperCase('pt-BR');close();el.dispatchEvent(new Event('input',{bubbles:true}));el.dataset.picked=1;f.dispatchEvent(new Event('input'))}
   const render=()=>{
     const t=norm(el.value.trim()),all=comboItems(el.dataset.combo)
     items=all.filter(it=>!t||norm(it.label).includes(t)).slice(0,30)
     if(!items.length||(items.length===1&&norm(items[0].value)===t)){close();return}
     box.innerHTML=items.map((it,i)=>`<button type="button" tabindex="-1" class="combo-opt${i===idx?' on':''}" data-i="${i}">${esc(it.label)}</button>`).join('')
     box.hidden=false
   }
   el.addEventListener('input',e=>{if(e.isTrusted!==false&&!el.dataset.picking){delete el.dataset.picked;idx=-1;render()}})
   el.addEventListener('focus',()=>setTimeout(render,0))
   el.addEventListener('blur',()=>setTimeout(close,120))
   el.addEventListener('keydown',e=>{
     if(box.hidden)return
     if(e.key==='ArrowDown'){idx=Math.min(items.length-1,idx+1);render();e.preventDefault()}
     else if(e.key==='ArrowUp'){idx=Math.max(0,idx-1);render();e.preventDefault()}
     else if(e.key==='Enter'&&idx>=0){pick(items[idx]);e.preventDefault()}
     else if(e.key==='Escape'){close();e.preventDefault()}
   })
   box.addEventListener('pointerdown',e=>{const b=e.target.closest('.combo-opt');if(!b)return;e.preventDefault();el.dataset.picking=1;pick(items[+b.dataset.i]);delete el.dataset.picking})
 }
}
const bankValue=v=>(v.bank||'').trim()
const bankCode=name=>bankList.find(b=>norm(b[1])===norm(name))?.[0]
const monthDays=Array.from({length:31},(_,i)=>[String(i+1),'Dia '+(i+1)])
const listOf=(id,items)=>`<datalist id="${id}">${[...new Set(items.filter(Boolean))].slice(0,300).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`
const used=k=>[...new Set(db.entries.filter(e=>!e.deleted&&e[k]).sort((a,b)=>(b.updated||'').localeCompare(a.updated||'')).map(e=>e[k]))]
// Módulos e submódulos do menu
const moduleTree=[[9],[0],[1,[11]],[2,[4,5,13,6,7,12]],[3],[10]]
const pageIcon=i=>icon(i===9?3:i===10?19:i===11?5:i===12?13:i===13?5:i)
const moduleOf=pg=>moduleTree.find(([m,subs])=>m===pg||subs?.includes(pg))?.[0]
const perOptions=[['parcela','Valor de cada parcela / mês'],['total','Valor total (dividido nas parcelas)']]
const generalCats=[cats[0],cats[1],cats[2]]
const variableSubs=['Energia elétrica','Água e esgoto','Gás']
const fixedSubs=['Aluguel','Condomínio','Internet, TV e telefone fixo','Plano de saúde','Academia e esportes','Assinaturas e streaming','Seguro residencial','Seguros (vida e outros)','Filhos (escola, mesada, atividades)','Celular','Serviços domésticos (diarista)']
// Lista de tipos com grupos; em despesas gerais, casa e pessoais mostra todos e a categoria segue o tipo.
function subHtml(area,value){
 const opt=x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x==='Cartão de crédito'?'Cartão de crédito (fatura)':x)}</option>`
 if(areas[area])return `<option value="">Escolha o tipo</option>`+areas[area].filter(x=>!hidden.includes(x)||x===value).map(opt).join('')
 const list=subsFor(area)
 return list.length?`<option value="">Escolha o tipo</option>`+list.map(opt).join(''):`<option value="">Sem subdivisão</option>`
}
const areaLabels=[['Despesas de Casa','Despesas da casa'],['Despesas Pessoais','Despesas pessoais']]
// Grupo e tipo iniciais a partir da categoria interna (para lançamentos antigos e atalhos).
function startFor(c,t,sub){
 const s0=t?.sub||sub||''
 if(t?.card||c===cats[8])return [areaOf(s0)||cats[1],s0&&areaOf(s0)?s0:'Compras avulsas']
 if(c===cats[2]||c in legacy)return [cats[2],s0||legacy[c]||'']
 if(c==='Financiamentos')return [cats[1],s0||'Financiamentos']
 if(c==='Consórcios')return [cats[1],s0||'Consórcios']
 return [areaOf(s0)||(c===cats[2]?cats[2]:cats[1]),s0]
}
const repeatDefault=sub=>variableSubs.includes(sub)?'variavel':fixedSubs.includes(sub)?'fixa':''
// Juros ao mês implícitos numa parcela fixa (tabela Price), por bisseção. Resultado em % × 10000.
function impliedRate(P,n,pmt){
 if(pmt*n<=P)return 0
 let lo=0,hi=1
 for(let k=0;k<80;k++){const m=(lo+hi)/2,v=m?P*m/(1-Math.pow(1+m,-n)):P/n;if(v>pmt)hi=m;else lo=m}
 return Math.round((lo+hi)/2*1e6)
}
// Parcela do contrato: Price com a taxa implícita quando bate no centavo; senão, juros totais fixos (parcelas iguais).
function fitParcel(P,n,pmt){
 if(pmt*n===P)return {mode:modes[0],rate:0}
 const r0=impliedRate(P,n,pmt)
 for(const r of [r0,r0-1,r0+1,r0-2,r0+2]){
   if(r<=0)continue
   try{const a=schedule({id:'00000000-0000-0000-0000-000000000000',category:'Financiamentos',name:'x',party:'',issued:'2026-01-01',due:'2026-01-01',card:'',value:P,count:n,mode:modes[3],rate:r,fine:0,daily:0});if(a.slice(0,-1).every(x=>Math.abs(x.amount-pmt)<=1)&&Math.abs(a.at(-1).amount-pmt)<=n)return {mode:modes[3],rate:r}}catch{}
 }
 return {mode:modes[4],rate:pmt*n-P}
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
 const start0=startFor(initialCat,d,sub)
 function build(v){
   const card=db.cards.find(c=>c.id===v.card),cc=v.category===cats[8]
   check(!cc||card,'Cadastre e selecione um cartão primeiro.')
   const count=incoming?1:+v.count
   const typed=number(v.value)
   const value=v.per==='parcela'&&special[v.sub]!=='Financiamentos'?typed*count:typed
   let t={id,category:v.category,name:v.name.trim(),party:v.party.trim(),issued:v.issued,due:cc?invoice(v.issued,card):v.due,card:cc?v.card:'',value,count,mode:v.mode||modes[0],rate:incoming||v.mode===modes[0]?0:number(v.rate,v.mode===modes[4]?2:4),fine:incoming?0:number(v.fine||'0',4),daily:incoming?0:Math.round(number(v.daily||'0',4)/30)}
   if(!incoming&&special[v.sub]==='Financiamentos'){
     const opt=x=>x&&String(x).trim()?number(x,4):0
     const informed=t.mode===modes[0]||t.mode===modes[4]?0:t.rate,pmt=v.pmt&&v.pmt.trim()?number(v.pmt):0
     if(pmt){check(pmt*count>=value,'A soma das parcelas não pode ser menor que o valor financiado.');Object.assign(t,fitParcel(value,count,pmt))}
     check(pmt||t.mode===modes[0]||t.rate,'Informe a taxa de juros ao mês ou o valor da parcela do contrato.')
     t.contract={rate:informed,pmt,cetm:opt(v.cetm),ceta:opt(v.ceta),implied:pmt?impliedRate(value,count,pmt):informed}
   }
   const s2=v.sub||legacy[v.category]||''
   if(s2)t.sub=s2
   if(t.sub==='Cartão de crédito'&&!t.card){
     check(db.cards.length,'Para lançar a fatura, cadastre antes o cartão em Cartões de crédito.')
     check(v.billCard&&db.cards.some(c=>c.id===v.billCard),'Escolha a qual cartão cadastrado pertence esta fatura.')
     t.billCard=v.billCard
     if(!v.name||v.name===t.sub)t.name='FATURA '+db.cards.find(c=>c.id===v.billCard).name
   }
   if(t0?.original)t.original=t0.original
   check(incoming||t.sub,'Escolha o tipo dentro do grupo (casa ou pessoais).')
   if(t.category===cats[3])Object.assign(t,{group:v.group,quota:v.quota,bid:number(v.bid),awarded:!!v.awarded})
   if(t0){for(const k of ['source','code'])if(t0[k])t[k]=t0[k];t.updated=new Date().toISOString()}
   if(prefill?.code)t.code=prefill.code
   return t
 }
 const cents=x=>(x/100).toFixed(2).replace('.',',')
 const rateValue=t0?(t0.mode===modes[4]?cents(t0.rate):(t0.rate/10000).toString().replace('.',',')):'0'
 const pct=x=>(x/10000).toString().replace('.',',')
 modal(t0?'Editar lançamento':prefill?.title||(prefill?'Conferir lançamento lido':incoming?'Nova entrada':'Novo lançamento'),`${prefill?.note?`<p class="note">${prefill.note}</p>`:''}<section class="grid">
 ${incoming?select('category','Categoria',incomes,initialCat):`<input type="hidden" name="category" value="${esc(initialCat)}">${select('area','Grupo',areaLabels,start0[0])}`}
 <label>${incoming?'Tipo de entrada':'Tipo'}<select name="sub" data-area="${esc(incoming?initialCat:start0[0])}">${subHtml(incoming?initialCat:start0[0],incoming?(d?.sub||sub):start0[1])}</select></label>
 ${required('name','Descrição').replace('value=""',`value="${esc(d?.name||sub||'')}" data-combo="names" autocomplete="off"`)}${field('party',incoming?'Pagador':'Credor / estabelecimento',d?.party||'','text','data-combo="party" autocomplete="off"')}
 ${incoming?'':select('per','O valor informado é',perOptions,d?.per||(t0?'total':defaultPer(initialCat)))}
 ${amount('value',incoming?'Valor R$':'Valor R$',d?cents(d.value):'')}
 ${t0?'':select('repeat','Repetir todo mês?',[['','Não, só este lançamento'],['fixa','Sim, conta fixa (mesmo valor todo mês)'],['variavel','Sim, conta variável (valor muda todo mês)']],repeatDefault(d?.sub||sub))}
 ${t0?'':integer('months','Lançar quantos meses',12)}
 ${field('issued','Emissão / compra',d?.issued||start,'date','required')}${field('due','Primeiro vencimento',d?.due||start,'date','required')}
 ${incoming?'':`${select('card','Pagar no cartão de crédito? (entra na fatura)',[['','Não'],...db.cards.map(c=>[c.id,c.name])],t0?.card||cardId||'')}
 ${select('billCard','Fatura de qual cartão cadastrado?',[['','Escolha o cartão'],...db.cards.map(c=>[c.id,c.name])],t0?.billCard||d?.billCard||'')}
 <h3 class="wide-field fin-only part">1. Contrato do financiamento</h3>
 ${integer('count','Parcelas / meses',d?.count||1)}${select('mode','Juros',modes,t0?.mode||(page===5||page===13?modes[3]:modes[0]))}${amount('rate','Taxa mensal % ou total R$',t0?.contract?pct(t0.contract.rate||0):rateValue)}
 ${field('pmt','Valor da parcela no contrato R$ (opcional)',t0?.contract?.pmt?cents(t0.contract.pmt):'','text','inputmode="decimal"')}${field('cetm','CET % ao mês (opcional)',t0?.contract?.cetm?pct(t0.contract.cetm):'','text','inputmode="decimal"')}${field('ceta','CET % ao ano (opcional)',t0?.contract?.ceta?pct(t0.contract.ceta):'','text','inputmode="decimal"')}
 <p class="wide-field fin-only note">Preencha a taxa de juros ao mês <b>ou</b> o valor da parcela do contrato. Com a taxa, o sistema calcula a parcela; com a parcela, ele descobre os juros ao mês. O CET fica guardado para consulta.</p>
 <h3 class="wide-field fin-only part">2. Condições do boleto em atraso <small>(só se o boleto ou o contrato informar)</small></h3>
 ${amount('fine','Multa por atraso %',t0?pct(t0.fine):'0')}${amount('daily','Juros de atraso (mora) % ao mês',t0?(Math.round(t0.daily*30/100)/100).toString().replace('.',','):'0')}
 <p class="wide-field fin-only note">Não sabe? Deixe 0. Em contratos de consumo a multa costuma ser de até 2% e a mora de 1% ao mês (cerca de 0,033% ao dia).</p>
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
 if(!t0&&v.repeat){
   check(t.count===1,'Para repetir todo mês, deixe Parcelas / meses = 1 e escolha quantos meses lançar.')
   const n=+v.months;check(Number.isInteger(n)&&n>=1,'Informe quantos meses lançar.');check(n<=1200,'Quantidade de meses muito alta. Confira o número digitado.')
   const data=structuredClone(db),group=uid(),card=db.cards.find(c=>c.id===t.card)
   for(let i=0;i<n;i++){
     const issued=shift(t.issued,i),due=card?invoice(issued,card):shift(t.due,i)
     const e={...t,id:i?uid():t.id,issued,due,recurrence:group,estimate:v.repeat==='variavel'&&i>0}
     if(i&&e.code)delete e.code
     assertOpen(db,e.due,'O vencimento');data.entries.push(e)
   }
   return save(data,`Conta ${v.repeat==='fixa'?'fixa':'variável'} lançada por ${n} meses`,t.id)
 }
 if(!t0)return add('entries',t,'Lançamento criado')
 if(scheduleKeys.some(k=>t[k]!==t0[k]))check(!lockedPayments(t0).length,'Este lançamento tem baixas em mês fechado. Só a descrição e o tipo podem mudar; para alterar valores, reabra o mês.')
 const data=structuredClone(db),i=data.entries.findIndex(x=>x.id===t.id)
 data.entries[i]=t
 try{rows(data)}catch(e){throw Error('Não foi possível aplicar a edição: '+e.message+' Estorne as baixas afetadas antes de mudar valores ou parcelas.')}
 save(data,'Lançamento editado',t.id)
 },v=>{
 const subEl=$('[name=sub]'),areaEl=$('[name=area]')
 if(areaEl&&subEl&&subEl.dataset.area!==areaEl.value){
   subEl.innerHTML=subHtml(areaEl.value,'');subEl.dataset.area=areaEl.value;v.sub=''
   const per=$('[name=per]');if(per&&!t0)per.value=defaultPer(areaEl.value)
 }else if(!areaEl&&subEl&&subEl.dataset.area!==v.category){subEl.innerHTML=subHtml(v.category,'');subEl.dataset.area=v.category}
 if(areaEl){
   const cat=categoryFor(areaEl.value,subEl.value,$('[name=card]')?.value)
   $('[name=category]').value=cat;v.category=cat
   if(special[subEl.value]==='Financiamentos'&&$('[name=mode]')&&!t0&&subEl.dataset.mode!==subEl.value){subEl.dataset.mode=subEl.value;$('[name=mode]').value=modes[3];$('[name=per]').value='total'}
 }
 // Financiamentos: duas partes (contrato e boleto em atraso).
 {
   const fin=!incoming&&special[$('[name=sub]')?.value]==='Financiamentos'
   for(const el of dlg.querySelectorAll('.fin-only'))el.hidden=!fin
   for(const k of ['pmt','cetm','ceta']){const el=$('[name='+k+']');if(el){el.parentElement.hidden=!fin;el.disabled=!fin}}
   const per=$('[name=per]');if(per){per.parentElement.hidden=fin;if(fin)per.value='total'}
   const val=$('[name=value]'),head=dlg.querySelector('h3.part')
   if(val){val.previousSibling.textContent=fin?'Valor financiado (contratado) R$':'Valor R$';if(fin&&head&&head.nextElementSibling!==val.parentElement)head.after(val.parentElement)}
   const rl=$('[name=rate]');if(rl)rl.previousSibling.textContent=fin?'Taxa de juros do contrato % ao mês':'Taxa mensal % ou total R$'
   const cl=$('[name=count]');if(cl)cl.previousSibling.textContent=fin?'Prazo (quantidade de parcelas)':'Parcelas / meses'
   const rp=$('[name=repeat]');if(rp&&fin){rp.value='';rp.parentElement.hidden=true;const mo=$('[name=months]');if(mo)mo.parentElement.hidden=true}else if(rp)rp.parentElement.hidden=false
 }
 let cc=v.category===cats[8]
 const rep=$('[name=repeat]')
 if(rep){
   if(subEl&&subEl.dataset.sub!==subEl.value){subEl.dataset.sub=subEl.value;if(!rep.dataset.touched)rep.value=repeatDefault(subEl.value)}
   rep.onchange=()=>rep.dataset.touched='1'
   const m=$('[name=months]');if(m)m.parentElement.hidden=!rep.value
   const c=$('[name=count]');if(c&&rep.value){c.value='1';c.parentElement.hidden=true}else if(c)c.parentElement.hidden=false
 }
 const bc=$('[name=billCard]');if(bc){const show=$('[name=sub]')?.value==='Cartão de crédito'&&!$('[name=card]')?.value&&db.cards.length>0;bc.parentElement.hidden=!show;bc.disabled=!show;bc.required=show;const cd=$('[name=card]');if(cd&&$('[name=sub]')?.value==='Cartão de crédito'){cd.value='';cd.parentElement.hidden=true;cd.disabled=true}}
 for(let k of ['group','quota','bid','awarded','card','due','rate']){
 let el=$('[name='+k+']')
 if(el)el.disabled=el.parentElement.hidden=k==='card'?(!db.cards.length||$('[name=sub]')?.value==='Cartão de crédito'):k==='due'?cc:k==='rate'?($('[name=mode]')?.value||v.mode)===modes[0]:v.category!==cats[3]
 }

 applyProfile(v)
 for(const el of dlg.querySelectorAll('form [name]'))if(!el.disabled&&el.type!=='checkbox'&&el.name in v)v[el.name]=el.value
 {const bcs=$('[name=billCard]'),nm=$('[name=name]'),isBill=$('[name=sub]')?.value==='Cartão de crédito'&&!$('[name=card]')?.value
  if(isBill&&!db.cards.length)return `<p class="note warn">Para lançar a fatura, ela precisa estar vinculada a um cartão cadastrado. ${btn('card','Cadastrar cartão agora','soft')}</p>`
  if(isBill&&bcs?.value&&nm){const c=db.cards.find(x=>x.id===bcs.value);if(c){nm.value='FATURA '+c.name.toLocaleUpperCase('pt-BR');v.name=nm.value}}
  if(isBill&&!bcs?.value)return 'Escolha de qual cartão cadastrado é esta fatura.'}
 if(!v.value||!v.name)return 'Informe a descrição e o valor para ver a prévia.'
 const b=build({...v,per:$('[name=per]')?.value||v.per,sub:$('[name=sub]')?.value||'Compras avulsas',card:$('[name=card]')?.value||''})
 let a=schedule(b,db.cards).map(x=>settle(x,[]))
 const cardNote=b.card?`<p class="note">Compra no cartão ${esc(db.cards.find(c=>c.id===b.card)?.name||'')}: o vencimento segue a fatura, <b>${date(b.due)}</b>. Para lançar a conta da fatura com o vencimento que você escolher, deixe "Pagar no cartão de crédito?" em Não e use o tipo Cartão de crédito (fatura).</p>`:''
 if(rep?.value){const n=+($('[name=months]')?.value||0);return cardNote+`<p>${rep.value==='fixa'?'Conta fixa':'Conta variável'}: ${n} contas mensais de ${money(b.value)} a partir de ${date(b.due)}${rep.value==='variavel'?'. Os próximos meses entram como estimativa; quando chegar a conta (QR Code, boleto ou extrato), o valor real substitui a estimativa.':''}</p>`}
 const pctTxt=x=>(x/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'%'
 const finNote=b.contract?`<p class="note">Contrato: ${b.contract.pmt?`parcela informada ${money(b.contract.pmt)} → juros de <b>${pctTxt(b.contract.implied)} ao mês</b>${b.contract.rate?` (taxa do contrato ${pctTxt(b.contract.rate)}; a diferença costuma ser seguro, tarifas e IOF embutidos)`:''}`:`juros de ${pctTxt(b.contract.rate)} ao mês → parcela de <b>${money(a[0].amount)}</b>`}${b.contract.cetm||b.contract.ceta?` · CET ${[b.contract.cetm&&pctTxt(b.contract.cetm)+' a.m.',b.contract.ceta&&pctTxt(b.contract.ceta)+' a.a.'].filter(Boolean).join(' / ')}`:''} · total a prazo ${money(sum(a,'amount'))}.${b.fine||b.daily?` Boleto em atraso: multa ${pctTxt(b.fine)} + mora ${(b.daily*30/10000).toLocaleString('pt-BR',{maximumFractionDigits:2})}% ao mês.`:''}</p>`:''
 const bcard=b.sub==='Cartão de crédito'&&!b.card&&db.cards.find(c=>c.id===b.billCard)
 const dayWarn=bcard&&+b.due.slice(8)!==bcard.day?`<p class="note warn">O cartão ${esc(bcard.name)} vence todo dia ${bcard.day}, e esta fatura está com vencimento ${date(b.due)}. Confira se é isso mesmo (ex.: vencimento adiado por feriado).</p>`:bcard?`<p class="note">Fatura de ${fmt(b.due.slice(0,7))} do cartão ${esc(bcard.name)}.</p>`:''
 return dayWarn+finNote+cardNote+`<p>Total ${money(b.value)} em ${b.count} ${b.count>1?'parcelas':'parcela'} · Parcelas a partir de ${money(Math.min(...a.map(x=>x.amount)))} · Atraso ${money(sum(a,x=>x.fine+x.mora))} · Total hoje <b>${money(sum(a,'left'))}</b></p><details ${b.count<=12?'open':''}><summary>Prévia das parcelas</summary>${a.map(x=>`<p>${x.i} · ${date(x.due)} · ${money(x.left)}<small>Amortização ${money(x.principal)} · Juros ${money(x.interest)} · Saldo principal ${money(x.balance)}</small></p>`).join('')}</details>`
 },t0?'Salvar alterações':'Salvar')
 // Troca de grupo atualiza a lista de tipos na hora (independe do evento de digitação do navegador).
 const areaSel=$('[name=area]'),subSel=$('[name=sub]')
 if(areaSel&&subSel){
   const sync=()=>{if(subSel.dataset.area!==areaSel.value){subSel.innerHTML=subHtml(areaSel.value,'');subSel.dataset.area=areaSel.value}
     try{dlg.querySelector('form').oninput?.()}catch{}}
   areaSel.addEventListener('change',sync);areaSel.addEventListener('input',sync)
   subSel.addEventListener('focus',()=>{if(subSel.dataset.area!==areaSel.value)sync()})
   subSel.addEventListener('mousedown',()=>{if(subSel.dataset.area!==areaSel.value)sync()})
 }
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
function resetTx(x,at){for(const k of ['entry','row','payment','sub','card','target','pair','covered'])delete x[k];x.kind='pendente';x.updated=at}
function unlink(data,p,at){
 Object.assign(p,{voided:true,updated:at})
 const x=p.tx&&data.transactions.find(y=>y.id===p.tx)
 if(!x||x.kind==='pendente')return
 if(x.kind==='vinculado'){resetTx(x,at);return}
 for(const t of data.transactions)if(t.covered===x.id){delete t.covered;t.updated=at}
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
 ${p.map(y=>`<p class="paid-line">Baixa ${date(y.date)} · ${money(y.value)}${y.extra?` <small class="red">(juros/multa ${money(y.extra)})</small>`:''}${y.account?' · '+esc(db.accounts.find(a=>a.id===y.account)?.name||''):''}${y.tx?' · <small>conciliada com extrato</small>':''} ${y.receipt?btn('receipt:'+y.receipt.id,icon(1)+'Ver comprovante','soft'):'<small>sem comprovante</small>'} ${btn('void:'+y.id,'Estornar','soft')}</p>`).join('')}
 ${x.left?`<section class="grid">${field('date','Data da baixa',today(),'date',`min="${p.at(-1)?.date||x.t.issued}" max="${today()}" required`)}${x.t.estimate&&!p.length?'<p class="note gold wide-field">Esta conta está com valor estimado. Digite o valor real da conta: ele substitui a estimativa.</p>':''}${amount('value',x.t.estimate&&!p.length?'Valor real da conta R$':'Valor R$',(x.left/100).toFixed(2).replace('.',','))}
 ${x.income?'':amount('extra','Juros e multa pagos R$ (já incluídos no valor)','0')}
 ${own.length?select('account',x.income?'Recebido em':'Pago com',[['','Não informar'],...own.map(a=>[a.id,a.name])],''):''}
 <label class="file">Comprovante (opcional) · foto ou PDF<input name="receipt" type="file" accept="image/*,application/pdf"></label></section>`:''}`,
 x.left?async v=>{
   assertOpen(db,v.date,'A baixa')
   const payment={id:uid(),row:id,date:v.date,value:number(v.value)}
   if(v.account)payment.account=v.account
   const real=x.t.estimate&&!p.length&&x.t.count===1
   let extra=v.extra?number(v.extra):0
   if(real){
     // Conta variável: o valor pago (sem juros informados) é o valor real; corrige a estimativa antes da baixa.
     const data=structuredClone(db),e=data.entries.find(t=>t.id===x.t.id)
     Object.assign(e,{value:payment.value-extra,estimate:false,updated:new Date().toISOString()})
     const file0=dlg.querySelector('[name=receipt]')?.files?.[0]
     if(file0)check(file0.size<=receipts.maxSize,'O comprovante deve ter até 10 MB.')
     let rec=null
     if(file0){const type=file0.type||(/\.pdf$/i.test(file0.name)?'application/pdf':'');check(receipts.types.includes(type)||type.startsWith('image/'),'Use uma foto ou um PDF como comprovante.');payment.receipt={id:uid(),name:file0.name.slice(-120)||'comprovante',type,size:file0.size};rec={id:payment.receipt.id,blob:file0,type,name:payment.receipt.name,uploaded:false}}
     if(extra)payment.extra=extra
     data.payments.push(payment);rows(data)
     if(rec)await receipts.put(rec)
     return save(data,'Conta variável paga com valor real',x.t.id)
   }
   const dueAt=settle(x,p,v.date).left
   if(!extra&&payment.value>dueAt)extra=payment.value-dueAt
   check(extra<payment.value,'Os juros e a multa devem ser menores que o valor pago.')
   if(extra)payment.extra=extra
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
 x.left?v=>{
   const due=settle(x,p,v.date).left
   let msg='Saldo na data · '+money(due)+(x.fine||x.mora?` (inclui multa ${money(x.fine)} e mora ${money(x.mora)})`:'')
   try{const val=number(v.value),ex=v.extra?number(v.extra):0
     if(x.t.estimate&&!p.length)msg=`Valor estimado ${money(x.left)} · o valor real de ${money(val-ex)} passa a ser o valor desta conta${ex?` e ${money(ex)} ficam como juros/multa`:''}.`
     else if(!ex&&val>due)msg+=` · A diferença de ${money(val-due)} será registrada como juros/multa.`
     else if(ex)msg+=` · ${money(ex)} registrados como juros/multa.`}catch{}
   return msg
 }:null,'Confirmar baixa')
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
 // Contas previstas (recorrentes) do mesmo período que esta leitura pode ser.
 const near=r.due||today(),who=normalize(r.name||'')
 const planned=all.filter(x=>!x.income&&x.t.recurrence&&!x.paid&&x.t.count===1&&!x.t.code&&Math.abs(Date.parse(x.due)-Date.parse(near))<=40*86400000)
  .map(x=>({x,score:(r.sub&&x.t.sub===r.sub?2:0)+(who&&(normalize(x.t.name).includes(who)||normalize(x.t.party).includes(who))?2:0)+(r.value&&Math.abs(x.left-r.value)<=x.left*.4?1:0)}))
  .filter(o=>o.score>0||!r.sub&&!who).sort((a,b)=>b.score-a.score).map(o=>o.x)
 const strong=planned.length&&(r.sub&&planned[0].t.sub===r.sub||who&&normalize(planned[0].t.name+' '+planned[0].t.party).includes(who))
 modal(r.type==='pix'?'Pix lido':r.type==='boleto'?'Boleto lido':'Conta de consumo lida',`
 ${dup?`<p class="note red">Atenção: este código já está lançado em "${esc(dup.name)}". Para não duplicar, feche e abra o lançamento existente.</p>`:''}
 <dl class="facts">${facts.filter(f=>f[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
 ${r.type==='boleto'?'<p><small>O código do boleto não traz o nome de quem cobra. Informe o credor na próxima tela.</small></p>':''}
 ${planned.length?`<p class="note">Há conta prevista parecida para este período. Para não duplicar, escolha "Atualizar conta prevista".</p>`:''}
 <section class="grid">${select('how','Este pagamento é',[...planned.map(x=>['upd:'+x.t.id,`Atualizar conta prevista: ${x.t.sub||x.t.name} · vence ${date(x.due)} · ${x.t.estimate?'estimada':'prevista'} ${money(x.left)}`]),['vista','À vista (pagamento único)'],['parcela','Parcela de um parcelamento ou carnê']],planned.length&&strong?'upd:'+planned[0].t.id:'vista')}
 ${integer('n','Quantas parcelas faltam, contando esta',2,360)}
 ${amount('value','Valor desta parcela R$',r.value?(r.value/100).toFixed(2).replace('.',','):'')}
 ${field('due','Vencimento',r.due||today(),'date','required')}</section>`,v=>{
   check(!dup,'Este código já foi lançado.')
   if(v.how.startsWith('upd:')){
     const id=v.how.slice(4),data=structuredClone(db),e=data.entries.find(x=>x.id===id)
     check(e&&!data.payments.some(p=>!p.voided&&p.row===id+'/1'),'Essa conta prevista já foi paga.')
     assertOpen(db,v.due,'O vencimento')
     Object.assign(e,{value:number(v.value),due:v.due,issued:e.issued>v.due?v.due:e.issued,code,estimate:false,updated:new Date().toISOString()})
     if(r.type==='pix'&&r.name&&!e.party)e.party=[r.name,r.city].filter(Boolean).join(' · ').slice(0,120)
     return save(data,'Conta prevista atualizada com a conta real',id)
   }
   const n=v.how==='parcela'?+v.n:1
   check(n>=1&&n<=360,'Informe de 1 a 360 parcelas.')
   const value=number(v.value)
   const sub=r.sub||''
   const category=areaOf(sub)||cats[1]
   const name=r.type==='pix'?(r.name?'Pix · '+r.name:'Pix'):r.type==='boleto'?'Boleto · '+r.bankName:r.segment
   entry(category,null,false,sub,null,{category,sub,name:name.slice(0,120),party:r.type==='pix'?[r.name,r.city].filter(Boolean).join(' · ').slice(0,120):'',value,per:'parcela',count:n,due:v.due,issued:today(),code,
     note:r.type==='boleto'?'Preencha o credor e o tipo de gasto. O código fica guardado para você copiar na hora de pagar.':'Confira o tipo de gasto antes de salvar.'})
 },v=>{const el=$('[name=n]');if(el)el.parentElement.hidden=v.how!=='parcela';return v.how.startsWith('upd:')?'<p>O valor e o vencimento desta leitura substituem a estimativa. Nenhuma conta nova é criada.</p>':''},'Continuar')
}
// ---------- Salário e holerites ----------
const refLabel=r=>r.slice(5)+'/'+r.slice(0,4)
const cents2=x=>(x/100).toFixed(2).replace('.',',')
function salaryBox(){
 const list=(db.payrolls||[]).filter(p=>!p.deleted).sort((a,b)=>b.ref.localeCompare(a.ref))
 const year=month.slice(0,4),inYear=list.filter(p=>p.pay.startsWith(year))
 const plan=all.filter(x=>x.income&&x.t.recurrence&&x.t.estimate&&x.left)
 return `<article><header><h2>${icon(13)}Salário e holerites</h2><span>${btn('salary',icon(14)+'Simular e prever salário','soft')}${btn('slip',icon(22)+'Importar holerite (PDF)','primary')}</span></header>
 ${list.length?`<p class="hint">${year}: líquido recebido ${money(sum(inYear,'net'))} · FGTS depositado pela empresa ${money(sum(inYear,'fgts'))} (informativo, não sai do salário)${plan.length?` · ${plan.length} meses de salário previsto`:''}</p>
 <div class="list">${list.slice(0,12).map(p=>`<div class="row" data-a="slipview:${p.id}" role="button" tabindex="0"><i class="green">${icon(13)}</i><div><b>Holerite ${refLabel(p.ref)}</b><small>${esc(p.employer||'')} · pago em ${date(p.pay)}</small></div><div><small>Vencimentos / descontos</small>${money(p.totals.v||0)} / ${money(p.totals.d||0)}</div><div><b>${money(p.net)}</b><small>${p.tx?'conferido com o extrato ✓':'líquido'}</small></div>${btn('slipview:'+p.id,'Detalhes','soft')}</div>`).join('')}</div>`
 :`<p>Importe o contracheque em PDF: o app lê salário, comissões, bônus, estornos e descontos, lança cada um no lugar certo e confere com o crédito no extrato, sem duplicar.</p>`}</article>`
}
function importSlip(){
 const own=db.accounts.filter(a=>a.kind!=='cartão')
 modal('Importar holerite (contracheque em PDF)',`<p>Escolha o PDF do demonstrativo de pagamento. A leitura acontece neste aparelho.</p>
 <section class="grid"><label class="file">Arquivo PDF<input name="file" type="file" accept="application/pdf,.pdf" required></label></section>`,async v=>{
   const file=dlg.querySelector('[name=file]').files[0]
   check(file,'Escolha o arquivo PDF.')
   $('output').textContent='Lendo o PDF…'
   let pages
   try{pages=await textPages(new Uint8Array(await file.arrayBuffer()))}catch(e){throw Error('Não consegui ler o PDF ('+e.message+'). Confira a internet: o leitor é carregado na primeira vez.')}
   const r=parsePayslip(pages)
   check(r.items.length,'Não encontrei as verbas neste PDF. Ele é um demonstrativo de pagamento com texto (não foto)?')
   reviewSlip(r)
 },null,'Ler holerite')
}
function reviewSlip(r){
 const own=db.accounts.filter(a=>a.kind!=='cartão'),digits=x=>String(x||'').replace(/\D/g,'')
 const guess=own.find(a=>digits(a.number).length>=4&&digits(r.account).includes(digits(a.number)))
 const pay=r.pay||shift((r.ref||now())+'-05',1)
 const dup=(db.payrolls||[]).find(p=>!p.deleted&&p.ref===r.ref&&p.net===r.totals.net)
 const est=all.filter(x=>x.income&&x.t.recurrence&&x.t.estimate&&!x.paid&&Math.abs(Date.parse(x.due)-Date.parse(pay))<=20*86400000)
 const incomeOpts=Object.values(incomeSubs).flat(),expenseOpts=areas['Despesas Pessoais']
 const row=(it,i)=>{const g=groupOf(it),opts=it.kind==='V'?incomeOpts:expenseOpts
  return `<div class="tx slip"><div><b>${esc(it.desc)}</b><small>${esc(it.code)}${it.qty?' · '+esc(it.qty):''}</small></div>
  <label>Coluna<select name="k_${i}"><option value="V" ${it.kind==='V'?'selected':''}>Vencimento</option><option value="D" ${it.kind==='D'?'selected':''}>Desconto</option></select></label>
  <label>Lançar como<select name="g_${i}">${opts.map(o=>`<option ${o===g.sub?'selected':''}>${esc(o)}</option>`).join('')}</select></label>
  <div class="amount ${it.kind==='D'?'red':'green'}">${it.kind==='D'?'−':'+'} ${money(it.value)}</div></div>`}
 modal('Conferir holerite '+(r.ref?refLabel(r.ref):''),`
 ${dup?`<p class="note red">Este holerite já foi importado (${refLabel(dup.ref)}, líquido ${money(dup.net)}).</p>`:''}
 <dl class="facts"><dt>Empresa</dt><dd>${esc(r.employer||'—')}</dd><dt>Competência</dt><dd>${r.ref?refLabel(r.ref):'—'}</dd><dt>Pagamento</dt><dd>${date(pay)}</dd>
 <dt>Salário contratual</dt><dd>${r.totals.salary!==undefined?money(r.totals.salary):'—'}</dd>
 <dt>Vencimentos</dt><dd>${money(r.check.v)}${r.totals.v!==undefined?(r.check.v===r.totals.v?' ✓ confere':` ✗ o PDF diz ${money(r.totals.v)}`):''}</dd>
 <dt>Descontos</dt><dd>${money(r.check.d)}${r.totals.d!==undefined?(r.check.d===r.totals.d?' ✓ confere':` ✗ o PDF diz ${money(r.totals.d)}`):''}</dd>
 <dt>Líquido</dt><dd>${money(r.totals.net??r.check.v-r.check.d)}${r.check.netOk?' ✓':' ✗ confira'}</dd>
 <dt>FGTS do mês</dt><dd>${r.totals.fgts!==undefined?money(r.totals.fgts)+' (depositado pela empresa, não desconta)':'—'}</dd>
 <dt>Base INSS / IR</dt><dd>${r.totals.baseInss!==undefined?money(r.totals.baseInss):'—'} / ${r.totals.baseIrrf!==undefined?money(r.totals.baseIrrf):'—'}</dd></dl>
 ${est.length?`<p class="note">Substitui ${est.length} previsão(ões) de salário: ${est.map(x=>`${esc(x.t.name)} ${date(x.due)} (${money(x.left)})`).join(', ')}.</p>`:''}
 <section class="grid">${own.length?select('account','Depositado na conta',[['','Não informar agora (vincula ao importar o extrato)'],...own.map(a=>[a.id,a.name])],guess?.id||''):''}${field('pay','Data do pagamento',pay,'date','required')}</section>
 <div class="review">${r.items.map(row).join('')}</div>`,v=>{
   check(!dup,'Este holerite já foi importado.')
   const items=r.items.map((it,i)=>({...it,kind:v['k_'+i],sub:v['g_'+i]}))
   const data=structuredClone(db),at=new Date().toISOString(),id=uid(),payDate=v.pay
   assertOpen(db,payDate,'O pagamento do holerite')
   const V=items.filter(i=>i.kind==='V'),D=items.filter(i=>i.kind==='D')
   const net=sum(V,'value')-sum(D,'value')
   if(r.totals.net!==undefined&&net!==r.totals.net&&!confirm(`Com as colunas escolhidas o líquido fica ${money(net)}, mas o PDF diz ${money(r.totals.net)}. Importar assim mesmo?`))return
   const label=refLabel(r.ref||payDate.slice(0,7)),stored=[]
   for(const it of items){
     const category=it.kind==='V'?(Object.entries(incomeSubs).find(([,l])=>l.includes(it.sub))?.[0]||'Outras receitas'):(areaOf(it.sub)||cats[1])
     const t={id:uid(),category,sub:it.sub,name:`${it.desc} · ${label}`.slice(0,120),party:(r.employer||'').slice(0,120),issued:payDate,due:payDate,card:'',value:it.value,count:1,mode:modes[0],rate:0,fine:0,daily:0,source:'holerite',payroll:id}
     data.entries.push(t)
     const pmt={id:uid(),row:t.id+'/1',date:payDate,value:it.value};if(v.account)pmt.account=v.account
     data.payments.push(pmt)
     stored.push({code:it.code,desc:it.desc,kind:it.kind,value:it.value,sub:it.sub,entry:t.id})
   }
   // Previsões de salário deste mês dão lugar ao holerite real.
   for(const x of est){const e=data.entries.find(y=>y.id===x.t.id);if(e&&!e.deleted)Object.assign(e,{deleted:true,updated:at})}
   const slip={id,ref:r.ref||payDate.slice(0,7),pay:payDate,employer:r.employer||'',net,fgts:r.totals.fgts||0,totals:{...r.totals,v:sum(V,'value'),d:sum(D,'value')},items:stored,account:v.account||'',updated:at}
   data.payrolls.push(slip)
   // Se o crédito do salário já veio no extrato, liga ao holerite e desfaz o lançamento avulso.
   const credit=data.transactions.find(t=>t.amount===net&&Math.abs(Date.parse(t.date)-Date.parse(payDate))<=10*86400000&&['pendente','receita'].includes(t.kind))
   if(credit){
     if(credit.kind==='receita'&&credit.entry){
       const e=data.entries.find(y=>y.id===credit.entry);if(e)Object.assign(e,{deleted:true,updated:at})
       for(const p of data.payments)if(p.tx===credit.id&&!p.voided)Object.assign(p,{voided:true,updated:at})
       delete credit.entry;delete credit.sub
     }
     linkPayroll(data,slip,credit,credit.account,at);credit.updated=at
   }
   save(data,`Holerite ${label} importado`,id)
   toast(`Holerite ${label}: ${V.length} vencimentos e ${D.length} descontos lançados · líquido ${money(net)}${credit?' · ligado ao crédito do extrato':''}`)
 },null,'Lançar holerite')
}
function slipView(id){
 const p=db.payrolls.find(x=>x.id===id);check(p,'Holerite não encontrado.')
 const V=p.items.filter(i=>i.kind==='V'),D=p.items.filter(i=>i.kind==='D')
 const line=i=>`<p class="paid-line" data-a="${everything.find(r=>r.t.id===i.entry)?'pay:'+i.entry+'/1':''}" role="button">${esc(i.desc)} <small>${esc(i.sub)}</small> <b class="${i.kind==='D'?'red':'green'}">${i.kind==='D'?'−':'+'} ${money(i.value)}</b></p>`
 modal('Holerite '+refLabel(p.ref),`<dl class="facts"><dt>Empresa</dt><dd>${esc(p.employer)}</dd><dt>Pagamento</dt><dd>${date(p.pay)}</dd><dt>Líquido</dt><dd>${money(p.net)}</dd><dt>FGTS (empresa)</dt><dd>${money(p.fgts)}</dd><dt>Extrato</dt><dd>${p.tx?'Crédito conferido ✓':'Ainda não conferido com o extrato'}</dd></dl>
 <h3>Vencimentos · ${money(sum(V,'value'))}</h3>${V.map(line).join('')}<h3>Descontos · ${money(sum(D,'value'))}</h3>${D.map(line).join('')}
 <p class="danger-zone">${btn('slipdel:'+p.id,icon(18)+'Excluir holerite','danger')}</p>`,null)
}
function removeSlip(id){
 const p=db.payrolls.find(x=>x.id===id);check(p,'Holerite não encontrado.')
 assertOpen(db,p.pay,'O holerite')
 if(!confirm(`Excluir o holerite ${refLabel(p.ref)}? Os lançamentos dele saem das contas e o crédito do extrato volta a ficar pendente.`))return
 const data=structuredClone(db),at=new Date().toISOString(),q=data.payrolls.find(x=>x.id===id),ids=new Set(q.items.map(i=>i.entry))
 for(const e of data.entries)if(ids.has(e.id))Object.assign(e,{deleted:true,updated:at})
 for(const x of data.payments)if(ids.has(x.row.split('/')[0])&&!x.voided)Object.assign(x,{voided:true,updated:at})
 if(q.tx){const t=data.transactions.find(y=>y.id===q.tx);if(t)resetTx(t,at)}
 Object.assign(q,{deleted:true,tx:'',updated:at})
 save(data,'Holerite excluído',id)
}
function salarySim(){
 const last=(db.payrolls||[]).filter(p=>!p.deleted).sort((a,b)=>b.ref.localeCompare(a.ref))[0]
 const fixed=last?sum(last.items.filter(i=>i.kind==='D'&&!/INSS|IR|Previd|Imposto/i.test(i.sub+i.desc)),'value'):0
 const payDay=last?+last.pay.slice(8):5
 modal('Simular e prever salário',`<p>Cálculo pela tabela de 2026: INSS progressivo (Portaria MPS/MF nº 13/2026) e IR com a redução da Lei 15.270/2025. O FGTS (8%) é depositado pela empresa e não sai do seu salário.</p>
 <section class="grid">${amount('salary','Salário bruto mensal R$',last?.totals?.salary?cents2(last.totals.salary):'1.740,00')}${amount('commission','Comissão prevista no mês R$','0')}${amount('bonus','Bônus previsto R$','0')}${amount('other','Outros descontos em folha R$ (plano, empréstimo…)',cents2(fixed))}
 ${field('dependents','Dependentes no IR','0','number','min="0" max="20"')}${field('day','Dia do pagamento',String(payDay),'number','min="1" max="28"')}${integer('months','Lançar previsão de quantos meses',12)}</section>`,v=>{
   const c=calcPayroll({salary:number(v.salary),commission:number(v.commission),bonus:number(v.bonus),other:number(v.other),dependents:+v.dependents||0})
   check(c.net>0,'Líquido inválido.')
   const n=+v.months;check(Number.isInteger(n)&&n>=1&&n<=1200,"Informe quantos meses lançar.");const day=Math.min(28,Math.max(1,+v.day||5)),data=structuredClone(db),group=uid()
   let start=shift(now()+'-01',1,day)
   const taken=new Set([...(db.payrolls||[]).filter(p=>!p.deleted).map(p=>p.pay.slice(0,7)),...all.filter(x=>x.income&&x.t.recurrence&&x.t.estimate).map(x=>x.due.slice(0,7))])
   let made=0
   for(let i=0;i<n;i++){
     const due=shift(start,i,day);if(taken.has(due.slice(0,7)))continue
     data.entries.push({id:uid(),category:'Salário',sub:'Salário',name:'Salário líquido previsto',party:last?.employer||'',issued:due,due,card:'',value:c.net,count:1,mode:modes[0],rate:0,fine:0,daily:0,recurrence:group,estimate:true});made++
   }
   check(made,'Os próximos meses já têm previsão ou holerite.')
   save(data,`Previsão de salário lançada (${made} meses)`,group)
 },v=>{
   try{const c=calcPayroll({salary:number(v.salary),commission:number(v.commission),bonus:number(v.bonus),other:number(v.other),dependents:+v.dependents||0})
   return `<dl class="facts"><dt>Bruto</dt><dd>${money(c.gross)}</dd><dt>INSS</dt><dd class="red">− ${money(c.inss)}</dd><dt>Imposto de renda</dt><dd class="red">− ${money(c.irrf)}</dd><dt>Outros descontos</dt><dd class="red">− ${money(number(v.other))}</dd><dt>Líquido previsto</dt><dd><b>${money(c.net)}</b></dd><dt>FGTS (empresa)</dt><dd>${money(c.fgts)}</dd></dl><p class="hint">A previsão entra como "valor estimado" em Valores a receber. Quando você importar o holerite do mês, ela é substituída pelos valores reais.</p>`}catch{return ''}
 },'Lançar previsão')
}
// ---------- Fechamento do mês e conciliação bancária ----------
const kinds={parte:'Detalhe da fatura do cartão',pendente:'Pendente',ignorar:'Ignorado',despesa:'Nova despesa',receita:'Nova entrada',conciliado:'Conciliado com conta do sistema',vinculado:'Vinculado a baixa existente',fatura:'Pagamento de fatura',transferência:'Transferência entre contas',compra:'Compra no cartão'}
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
 ${recurBox()}
 <article><header><h2>${icon(10)}Pendentes de classificação (${pending.length})</h2></header>
 ${pending.length?`<div class="list">${pending.map(t=>`<div class="row"><i class="${t.amount>0?'green':''}">${icon(t.amount>0?13:12)}</i><div><b>${esc(t.memo)}</b><small>${name(t.account)}</small></div><div>${date(t.date)}</div><div>${signed(t.amount)}</div>${btn('classify:'+t.id,'Classificar','soft')}</div>`).join('')}</div>`:emptyMsg('Nenhum movimento pendente.')}</article>
 <article><details ${txs.length&&txs.length<=15?'open':''}><summary>Movimentos importados no mês (${txs.length})</summary>
 ${txs.map(t=>`<p class="paid-line tx-link" ${t.row||t.entry||db.payments.some(p=>p.tx===t.id&&!p.voided)?`data-a="txgo:${t.id}" role="button" tabindex="0"`:t.kind==='pendente'?`data-a="classify:${t.id}" role="button" tabindex="0"`:''}>${date(t.date)} · ${esc(t.memo)} · ${signed(t.amount)} <small>${name(t.account)} · ${kinds[t.kind]||t.kind}${t.sub?' · '+esc(t.sub):''}${t.target?' · '+name(t.target):''}</small></p>`).join('')||emptyMsg('Nada importado neste mês.')}</details></article>`
}
function recurBox(){
 if(!db.transactions.length)return ''
 const list=recurring(db,everything),fresh=list.filter(c=>!c.existing)
 return `<article><header><h2>${icon(14)}Contas recorrentes</h2>${btn('recur',icon(14)+'Conferir recorrências','primary')}</header>
 <p>${fresh.length?`Encontrei ${fresh.length} pagamento(s) ou recebimento(s) que se repetem todo mês nos extratos importados e ainda não estão lançados para os próximos meses.`:'Nenhuma recorrência nova. Importe 3 ou 4 meses de extrato para o sistema perceber o que se repete.'}${list.length-fresh.length?` ${list.length-fresh.length} já estão cadastradas.`:''}</p></article>`
}
const shortMonth=d=>new Date(d+'T12:00').toLocaleDateString('pt-BR',{month:'short'}).replace('.','')
function recurForm(){
 const list=recurring(db,everything)
 check(list.length,'Nenhuma recorrência encontrada. Importe 3 ou 4 meses de extrato de cada conta.')
 const cents=x=>(x/100).toFixed(2).replace('.',',')
 modal('Conferir contas recorrentes',`<p>Cada item se repetiu em meses seguidos nos extratos. Marque o que deve virar conta a pagar ou a receber nos próximos meses e ajuste descrição, tipo, valor e dia. Valores que variam (luz, água) entram como estimativa: na conciliação o sistema usa o valor real do extrato.</p>
 <div class="review">${list.map((c,i)=>`<div class="tx recur">
 <div><label class="check"><input type="checkbox" name="r_${i}" value="1" ${c.strong&&!c.existing?'checked':''} ${c.existing?'disabled':''}> <b>${esc(c.name)}</b></label>
 <small>${c.credit?'Entrada':'Saída'} · ${esc(c.accountName)}${c.card?' (cartão)':''} · ${c.months} meses · ${c.fixed?'valor fixo':'valor variável'}</small>
 <small>${c.occurrences.map(o=>`${shortMonth(o.date)} ${money(Math.abs(o.amount))}`).join(' · ')}</small>
 ${c.existing?`<small class="green">Já cadastrado: ${esc(c.existing)}</small>`:''}</div>
 ${c.existing?'':`<label>Descrição<input name="n_${i}" value="${esc(c.name)}" maxlength="120"></label>
 <label class="sub-pick">Tipo${subSelect('s_'+i,c.credit,!!c.card,c.sub)}</label>
 <label>${c.fixed?'Valor':'Valor estimado'} R$<input name="v_${i}" value="${cents(c.value)}" inputmode="decimal"></label>
 <label>Dia do vencimento<input name="d_${i}" type="number" min="1" max="31" value="${c.day}"></label>
 <label>Lançar quantos meses<input name="m_${i}" type="number" min="1" value="6"></label>
 <small>Primeira em ${date(c.start)}</small>`}</div>`).join('')}</div>`,v=>{
   const picked=list.map((c,i)=>[c,i]).filter(([c,i])=>v['r_'+i]&&!c.existing)
   check(picked.length,'Marque pelo menos uma recorrência.')
   const data=structuredClone(db);let n=0
   for(const [c,i] of picked){
     const day=+v['d_'+i];check(day>=1&&day<=31,'Dia inválido em '+c.name)
     n+=createRecurring(data,c,{name:v['n_'+i],sub:v['s_'+i],value:number(v['v_'+i]),day,count:+v['m_'+i]}).length
   }
   save(data,`Recorrências lançadas · ${picked.length} itens · ${n} contas`,data.id)
   toast(`${n} contas futuras criadas a partir de ${picked.length} recorrências`)
 },null,'Lançar recorrências marcadas')
}
function accountForm(id){
 const a=db.accounts.find(x=>x.id===id)
 const cents=x=>x===undefined||x===null||x===''?'':(x<0?'-':'')+(Math.abs(x)/100).toFixed(2).replace('.',',')
 modal(a?'Editar conta':'Nova conta',`<section class="grid">${required('name','Nome (ex.: Nubank, Itaú corrente)').replace('value=""',`value="${esc(a?.name||'')}"`)}
 ${select('kind','Tipo',[['corrente','Conta corrente'],['poupança','Poupança / investimento'],['cartão','Cartão de crédito'],['dinheiro','Dinheiro (carteira)']],a?.kind||'corrente')}
 ${bankPicker(a?.bank,'Banco',false)}${field('number','Número da conta (para reconhecer o OFX)',a?.number||'')}
 ${select('card','Cartão cadastrado',[['','Escolha'],...db.cards.map(c=>[c.id,c.name])],a?.card||'')}
 ${field('opening','Saldo inicial R$ (vazio = pegar do 1º OFX)',cents(a?.opening),'text','inputmode="decimal"')}${field('openingDate','Data do saldo inicial',a?.openingDate||'','date')}</section>`,v=>{
   const opening=v.opening.trim()?(v.opening.trim().startsWith('-')?-number(v.opening.trim().slice(1)):number(v.opening)):undefined
   const acc={...(a||{}),id:a?.id||uid(),name:v.name.trim(),kind:v.kind,bank:bankValue(v),number:v.number.trim(),updated:new Date().toISOString()}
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
   el.querySelector('.sub-pick').hidden=!['despesa','receita','compra'].includes(a)&&!a.startsWith('parte:')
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
   const rec=recurring(db,everything).filter(c=>!c.existing).length
   toast(`${chosen.length} movimentos importados · ${r.created} lançados · ${r.linked} conciliados${rec?` · ${rec} recorrências para conferir`:''}`)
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
// ---------- Navegação: clicar leva à origem; Voltar retorna à tela de partida ----------
let trail=[]
function go(pg,f='',m=month){
 trail.push({page,month,filter:{...filter}});if(trail.length>20)trail.shift()
 page=pg;month=m;filter={}
 for(const part of (f||'').split('&').filter(Boolean)){const [k2,v2]=part.split('=');filter[k2]=decodeURIComponent(v2||'')}
 try{history.pushState({eemf:trail.length},'')}catch{}
 window.scrollTo(0,0)
}
function back(){
 const s=trail.pop();if(!s)return
 page=s.page;month=s.month;filter=s.filter;window.scrollTo(0,0)
}
window.addEventListener('popstate',()=>{if(dlg.open){dlg.close();return}if(trail.length){back();render()}})
function openTx(id){
 const t=db.transactions.find(x=>x.id===id);check(t,'Movimento não encontrado.')
 const pay0=db.payments.find(p=>p.tx===id&&!p.voided)
 const rowId=t.row||pay0?.row||(t.entry&&everything.find(r=>r.t.id===t.entry)?.id)
 check(rowId,'Este movimento não está ligado a uma conta (ignorado, pendente ou transferência).')
 return pay(rowId)
}
function feesPage(){
 const range=filter.range||'Mês'
 const inRange=d=>range==='Tudo'||(range==='Ano'?d.startsWith(month.slice(0,4)):d.startsWith(month))
 const by=new Map()
 for(const r of all){
   const ps=db.payments.filter(p=>!p.voided&&p.row===r.id)
   if(!ps.length||!inRange(ps.at(-1).date))continue
   const late=r.feesPaid,extra=r.extraPaid,contract=r.left?0:r.interest
   if(!late&&!extra&&!contract)continue
   const k=r.t.id,o=by.get(k)||{t:r.t,row:r.id,late:0,extra:0,contract:0,n:0}
   o.late+=late;o.extra+=extra;o.contract+=contract;o.n++;by.set(k,o)
 }
 const list=[...by.values()].sort((a,b)=>(b.late+b.extra+b.contract)-(a.late+a.extra+a.contract))
 const tot=k=>sum(list,k)
 return `<section class="metrics">${metric('Multa e mora (atraso)',money(tot('late')),10,'red')}${metric('Juros/multa pagos a mais',money(tot('extra')),12,'red')}${metric('Juros de contrato pagos',money(tot('contract')),5,'gold')}</section>
 <article><header><h2>${icon(5)}Por item · ${range==='Tudo'?'todo o período':range==='Ano'?month.slice(0,4):fmt(month)}</h2>${select('range','Período',['Mês','Ano','Tudo'],range)}</header>
 <p class="hint">Atraso: multa e mora calculadas pelas taxas do lançamento. Pago a mais: diferença paga além do valor da conta (boleto com juros, conciliação do extrato). Contrato: juros embutidos nas parcelas quitadas de financiamentos e compras parceladas. Toque no item para abrir a origem.</p>
 ${list.length?`<div class="list">${list.map(o=>`<div class="row fees" data-a="pay:${o.row}" role="button" tabindex="0"><i class="red">${icon(5)}</i><div><b>${esc(o.t.name)}</b><small>${esc(o.t.sub||o.t.category)} · ${o.n} ${o.n>1?'parcelas':'baixa'}</small></div><div><small>Atraso</small>${money(o.late)}</div><div><small>Pago a mais</small>${money(o.extra)}</div><div><small>Contrato</small>${money(o.contract)}</div><div><b>${money(o.late+o.extra+o.contract)}</b></div></div>`).join('')}</div>`:emptyMsg('Nenhum juro ou multa pago neste período.')}</article>`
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
let busy=false,lastAction=''
dlg.addEventListener('close',()=>scanner.stop())
document.onclick=async e=>{
 let button=e.target.closest('[data-a]')
 if(!button||busy)return
 let [a,k]=button.dataset.a.split(':')
 lastAction=button.dataset.a
 try{
 switch(a){
 case 'menu':return menu(button.getAttribute('aria-expanded')!=='true')
 case 'page':menu(false);$('[role=status]').hidden=true;trail=[];page=+k;if(page===startPage||page===0)month=now();filter={};window.scrollTo(0,0);break
 case 'goto':{const [pg,f]=button.dataset.a.slice(5).split(/:(.*)/s);go(+pg,f);break}
 case 'gomonth':go(0,'',k);break
 case 'back':back();break
 case 'txgo':return openTx(k)
 case 'theme':localStorage.theme=document.body.classList.toggle('dark')?'dark':'light';break
 case 'prev':case 'next':month=shift(month+'-01',a==='prev'?-1:1).slice(0,7);filter={};break
 case 'today':month=now();filter={};break
 case 'close':return dlg.close()
 case 'new':return page===13&&!k?entry(cats[4],undefined,false,'Empréstimos pessoais'):entry(k|| (page===6?cats[8]:undefined))
 case 'income':return entry('',null,true)
 case 'buy':return entry(cats[8],k)
 case 'pay':return pay(k)
 case 'edit':{if(dlg.open)dlg.close();return entry(null,null,false,'',db.entries.find(x=>x.id===k))}
 case 'del':{if(dlg.open)dlg.close();return removeEntry(k)}
 case 'void':{if(dlg.open)dlg.close();return voidPayment(k)}
 case 'copy':{const t=db.entries.find(x=>x.id===k);try{await navigator.clipboard.writeText(t.code);toast('Código copiado')}catch{prompt('Copie o código:',t.code)}return}
 case 'newsub':return entry(areaOf(k)||cats[1],null,false,k)
 case 'scan':return scanLaunch()
 case 'scanmode':return await camera(k)
 case 'scanstop':scanner.stop();$('#cam').hidden=true;return
 case 'account':return accountForm()
 case 'accedit':return accountForm(k)
 case 'ofx':return importOfx(k)
 case 'classify':return classifyTx(k)
 case 'close-month':return closeMonth()
 case 'slip':return importSlip()
 case 'slipview':return slipView(k)
 case 'slipdel':{if(dlg.open)dlg.close();return removeSlip(k)}
 case 'salary':return salarySim()
 case 'recur':return recurForm()
 case 'reopen':return reopenMonth()
 case 'register':return chooser()
 case 'receipt':return await viewReceipt(k)
 case 'cardedit':return newCard(null,k)
 case 'card':{
   const f=dlg.open?dlg.querySelector('form'):null,bill=f?.querySelector('[name=billCard]')
   if(!f||!bill)return newCard()
   const raw=Object.fromEntries([...f.elements].filter(e=>e.name).map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]))
   const num=x=>{try{return x?number(x):0}catch{return 0}}
   const back={category:raw.category,sub:raw.sub,name:'',party:'',value:num(raw.value),due:raw.due,issued:raw.issued,count:+raw.count||1,title:'Novo lançamento'}
   dlg.close()
   return newCard(id=>entry(raw.category,undefined,false,raw.sub,null,{...back,billCard:id}))
 }
 case 'report':return reportForm(k===undefined?page:+k)
 case 'lend':return lendForm(null,k)
 case 'personedit':return personForm(k)
 case 'lendedit':{if(dlg.open)dlg.close();return lendForm(k)}
 case 'lendpay':{if(dlg.open)dlg.close();return lendReceive(k)}
 case 'lenddel':{if(dlg.open)dlg.close();return lendRemove(k)}
 case 'lendvoid':return lendVoid(k)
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

// ---------- Emprestei: dinheiro emprestado a terceiros ----------
// Não entra no saldo projetado nem no ponto de equilíbrio: é crédito a receber, com risco de inadimplência.
const pctShow=x=>(x/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'%'
const lendMode=l=>l.mode==='sem'||!l.rate?'Sem juros':(l.mode==='simples'?'Juros simples ':'Juros compostos ')+pctShow(l.rate)+' ao mês'
const personOf=l=>(db.people||[]).find(p=>p.id===l.person)
function lendsPage(){
 const people=(db.people||[]).filter(p=>!p.deleted)
 const all=(db.lends||[]).filter(l=>!l.deleted).map(l=>lendStatus(l,db.lendPays||[]))
 const groups=people.map(p=>{const ls=all.filter(st=>st.lend.person===p.id);return {p,ls,left:sum(ls,'left'),late:sum(ls,'late'),lateCount:sum(ls,'lateCount'),lent:sum(ls,st=>st.lend.value),received:sum(ls,'received'),next:ls.map(st=>st.next?.due).filter(Boolean).sort()[0]}})
 groups.sort((a,b)=>(!a.left-!b.left)||(b.lateCount-a.lateCount)||((a.next||'9')<(b.next||'9')?-1:1)||a.p.name.localeCompare(b.p.name))
 const q=(filter.lendq||'').trim(),fq=foldName(q)
 const shown=groups.filter(g=>!fq||foldName(g.p.name).includes(fq)||codeTxt(g.p).includes(q)||(g.p.phone||'').replace(/\D/g,'').includes(q.replace(/\D/g,'')||'§'))
 const loan=st=>{
   const l=st.lend
   const pays=(db.lendPays||[]).filter(p=>p.lend===l.id&&!p.voided).sort((a,b)=>a.date.localeCompare(b.date))
   return `<section class="loan ${st.lateCount?'late':st.done?'done':''}">
   <header><b>Empréstimo de ${date(l.date)} · ${money(l.value)}</b><span class="chip ${st.lateCount?'red':st.done?'green':'gold'}">${st.status}</span></header>
   <small>${esc(lendMode(l))} · ${l.count}× · total ${money(st.total)}${st.interest?` (juros ${money(st.interest)})`:''} · falta <b class="${st.lateCount?'red':''}">${money(st.left)}</b>${st.next?' · próxima '+date(st.next.due):''}</small>
   <details ${st.lateCount||(!st.done&&l.count<=4)?'open':''}><summary>Parcelas (${st.parcels.filter(p=>!p.left).length}/${l.count} recebidas)</summary>
   ${st.parcels.map(p=>`<p class="parcel ${p.late?'red':!p.left?'green':''}">${p.i}/${l.count} · ${date(p.due)} · ${money(p.value)} <small>${p.status}${p.paid&&p.left?' · falta '+money(p.left):''}</small></p>`).join('')}
   ${pays.length?`<p class="muted">Recebimentos: ${pays.map(p=>`${date(p.date)} ${money(p.value)}${p.tx?' (extrato)':` ${btn('lendvoid:'+p.id,'estornar','link')}`}`).join(' · ')}</p>`:''}</details>
   ${l.notes?`<p class="muted">${esc(l.notes)}</p>`:''}
   <div class="row-acts">${st.done?'':btn('lendpay:'+l.id,'Registrar recebimento','primary')}${btn('lendedit:'+l.id,icon(20)+'<span>Editar</span>','soft edit')}${btn('lenddel:'+l.id,icon(18)+'<span>Excluir</span>','soft')}</div></section>`
 }
 const card=g=>{
   const p=g.p,link=whats(p.phone),open=g.ls.filter(st=>!st.done),done=g.ls.filter(st=>st.done)
   return `<article class="lend person ${g.lateCount?'late':!g.left?'done':''}">
   <header><h2><span class="code">${codeTxt(p)}</span> ${esc(p.name)}</h2><span class="chip ${g.lateCount?'red':!g.left?'green':'gold'}">${g.lateCount?'Em atraso':!g.left?(g.ls.length?'Sem saldo':'Sem empréstimos'):'Com saldo'}</span></header>
   <p class="lend-phone">${p.kind==='empresa'?'Empresa · ':''}${p.phone?`${icon(23)} <a href="tel:${esc(p.phone.replace(/[^\d+]/g,''))}">${esc(p.phone)}</a>${link?` · <a href="${link}" target="_blank" rel="noopener">WhatsApp</a>`:''}`:`<span class="muted">Sem telefone</span>`} · ${btn('personedit:'+p.id,'Editar cadastro','link')}</p>
   <div class="facts"><span>Empréstimos<b>${g.ls.length}</b><small>${open.length} em aberto</small></span><span>Total emprestado<b>${money(g.lent)}</b><small>recebido ${money(g.received)}</small></span><span>Falta receber<b class="${g.lateCount?'red':''}">${money(g.left)}</b><small>${g.late?'em atraso '+money(g.late):g.next?'próxima '+date(g.next):'—'}</small></span></div>
   ${open.map(loan).join('')}
   ${done.length?`<details class="done-list"><summary>Quitados (${done.length})</summary>${done.map(loan).join('')}</details>`:''}
   <div class="row-acts">${btn('lend:'+p.id,icon(9)+'<span>Novo empréstimo para '+esc(p.name.split(' ')[0])+'</span>','soft')}</div></article>`
 }
 const withBal=groups.filter(g=>g.left)
 return `<section class="metrics">
 ${metric('Crédito a receber de terceiros',money(sum(groups,'left')),13,'gold')}
 ${metric('Em atraso',money(sum(groups,'late')),10,'red')}
 ${metric('Já recebido de volta',money(sum(groups,'received')),7,'green')}
 ${metric('Cadastros com saldo',withBal.length+' de '+groups.length,16)}</section>
 <p class="note">Estes valores <b>não entram no saldo projetado nem no ponto de equilíbrio</b> e não servem de garantia para pagar suas despesas: são crédito a receber de terceiros, com risco de não pagamento.</p>
 ${groups.length>3?`<p class="lend-search"><input name="lendq" type="search" placeholder="Buscar por nome, telefone ou #ID" value="${esc(q)}" data-lendq></p>`:''}
 ${shown.length?shown.map(card).join(''):emptyMsg(groups.length?'Nenhum cadastro encontrado.':'Nenhum cadastro ainda. Toque em Novo empréstimo: o cadastro da pessoa ou empresa é criado junto, com um número de ID.')}`
}
function personForm(id){
 const p0=(db.people||[]).find(p=>p.id===id)
 modal('Cadastro '+codeTxt(p0)+' · '+esc(p0.name),`<section class="grid">
 ${required('name','Nome da pessoa ou empresa').replace('value=""',`value="${esc(p0.name)}"`)}
 ${field('phone','Telefone / WhatsApp',p0.phone||'','tel','inputmode="tel"')}
 ${select('kind','Tipo de cadastro',[['pessoa','Pessoa'],['empresa','Empresa']],p0.kind||'pessoa')}
 ${field('notes','Observação (opcional)',p0.notes||'')}</section>`,v=>{
   const name=v.name.trim();check(name,'Informe o nome.')
   const dup=findPerson(db.people,name);check(!dup||dup.id===id,`Já existe o cadastro ${codeTxt(dup)} com esse nome.`)
   const data=structuredClone(db),at=new Date().toISOString()
   Object.assign(data.people.find(p=>p.id===id),{name,phone:(v.phone||'').trim(),kind:v.kind,notes:(v.notes||'').trim(),updated:at})
   for(const l of data.lends)if(l.person===id&&l.name!==name)Object.assign(l,{name,updated:at})
   page=12;save(data,'Cadastro alterado',id)
 })
}
function lendForm(id,personId){
 const l0=id?(db.lends||[]).find(l=>l.id===id):null
 const people=(db.people||[]).filter(p=>!p.deleted).sort((a,b)=>a.name.localeCompare(b.name))
 const own=db.accounts.filter(a=>a.kind!=='cartão')
 const d=l0?.date||today(),cents=x=>(x/100).toFixed(2).replace('.',',')
 const pick0=l0?.person||personId||''
 const read=v=>{
   const rate=v.rate&&v.rate.trim()?number(v.rate,4):0
   let person=v.person,p=people.find(x=>x.id===person)
   if(!p){check((v.name||'').trim(),'Escolha um cadastro ou informe o nome da pessoa ou empresa.');p=findPerson(people,v.name)}
   const l={id:l0?.id||uid(),person:p?.id||'',name:p?p.name:v.name.trim(),value:number(v.value),date:v.date,count:+v.count||1,first:v.first,mode:rate?v.mode||'simples':'sem',rate,notes:(v.notes||'').trim(),updated:new Date().toISOString()}
   if(l.mode==='sem')l.rate=0
   if(v.account)l.account=v.account
   if(l0?.tx){l.tx=l0.tx;l.account=l0.account}
   checkLend(l);return {l,p}
 }
 modal(l0?'Editar empréstimo':'Novo empréstimo · Emprestei',`<section class="grid">
 ${select('person','Cadastro (pessoa ou empresa)',[['','+ Novo cadastro'],...people.map(p=>[p.id,codeTxt(p)+' · '+p.name])],pick0)}
 ${field('name','Nome da pessoa ou empresa','','text','data-new')}
 ${field('phone','Telefone / WhatsApp','','tel','inputmode="tel" placeholder="(11) 91234-5678" data-new')}
 ${select('kind','Tipo de cadastro',[['pessoa','Pessoa'],['empresa','Empresa']],'pessoa').replace('<select','<select data-new')}
 ${amount('value','Valor emprestado R$',l0?cents(l0.value):'')}
 ${field('date','Data do empréstimo',d,'date','required')}
 ${integer('count','Em quantas parcelas vai devolver',l0?.count||1)}
 ${field('first','Prazo combinado · 1º vencimento',l0?.first||shift(d,1),'date','required')}
 ${select('mode','Tipo de juros',lendModes.filter(m=>m[0]!=='sem'),l0&&l0.mode!=='sem'?l0.mode:'simples')}
 ${field('rate','Juros % ao mês (vazio = sem juros)',l0?.rate?(l0.rate/10000).toString().replace('.',','):'','text','inputmode="decimal"')}
 ${own.length&&!l0?.tx?select('account','Saiu de qual conta? (opcional)',[['','Não informar'],...own.map(a=>[a.id,a.name])],l0?.account||''):''}
 ${field('notes','Observação deste empréstimo (opcional)',l0?.notes||'')}</section>`,
 v=>{
   const {l,p}=read(v),data=structuredClone(db),at=new Date().toISOString()
   data.people=data.people||[];data.lends=data.lends||[];data.lendPays=data.lendPays||[]
   let created=null
   if(!p){created={id:uid(),code:nextCode(data.people),name:l.name,phone:(v.phone||'').trim(),kind:v.kind||'pessoa',notes:'',updated:at};data.people.push(created);l.person=created.id}
   if(l0){const i=data.lends.findIndex(x=>x.id===l0.id);data.lends[i]=l}else data.lends.push(l)
   page=12;save(data,l0?'Empréstimo a terceiros alterado':'Empréstimo a terceiros lançado',l.id)
   if(created)toast(`Cadastro ${codeTxt(created)} criado para ${created.name}. Os próximos empréstimos dele(a) entram no mesmo cadastro.`,'alert-green',8000)
   else if(!l0)toast(`Empréstimo lançado no cadastro ${codeTxt(p)} · ${p.name}.`,'alert-green',6000)
 },
 v=>{
   const sel=$('[name=person]'),isNew=!sel.value
   for(const el of dlg.querySelectorAll('[data-new]')){el.parentElement.hidden=!isNew;el.disabled=!isNew}
   const nm=$('[name=name]');if(nm)nm.required=isNew
   const m=$('[name=mode]');if(m)m.parentElement.hidden=!(v.rate&&v.rate.trim()&&v.rate.trim()!=='0')
   let warn=''
   if(isNew&&v.name){const dup=findPerson(people,v.name);if(dup)warn=`<p class="note">Já existe o cadastro <b>${codeTxt(dup)} · ${esc(dup.name)}</b>: este empréstimo entra nele (não cria outro).</p>`}
   else if(!isNew){const p=people.find(x=>x.id===sel.value),n=(db.lends||[]).filter(l=>!l.deleted&&l.person===p.id&&l.id!==l0?.id).length;warn=`<p class="note">Lançando no cadastro <b>${codeTxt(p)} · ${esc(p.name)}</b>${p.phone?' · '+esc(p.phone):''} · ${n} outro(s) empréstimo(s).</p>`}
   if(!v.value||isNew&&!v.name)return warn+'Escolha o cadastro (ou digite o nome) e o valor para ver as parcelas.'
   const {l}=read(v),st=lendStatus(l,db.lendPays||[])
   return warn+`<p>${esc(lendMode(l))} · total a receber <b>${money(st.total)}</b>${st.interest?` (juros ${money(st.interest)})`:''}</p><details ${l.count<=12?'open':''}><summary>Parcelas</summary>${st.parcels.map(p=>`<p>${p.i}/${l.count} · ${date(p.due)} · ${money(p.value)}</p>`).join('')}</details>`
 })
}
function lendReceive(id){
 const l=db.lends.find(x=>x.id===id),st=lendStatus(l,db.lendPays||[])
 const own=db.accounts.filter(a=>a.kind!=='cartão')
 modal('Recebimento · '+esc(l.name),`<p class="note">Falta receber ${money(st.left)}${st.next?` · próxima parcela ${st.next.i}/${l.count} de ${money(st.next.left)} em ${date(st.next.due)}`:''}.</p><section class="grid">
 ${field('date','Data do recebimento',today(),'date',`required max="${today()}" min="${l.date}"`)}
 ${amount('value','Valor recebido R$',((st.next?.left||st.left)/100).toFixed(2).replace('.',','))}
 ${own.length?select('account','Recebido em (opcional)',[['','Não informar'],...own.map(a=>[a.id,a.name])],''):''}</section>`,
 v=>{
   const value=number(v.value);check(value>0,'Informe o valor recebido.');check(value<=st.left,`O valor passa do que falta receber (${money(st.left)}).`)
   const data=structuredClone(db);data.lendPays=data.lendPays||[]
   data.lendPays.push({id:uid(),lend:l.id,date:v.date,value,...(v.account?{account:v.account}:{}),updated:new Date().toISOString()})
   page=12;save(data,'Recebimento de empréstimo a terceiros',l.id)
   toast(value===st.left?`${l.name} quitou o empréstimo.`:`Recebido ${money(value)} de ${l.name}. Falta ${money(st.left-value)}.`,'alert-green',7000)
 })
}
function lendRemove(id){
 const l=db.lends.find(x=>x.id===id)
 if(!confirm(`Excluir o empréstimo de ${l.name}? Os recebimentos registrados também saem da lista.`))return
 const data=structuredClone(db),x=data.lends.find(x=>x.id===id),at=new Date().toISOString()
 Object.assign(x,{deleted:true,updated:at});for(const p of data.lendPays)if(p.lend===id&&!p.voided&&!p.tx)Object.assign(p,{voided:true,updated:at})
 save(data,'Empréstimo a terceiros excluído',id)
}
function lendVoid(id){
 const p=db.lendPays.find(x=>x.id===id)
 if(!confirm(`Estornar o recebimento de ${money(p.value)} em ${date(p.date)}?`))return
 const data=structuredClone(db);Object.assign(data.lendPays.find(x=>x.id===id),{voided:true,updated:new Date().toISOString()})
 if(dlg.open)dlg.close();save(data,'Recebimento de empréstimo estornado',p.lend)
}

// ---------- Relatórios em PDF ----------
const reportMods={
 0:{title:'Relatório geral'},
 1:{title:'Despesas a pagar',f:r=>!r.income},
 2:{title:'Despesas pessoais',f:r=>!r.income&&areaOfEntry(r.t)==='Despesas Pessoais'},
 3:{title:'Despesas de casa',f:r=>!r.income&&areaOfEntry(r.t)==='Despesas de Casa'},
 4:{title:'Consórcios',f:r=>r.t.category==='Consórcios'},
 5:{title:'Financiamentos',f:r=>r.t.category==='Financiamentos'&&r.t.sub!=='Empréstimos pessoais'},
 13:{title:'Empréstimos',f:r=>r.t.sub==='Empréstimos pessoais'},
 6:{title:'Cartões de crédito',f:r=>!!r.t.card||r.t.sub==='Cartão de crédito'},
 7:{title:'Valores a receber',f:r=>r.income},
 10:{title:'Fechamento do mês · contas'},
 11:{title:'Juros e multas'},
 12:{title:'Emprestei · empréstimos a terceiros'}
}
function firstDate(){
 const ds=[...everything.filter(x=>!x.deleted).flatMap(x=>[x.due,x.t.issued]),...db.payments.map(p=>p.date),...(db.lends||[]).map(l=>l.date),...(db.transactions||[]).map(t=>t.date)].filter(Boolean).sort()
 return ds[0]||today().slice(0,8)+'01'
}
function reportForm(mod=page){
 const m=reportMods[mod]?mod:0,first=firstDate(),end=monthEnd(month)
 const presets=[['mes','Mês da tela ('+fmt(month)+')',month+'-01',end<today()?end:today()],['atual','Mês atual',now()+'-01',today()],['3m','Últimos 3 meses',shift(now()+'-01',-2),today()],['ano','Este ano',now().slice(0,4)+'-01-01',today()],['tudo','Desde o primeiro dia',first,today()]]
 const def=m===0?'tudo':'mes'
 const p0=presets.find(p=>p[0]===def)
 modal('PDF · '+reportMods[m].title,`<section class="grid">
 ${select('preset','Período',[...presets.map(p=>[p[0],p[1]]),['livre','Escolher datas']],def)}
 ${field('from','De',p0[2],'date','required')}${field('to','Até',p0[3],'date','required')}
 ${m===0?'':select('mod','Relatório de',Object.entries(reportMods).map(([k,v])=>[k,v.title]),String(m))}</section>
 <p class="note">O PDF é gerado aqui no aparelho, com resumo, gráficos e todos os lançamentos do período, divididos por módulo.</p>`,
 async v=>{
   check(v.from<=v.to,'A data inicial deve ser antes da final.')
   const k=+(v.mod??m),btnS=dlg.querySelector('button.primary');btnS.textContent='Gerando PDF…'
   const spec=reportSpec(v.from,v.to,k),blob=await buildPdf(spec)
   const name=`${k===0?'relatorio-geral':'relatorio-'+reportMods[k].title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/-+$/,'')}_${v.from}_a_${v.to}.pdf`
   const url=downloadPdf(blob,name)
   dlg.close();toast('PDF gerado: '+name,'alert-green',8000)
   const st=$('[role=status]');st.innerHTML=`PDF gerado. <a href="${url}" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">Abrir o PDF</a>`
 },v=>{
   const pr=presets.find(p=>p[0]===v.preset)
   const f=$('[name=from]'),t=$('[name=to]')
   if(pr&&f.dataset.preset!==v.preset){f.value=pr[2];t.value=pr[3]}
   f.dataset.preset=v.preset
   for(const el of [f,t])el.parentElement.hidden=v.preset!=='livre'
   return `<p>Período: <b>${date(f.value)}</b> a <b>${date(t.value)}</b></p>`
 },'Gerar PDF')
}
function reportSpec(from,to,mod){
 const inP=d=>d>=from&&d<=to
 const R=everything.filter(x=>!x.deleted&&inP(x.due))
 const sel=reportMods[mod]?.f?R.filter(reportMods[mod].f):R
 const exp=sel.filter(out),inc=sel.filter(income)
 const payIn=new Set(R.map(r=>r.id))
 const rowById=new Map(everything.map(r=>[r.id,r]))
 const pays=db.payments.filter(p=>!p.voided&&inP(p.date)&&rowById.get(p.row)&&(!reportMods[mod]?.f||reportMods[mod].f(rowById.get(p.row))))
 const paidExp=sum(pays.filter(p=>!rowById.get(p.row).income),'value'),paidInc=sum(pays.filter(p=>rowById.get(p.row).income),'value')
 const months=[];for(let m=from.slice(0,7);m<=to.slice(0,7)&&months.length<120;m=shift(m+'-01',1).slice(0,7))months.push(m)
 const monthly=months.map(m=>{const a=sel.filter(x=>x.due.startsWith(m));return [fmt(m,true)+(months.length>12||from.slice(0,4)!==to.slice(0,4)?'/'+m.slice(2,4):''),sum(a.filter(income),total),sum(a.filter(out),total)]})
 const typeMap=new Map();for(const x of exp){const k=x.t.sub||legacy[x.t.category]||x.t.category;typeMap.set(k,(typeMap.get(k)||0)+total(x))}
 const types=[...typeMap].filter(x=>x[1]).sort((a,b)=>b[1]-a[1])
 const fees=sum(sel,x=>x.feesPaid+x.extraPaid)
 const cols=[{t:'Vencimento',w:62},{t:'Descrição',w:170},{t:'Tipo',w:110},{t:'Valor',w:70,r:1},{t:'Pago',w:66,r:1},{t:'Situação',w:58}]
 const line=x=>({cells:[date(x.due),x.t.name+(x.t.count>1?` ${x.i}/${x.t.count}`:''),x.t.sub||legacy[x.t.category]||x.t.category,money(total(x)),money(x.paid),x.overdue?'Vencida':x.status],colors:[null,null,null,null,null,x.overdue?'red':!x.left?'green':null]})
 const block=(title,list)=>({title,sub:`${list.length} lançamentos · ${money(sum(list,total))}`,cols,rows:[...list.sort((a,b)=>a.due.localeCompare(b.due)).map(line),{strong:1,cells:['','Total','',money(sum(list,total)),money(sum(list,'paid')),'']}],empty:'Nenhum lançamento no período.'})
 const top=[...exp].sort((a,b)=>total(b)-total(a)).slice(0,15)
 const topSec={title:'Maiores gastos do período',sub:'15 maiores lançamentos',cols,rows:top.map(line),empty:'Nenhuma despesa no período.'}
 const period=`${date(from)} a ${date(to)}`
 const spec={title:(mod===0?'Relatório geral':'Relatório · '+reportMods[mod].title),subtitle:`Período ${period} · emitido em ${new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}`,money,footer:`Eu e Meu Financeiro · ${period}`,notes:[],sections:[]}
 const lendsAll=(db.lends||[]).filter(l=>!l.deleted).map(l=>lendStatus(l,db.lendPays||[]))
 const lendSection=()=>{
   const people=(db.people||[]).filter(p=>!p.deleted)
   const rows=[];for(const p of people){const ls=lendsAll.filter(st=>st.lend.person===p.id);if(!ls.length)continue
     for(const st of ls)rows.push({cells:[codeTxt(p)+' '+p.name,date(st.lend.date),money(st.lend.value),lendMode(st.lend),money(st.received),money(st.left),st.status],colors:[null,null,null,null,null,st.lateCount?'red':null,st.lateCount?'red':st.done?'green':null]})}
   for(const st of lendsAll.filter(st=>!people.some(p=>p.id===st.lend.person)))rows.push({cells:[st.lend.name,date(st.lend.date),money(st.lend.value),lendMode(st.lend),money(st.received),money(st.left),st.status]})
   rows.push({strong:1,cells:['Total','',money(sum(lendsAll,st=>st.lend.value)),'',money(sum(lendsAll,'received')),money(sum(lendsAll,'left')),'']})
   const due=lendsAll.flatMap(st=>st.parcels.filter(p=>inP(p.due)).map(p=>({st,p}))).sort((a,b)=>a.p.due.localeCompare(b.p.due))
   const got=(db.lendPays||[]).filter(p=>!p.voided&&inP(p.date))
   return [{title:'Emprestei · crédito a receber de terceiros',sub:'posição de hoje',notes:['Não entra no saldo nem no ponto de equilíbrio: é crédito com risco de não pagamento.'],cols:[{t:'Cadastro',w:150},{t:'Data',w:56},{t:'Emprestado',w:66,r:1},{t:'Condição',w:100},{t:'Recebido',w:62,r:1},{t:'Falta',w:62,r:1},{t:'Situação',w:58}],rows:lendsAll.length?rows:[],empty:'Nenhum empréstimo a terceiros.'},
     {title:'Parcelas de terceiros que vencem no período',sub:`${due.length} parcelas · recebido no período ${money(sum(got,'value'))}`,cols:[{t:'Vencimento',w:62},{t:'Cadastro',w:200},{t:'Parcela',w:50},{t:'Valor',w:70,r:1},{t:'Falta',w:70,r:1},{t:'Situação',w:70}],rows:due.map(({st,p})=>({cells:[date(p.due),(personOf(st.lend)?codeTxt(personOf(st.lend))+' ':'')+st.lend.name,p.i+'/'+st.lend.count,money(p.value),money(p.left),p.status],colors:[null,null,null,null,null,p.late?'red':!p.left?'green':null]})),empty:'Nenhuma parcela de terceiros no período.'}]
 }
 const feeSection=()=>{
   const list=sel.filter(x=>x.feesPaid+x.extraPaid>0||(!x.left&&x.interest&&x.t.category==='Financiamentos')).sort((a,b)=>(b.feesPaid+b.extraPaid)-(a.feesPaid+a.extraPaid))
   return {title:'Juros e multas pagos',sub:money(sum(list,x=>x.feesPaid+x.extraPaid))+' em atraso/pago a mais',cols:[{t:'Vencimento',w:62},{t:'Descrição',w:180},{t:'Tipo',w:110},{t:'Multa/mora',w:72,r:1},{t:'Pago a mais',w:72,r:1},{t:'Juros contrato',w:72,r:1}],rows:list.map(x=>({cells:[date(x.due),x.t.name+(x.t.count>1?` ${x.i}/${x.t.count}`:''),x.t.sub||x.t.category,money(x.feesPaid),money(x.extraPaid),money(x.left?0:x.interest)]})),empty:'Nenhum juro ou multa no período.'}
 }
 const accSection=()=>{
   const b=balances(db,everything,to.slice(0,7))
   const tx=(db.transactions||[]).filter(t=>inP(t.date))
   return [{title:'Contas bancárias',sub:'saldos no fim do período',cols:[{t:'Conta',w:160},{t:'Saldo inicial',w:80,r:1},{t:'Entradas no mês',w:80,r:1},{t:'Saídas no mês',w:80,r:1},{t:'Saldo no sistema',w:85,r:1},{t:'Extrato',w:80,r:1}],rows:b.map(x=>({cells:[x.account.name,money(x.opening),money(x.in),money(x.out),money(x.system),x.statement===null?'—':money(x.statement)],colors:[null,null,null,null,null,x.diff?'red':'green']})),empty:'Nenhuma conta cadastrada.'},
     {title:'Movimentos de extrato importados',sub:`${tx.length} movimentos`,cols:[{t:'Data',w:60},{t:'Conta',w:100},{t:'Descrição',w:200},{t:'Valor',w:80,r:1},{t:'Tratamento',w:100}],rows:tx.sort((a,b)=>a.date.localeCompare(b.date)).map(t=>({cells:[date(t.date),db.accounts.find(a=>a.id===t.account)?.name||'',t.memo,money(t.amount),t.kind],colors:[null,null,null,t.amount<0?'red':'green',null]})),empty:'Nenhum extrato importado no período.'}]
 }
 if(mod===0){
   const e=sum(R.filter(out),total),i=sum(R.filter(income),total)
   spec.summary=[['Entradas previstas',money(i),'green'],['Entradas recebidas',money(paidInc),'green'],['Despesas do período',money(e),'red'],['Despesas pagas',money(paidExp),''],['Saldo (entradas - despesas)',money(i-e),i-e<0?'red':'accent'],['Em aberto (a pagar)',money(sum(R.filter(out),'left')),'gold'],['Juros e multas pagos',money(fees),'red'],['Ponto de equilíbrio',i?Math.round(100*e/i)+'% usado':'sem entradas',i&&e<=i?'accent':'red'],['Crédito a receber (Emprestei)',money(sum(lendsAll,'left')),'gold']]
   spec.notes.push('Valores por data de vencimento, com baixas e encargos. Entradas e despesas pagas contam pela data do pagamento. O Emprestei não entra no saldo.')
   spec.monthly=monthly;spec.types=types
   spec.sections.push(topSec)
   spec.sections.push({h1:'Lançamentos por módulo',page:1})
   for(const k of [3,2,5,13,4,6,7]){const list=R.filter(reportMods[k].f);spec.sections.push(block(reportMods[k].title,list))}
   const others=R.filter(out).filter(x=>!['Despesas Pessoais','Despesas de Casa'].includes(areaOfEntry(x.t)))
   if(others.length)spec.sections.push(block('Outras despesas',others))
   spec.sections.push({h1:'Juros, terceiros e contas',page:1},feeSection(),...lendSection(),...accSection())
 }else if(mod===12){
   spec.summary=[['Crédito a receber',money(sum(lendsAll,'left')),'gold'],['Em atraso',money(sum(lendsAll,'late')),'red'],['Recebido (total)',money(sum(lendsAll,'received')),'green'],['Emprestado (total)',money(sum(lendsAll,st=>st.lend.value)),''],['Juros combinados',money(sum(lendsAll,'interest')),''],['Cadastros',String((db.people||[]).filter(p=>!p.deleted).length),'']]
   spec.sections.push(...lendSection())
 }else if(mod===11){
   spec.summary=[['Multa e mora',money(sum(sel,'feesPaid')),'red'],['Pago a mais',money(sum(sel,'extraPaid')),'red'],['Juros de contrato quitados',money(sum(sel.filter(x=>!x.left),'interest')),'gold']]
   spec.sections.push(feeSection())
 }else if(mod===10){
   spec.sections.push(...accSection())
 }else{
   const income7=mod===7
   spec.summary=income7?[['Entradas previstas',money(sum(inc,total)),'green'],['Recebido',money(paidInc),'green'],['Falta receber',money(sum(inc,'left')),'gold']]
     :[['Total do período',money(sum(exp,total)),'red'],['Pago no período',money(paidExp),''],['Em aberto',money(sum(exp,'left')),'gold'],['Vencidas',String(exp.filter(x=>x.overdue).length),'red'],['Lançamentos',String(exp.length),''],['Juros e multas pagos',money(fees),'red']]
   spec.monthly=monthly
   if(!income7){spec.types=types;spec.sections.push(topSec)}
   else{const tm=new Map();for(const x of inc){const k=x.t.sub||x.t.category;tm.set(k,(tm.get(k)||0)+total(x))};spec.types=[...tm].sort((a,b)=>b[1]-a[1]);spec.typesTitle='Entradas por tipo'}
   spec.sections.push(block('Lançamentos · '+reportMods[mod].title,sel))
 }
 return spec
}

// ---------- Máscara de moeda (R$): 1500 -> 1.500,00 ----------
function moneyFormat(raw,neg,final){
 let v=String(raw||'').replace(/[^\d.,-]/g,'')
 const minus=neg&&v.trim().startsWith('-')
 v=v.replace(/-/g,'')
 if(!v.includes(',')){
   // Ponto digitado: espera para saber se é milhar (3 dígitos depois) ou decimal (1 ou 2 dígitos ao sair do campo).
   if(!final&&/\.\d{0,2}$/.test(v))return (minus?'-':'')+v
   if(final&&/\.\d{1,2}$/.test(v))v=v.replace(/\.(\d{1,2})$/,',$1')
 }
 let [i,d]=v.split(',')
 i=(i||'').replace(/\D/g,'').replace(/^0+(?=\d)/,'')
 d=d===undefined?undefined:d.replace(/\D/g,'').slice(0,2)
 if(!i&&d===undefined)return minus?'-':''
 if(final){d=(d||'').padEnd(2,'0');i=i||'0'}
 return (minus?'-':'')+(i?i.replace(/\B(?=(\d{3})+(?!\d))/g,'.'):'0')+(d!==undefined?','+d:'')
}
function moneyMask(f){
 for(const lb of f.querySelectorAll('label')){
   const el=lb.querySelector('input[type=text]')
   if(!el||el.dataset.money)continue
   const txt=lb.firstChild?.textContent||''
   if(!/R\$/.test(txt)||/%/.test(txt))continue
   el.dataset.money='1';el.setAttribute('inputmode','decimal');el.autocomplete='off'
   const neg=/saldo/i.test(txt)
   if(el.value)el.value=moneyFormat(el.value,neg,true)
   el.addEventListener('input',()=>{const nv=moneyFormat(el.value,neg,false);if(nv!==el.value){el.value=nv;try{el.setSelectionRange(nv.length,nv.length)}catch{}}})
   el.addEventListener('blur',()=>{const nv=moneyFormat(el.value,neg,true);if(nv!==el.value&&el.value){el.value=nv;f.dispatchEvent(new Event('input'))}})
 }
}

// ---------- Formulário por tipo: cada tipo mostra só o que precisa ----------
const purchaseSubs=['Supermercado','Hortifrúti e feira','Açougue e peixaria','Padaria','Itens do dia a dia (limpeza e higiene)','Água mineral e galão','Manutenção e reparos','Móveis e eletrodomésticos','Utensílios, cama, mesa e banho','Decoração e jardinagem','Animais de estimação','Despesas gerais da casa','Compras avulsas','Farmácia e medicamentos','Consultas, exames e dentista','Cuidados pessoais e beleza','Vestuário e calçados','Restaurantes e lanches','Delivery de comida','Combustível','Transporte por aplicativo','Transporte público','Estacionamento e pedágio','Manutenção do veículo','Livros e papelaria','Lazer e passeios','Viagens e hospedagem','Presentes e doações','Serviços profissionais']
const taxSubs=['IPTU e taxas do imóvel','IPVA, seguro e licenciamento','Impostos e taxas']
const payrollSubs=['Previdência (INSS)','Imposto de renda retido','Vale-alimentação e refeição','Descontos em folha']
function profileOf(sub){
 if(sub==='Cartão de crédito')return 'fatura'
 if(special[sub]==='Financiamentos')return 'fin'
 if(sub==='Consórcios')return 'consorcio'
 if(sub==='Cartão de débito')return 'debito'
 if(payrollSubs.includes(sub))return 'folha'
 if(taxSubs.includes(sub))return 'imposto'
 if(purchaseSubs.includes(sub))return 'compra'
 if(variableSubs.includes(sub)||fixedSubs.includes(sub)||['Educação e cursos','Tarifas e encargos bancários'].includes(sub))return 'conta'
 return 'geral'
}
// ordem dos campos e rótulos de cada perfil
const profiles={
 fatura:{order:['billCard','party','value','repeat','months','due','count','per','mode','rate','fine','daily'],labels:{party:'Banco / emissor do cartão',due:'Vencimento da fatura',value:'Valor da fatura R$',count:'Parcelas (se parcelou a fatura)'}},
 conta:{order:['name','party','value','repeat','months','due','issued','card','fine','daily'],labels:{party:'Empresa / credor',due:'Vencimento',issued:'Emissão da conta',card:'Paga no cartão de crédito? (débito automático no cartão)'}},
 compra:{order:['name','party','value','card','issued','count','per','due'],labels:{party:'Estabelecimento',issued:'Data da compra',count:'Parcelas (1 = à vista)',due:'Vencimento (boleto ou carnê)'}},
 debito:{order:['name','party','value','issued'],labels:{party:'Estabelecimento',issued:'Data da compra'}},
 imposto:{order:['name','party','value','per','count','issued','due','fine','daily'],labels:{party:'Órgão (prefeitura, Detran…)',issued:'Emissão da guia',due:'Vencimento (1ª parcela ou cota única)',count:'Parcelas (1 = cota única)'}},
 folha:{order:['name','value','due'],labels:{due:'Data do desconto'}},
 consorcio:{order:['name','party','value','count','issued','due','group','quota','bid','awarded','mode','rate','fine','daily'],labels:{group:'Grupo do consórcio',party:'Administradora',value:'Valor da parcela / carta R$',issued:'Data da adesão',due:'Vencimento da 1ª parcela'}},
 geral:null,fin:null
}
const baseLabels={name:'Descrição',party:'Credor / estabelecimento',due:'Primeiro vencimento',issued:'Emissão / compra',count:'Parcelas / meses',card:'Pagar no cartão de crédito? (entra na fatura)',value:'Valor R$'}
const dueFor=(card,m)=>{const last=+monthEnd(m).slice(8);return `${m}-${String(Math.min(card.day,last)).padStart(2,'0')}`}
function setVal(name,val){const el=$(`[name=${name}]`);if(el&&el.value!==val){el.value=val}}
function applyProfile(v){
 const subEl=$('[name=sub]');if(!subEl||!$('[name=area]'))return
 const sub=subEl.value,kind=profileOf(sub),prof=profiles[kind]
 const grid=dlg.querySelector('section.grid'),lab=k=>$(`[name=${k}]`)?.closest('label')
 for(const [k,t] of Object.entries(baseLabels)){const l=lab(k);if(l&&l.firstChild?.nodeType===3&&!(kind==='fin'&&['value','count'].includes(k)))l.firstChild.textContent=t}
 for(const el of dlg.querySelectorAll('label.by-profile')){el.classList.remove('by-profile');el.hidden=false}
 dlg.dataset.profile=kind
 // descrição vem com o nome do tipo, se você não digitar outra
 const nm=$('[name=name]')
 if(nm&&kind!=='fatura'&&sub&&(!nm.value.trim()||nm.dataset.auto)){nm.value=sub.toLocaleUpperCase('pt-BR');nm.dataset.auto='1'}
 if(nm&&!nm.dataset.watch){nm.dataset.watch=1;nm.addEventListener('input',()=>{delete nm.dataset.auto})}
 if(kind==='fin'){for(const [k,t] of [['issued','Data do contrato'],['party','Banco / financeira']]){const l=lab(k);if(l?.firstChild?.nodeType===3)l.firstChild.textContent=t}}
 if(kind==='fin'){const l=lab('card');if(l){l.hidden=true;l.classList.add('by-profile')};setVal('card','')}
 if(!prof)return
 // reordena logo depois do Tipo e esconde o que o tipo não usa
 let anchor=subEl.closest('label')
 for(const k of prof.order){const l=lab(k);if(l){if(anchor.nextElementSibling!==l)anchor.after(l);anchor=l}}
 const keep=new Set([...prof.order,'area','sub','category'])
 for(const l of grid.querySelectorAll(':scope > label')){const c=l.querySelector('[name]');if(c&&!keep.has(c.name)){l.hidden=true;l.classList.add('by-profile')}}
 for(const [k,t] of Object.entries(prof.labels||{})){const l=lab(k);if(l?.firstChild?.nodeType===3)l.firstChild.textContent=t}
 const rep=$('[name=repeat]')?.value,due=$('[name=due]'),iss=$('[name=issued]')
 // valores dos campos escondidos
 if(!keep.has('count'))setVal('count','1')
 if(!keep.has('repeat'))setVal('repeat','')
 if(!keep.has('card'))setVal('card','')
 if(!keep.has('mode')){setVal('mode',modes[0])}
 if(!keep.has('fine'))setVal('fine','0')
 if(!keep.has('daily'))setVal('daily','0')
 const cnt=+($('[name=count]')?.value||1)
 if(keep.has('per')&&cnt<=1){const l=lab('per');if(l){l.hidden=true;l.classList.add('by-profile')}}
 if(kind==='fatura'){
   setVal('per','total');setVal('card','')
   const bc=$('[name=billCard]'),c=db.cards.find(x=>x.id===bc?.value)
   if(c){
     const party=$('[name=party]');if(party&&(!party.value||party.dataset.auto)){party.value=(c.bank||c.name).toLocaleUpperCase('pt-BR');party.dataset.auto='1'}
     if(due&&(!due.dataset.manual||due.dataset.card!==c.id)){due.value=dueFor(c,month);due.dataset.card=c.id;delete due.dataset.manual}
   }
   if(due&&!due.dataset.watch){due.dataset.watch=1;due.addEventListener('input',()=>{due.dataset.manual=1})}
   if(iss&&due)iss.value=due.value
 }
 // conta que repete todo mês: não precisa de emissão
 if(kind==='conta'&&rep){const l=lab('issued');if(l){l.hidden=true;l.classList.add('by-profile')}}
 if(['conta','folha'].includes(kind)&&iss&&due&&(rep||!keep.has('issued')||kind==='folha'))iss.value=due.value
 if(kind==='debito'&&iss&&due)due.value=iss.value
 if(kind==='compra'&&due&&iss){
   const cardOn=!!$('[name=card]')?.value
   if(cardOn||cnt<=1){const l=lab('due');if(l){l.hidden=true;l.classList.add('by-profile')}}
   if(!cardOn&&cnt<=1)due.value=iss.value
 }
}

// ---------- Ao atualizar a página: volta para a mesma tela e o mesmo formulário ----------
const viewKey=key+'.view',draftKey=key+'.draft'
const reopenable=/^(new|edit|pay|income|card|cardedit|account|lend|lendedit|lendpay|personedit|report|ofx|buy|scan|salary)/
function saveView(){try{sessionStorage.setItem(viewKey,JSON.stringify({page,month,filter,days,y:window.scrollY}))}catch{}}
function draftStart(f){
 const act=lastAction;lastAction=''
 try{sessionStorage.removeItem(draftKey)}catch{}
 if(!act||!reopenable.test(act))return
 const store=()=>{try{sessionStorage.setItem(draftKey,JSON.stringify({act,page,values:Object.fromEntries([...f.elements].filter(e=>e.name&&e.type!=='file'&&e.type!=='password').map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]))}))}catch{}}
 store();f.addEventListener('input',store);f.addEventListener('change',store)
}
dlg.addEventListener('close',()=>{try{sessionStorage.removeItem(draftKey)}catch{}})
function restoreDraft(){
 let d;try{d=JSON.parse(sessionStorage.getItem(draftKey)||'null')}catch{}
 if(!d?.act)return
 const fake={dataset:{a:d.act},getAttribute:()=>null}
 document.onclick({target:{closest:()=>fake}})
 setTimeout(()=>{
   const f=dlg.open&&dlg.querySelector('form');if(!f)return
   for(const el of [...f.elements]){
     if(!el.name||!(el.name in d.values)||el.type==='file')continue
     const v=d.values[el.name]
     if(el.type==='checkbox'){if(el.checked!==v)el.checked=v}
     else if(el.value!==v){el.value=v;if(el.tagName==='SELECT'){el.dispatchEvent(new Event('change',{bubbles:true}))}}
     f.dispatchEvent(new Event('input'))
   }
   // segunda passada: campos que só aparecem depois de escolher grupo/tipo
   for(const el of [...f.elements]){const v=d.values[el.name];if(!(el.name in d.values)||el.type==='checkbox'||el.type==='file'||el.value===v)continue;if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===v))continue;el.value=v}
   f.dispatchEvent(new Event('input'))
   toast('Voltamos para onde você estava, com o que já tinha preenchido.','',4000)
 },60)
}
// inicialização (no fim do arquivo, para todas as telas já estarem prontas)
{
 let restored=false
 try{
   const v=JSON.parse(sessionStorage.getItem(viewKey)||'null')
   if(v&&Number.isInteger(v.page)&&v.page>=0&&v.page<=13&&page===startPage){page=v.page;if(/^\d{4}-\d{2}$/.test(v.month))month=v.month;if(v.filter&&typeof v.filter==='object')filter=v.filter;if(v.days)days=v.days;restored=true;var scrollY0=v.y||0}
 }catch{}
 render()
 if(restored&&scrollY0)setTimeout(()=>window.scrollTo(0,scrollY0),50)
 try{const copy=structuredClone(db);if(!invalidLocal&&upperAll(copy))save(copy,'Ajuste automático: maiúsculas e cadastros',copy.id)}catch(e){console.warn(e)}
 if(drive.hosted())sync()
 restoreDraft()
 addEventListener('pagehide',saveView);addEventListener('scroll',()=>{clearTimeout(window.__sv);window.__sv=setTimeout(saveView,300)},{passive:true})
}
