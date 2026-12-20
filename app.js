import {categories as cats,incomes,modes,uid,check,number,money,date,today,shift,invoice,schedule,settle,empty,sum,rows} from './financeEngine.js'
import * as drive from './driveSync.js?v=2'
import {synchronizer,hasRecords} from './autoSync.js'
const $=s=>document.querySelector(s),main=$('main'),dlg=$('dialog')
const key='eemf.v1',now=()=>today().slice(0,7),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
let db=empty(),all=[],month=now(),page=0,days=7,filter={},snapshot=null,googleReady=false
let syncLabel='Somente neste dispositivo · Conectar ao Drive',invalidLocal=false
const bindingKey=key+'.driveFile'
let restoring=false,resumeBlocked=false,manualLogin=false
try{
 const view=drive.finishResume()
 if(view){
   if(Number.isInteger(view.page)&&view.page>=0&&view.page<=8)page=view.page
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
 return automatic.run()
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
const titles=['Resumo do mês','Despesas a pagar','Despesas pessoais','Despesas de casa','Consórcios','Financiamentos','Cartões de crédito','Valores a receber','Dados e Google Drive']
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
'M6 18L18 6M6 6h12v12','M18 6L6 18M6 18h12V6','M4 6h16v15H4zM8 3v5m8-5v5M4 11h16',
'M5 16l5-6 4 3 6-8M15 5h5v5']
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
 <div><b>${esc(x.t.name)} ${x.t.count>1?`· ${x.i}/${x.t.count}`:''}</b><small>${x.t.category} ${esc(x.t.party)}</small></div>
 <div>${date(x.due)}<small class="${x.overdue?'red':''}">${x.status}${x.overdue&&x.paid?' em atraso':''}</small></div>
 <div><b>${money(x.left||x.paid)}</b><small>${x.left?'Em aberto':'Liquidado'}</small></div>
 ${btn('pay:'+x.id,x.left?(x.income?'Receber':'Pagar'):'Detalhes','soft')}</div>`).join('')}</div>`:emptyMsg('Nenhum lançamento neste período.')
}
function dashboard(){
 const a=monthly(),exp=a.filter(out),inc=a.filter(income),pay=sum(exp,total),receive=sum(inc,total)
 const months=Array.from({length:6},(_,i)=>shift(month+'-01',i-5).slice(0,7))
 const receipts=db.payments.filter(p=>months.includes(p.date.slice(0,7))&&all.some(x=>x.id===p.row&&x.income))
 const loans=exp.filter(x=>modes.slice(1,4).includes(x.t.mode))
 const weight=sum(loans,'principal')
 const rate=weight?(sum(loans,x=>x.principal*x.t.rate)/weight/10000).toLocaleString('pt-BR',{maximumFractionDigits:4})+'% a.m.':'—'
 const d=today(),alerts=all.filter(x=>!x.income&&x.left&&(Date.parse(x.due)-Date.parse(d))<=days*86400000)
 const groups=[alerts.filter(x=>x.overdue),alerts.filter(x=>x.due===d),alerts.filter(x=>x.due>d)]
 let bars=months.map(m=>[sum(monthly(m).filter(income),total),sum(monthly(m).filter(out),total)])
 let max=Math.max(1,...bars.flat())
 let parts=cats.map(c=>[c,sum(exp.filter(x=>x.t.category===c),total)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1])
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
 <section class="charts"><article><h2>Despesas por categoria</h2><div class="pie"><div style="background:${pay?'conic-gradient('+gradient+')':'var(--line)'}"></div><section>${parts.map(([c,v],i)=>`<small><em style="background:${colors[i]}"></em>${c} <b>${money(v)}</b></small>`).join('')||'Sem despesas'}</section></div></article>
 <article><h2>Evolução mensal</h2><small><em></em>Entradas <em class="blue"></em>Despesas</small>
 <div class="bars">${bars.map(([a,b],i)=>`<div title="${money(a)} / ${money(b)}"><span style="height:${100*a/max}%"></span><span class="blue" style="height:${100*b/max}%"></span><small>${fmt(months[i],true)}</small></div>`).join('')}</div></article></section>`
}

const home=cats.slice(5,8)
function ledger(){
 let options=page===7?incomes:page===3?[cats[2],...home]:page===1?cats:[cats[page-1]]
 let subset=all.filter(x=>options.includes(x.t.category))
 let shown=subset.filter(x=>(filter.range==='Tudo'||x.due.startsWith(month))&&(!filter.category||x.t.category===filter.category)&&(!filter.status||x.status===filter.status||filter.status==='Vencida'&&x.overdue)&&(!filter.due||filter.due===x.due))
 let contracts=[...new Set(subset.map(x=>x.t))]
 return (page===3?`<header>${home.map(c=>btn('new:'+c,'+ '+c)).join('')}</header>`:'')+
 ([4,5].includes(page)?contracts.map(t=>{
 let a=subset.filter(x=>x.t===t),n=a.filter(x=>!x.left).length
 return `<article><h2>${esc(t.name)}</h2>${n} pagas · ${a.length-n} restantes · Saldo com encargos ${money(sum(a,'left'))}
 <p>${page===4?`Grupo ${esc(t.group)} · Cota ${esc(t.quota)} · Lance ${money(t.bid)} · ${t.awarded?'Contemplado':'Não contemplado'} ${btn('award:'+t.id,'Alterar situação')}`:`${rateLabel(t)} · Principal amortizado ${money(sum(a,x=>Math.max(0,x.principal-x.base)))} de ${money(t.value)}`}</p></article>`
 }).join(''):'')+`<article><header>${page===7?'Entradas previstas':'Despesas'} ${money(sum(shown,total))} · ${page===7?'Recebido':'Pago'} ${money(sum(shown,'paid'))} · Pendente ${money(sum(shown,'left'))}</header>
 <section class="filters">${select('range','Período',['Mês','Tudo'],filter.range)}${select('status','Situação',[['','Todas'],'Aberta','Vencida','Parcial',page===7?'Recebida':'Paga'],filter.status)}
 ${select('category','Categoria',[['','Todas'],...options],filter.category)}${field('due','Vencimento',filter.due,'date')}</section>${list(shown)}</article>`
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
function render(){
 all=rows(db)
 const scroll=$('nav')?.scrollLeft||0
 $('aside').innerHTML=`<h2><i>${icon(15)}</i>Eu e Meu<br>Financeiro</h2><nav>${titles.map((s,i)=>btn('page:'+i,icon(i)+s,page===i?'active':'')).join('')}</nav><small>● &nbsp; Base local · v${db.revision}</small>`
 $('nav').scrollLeft=scroll
 main.innerHTML=`<header class="top"><h1>${titles[page]}</h1><section>${page!==8?`<div class="month">${btn('prev','‹')}${btn('today',icon(14)+fmt(month))}${btn('next','›')}</div>`:''}${btn('theme',icon(11)+'<span>Tema</span>')}${btn(page===7?'income':'new',icon(9)+(page===7?'Nova entrada':'Novo lançamento'),'primary')}</section></header>`+
 (page===0?dashboard():page===6?cards():page===8?dataPage():ledger())
 const status=document.createElement('button')
 status.id='drive-state';status.dataset.a='page:8';status.textContent=syncLabel
 status.style.cssText='white-space:normal;overflow-wrap:anywhere;margin-bottom:12px;max-width:100%;font-size:12px'
 if(page!==8)main.querySelector('.top').after(status)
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
 f.onsubmit=e=>{e.preventDefault();try{onSave?.(read())}catch(err){fail(err)}}
 dlg.showModal()
 if(preview)f.oninput()
}
function add(collection,item,action){
 let data=structuredClone(db);data[collection].push(item);save(data,action,item.id)
}
function newCard(){
 modal('Novo cartão',`<section class="grid">${required('name','Nome')}${required('brand','Bandeira')}${amount('limit','Limite R$','')}${integer('close','Fechamento',20,31)}${integer('day','Vencimento',27,31)}</section>`,v=>add('cards',{...v,id:uid(),limit:number(v.limit),day:+v.day,close:+v.close},'Cartão cadastrado'))
}
function entry(cat,cardId,incoming=false){
 let start=month===now()?today():month+'-01'
 let id=uid()
 function build(v){
   const card=db.cards.find(c=>c.id===v.card),cc=v.category===cats[8]
   check(!cc||card,'Cadastre e selecione um cartão primeiro.')
   let t={id,category:v.category,name:v.name.trim(),party:v.party.trim(),issued:v.issued,due:cc?invoice(v.issued,card):v.due,card:cc?v.card:'',value:number(v.value),count:incoming?1:+v.count,mode:v.mode||modes[0],rate:incoming||v.mode===modes[0]?0:number(v.rate,v.mode===modes[4]?2:4),fine:incoming?0:number(v.fine,4),daily:incoming?0:number(v.daily,4)}
   if(t.category===cats[3])Object.assign(t,{group:v.group,quota:v.quota,bid:number(v.bid),awarded:!!v.awarded})
   return t
 }
 modal(incoming?'Nova entrada':'Novo lançamento',`<section class="grid">
 ${select('category','Categoria',incoming?incomes:cats,cat||(page>=2&&page<=5?cats[page-1]:cats[0]))}
 ${required('name','Descrição')}${field('party',incoming?'Pagador':'Credor')}${amount('value','Valor principal R$','')}
 ${field('issued','Emissão / compra',start,'date','required')}${field('due','Primeiro vencimento',start,'date','required')}
 ${incoming?'':`${select('card','Cartão · fatura automática',[['','Escolha'],...db.cards.map(c=>[c.id,c.name])],cardId)}
 ${integer('count','Parcelas',1,360)}${select('mode','Juros',modes,page===5?modes[3]:modes[0])}${amount('rate','Taxa mensal % ou total R$')}${amount('fine','Multa única %')}${amount('daily','Mora diária %')}
 ${field('group','Grupo')}${field('quota','Cota')}${amount('bid','Lance R$')}${field('awarded','Contemplado','sim','checkbox')}`}
 </section>`,v=>{
 let t=build(v),a=schedule(t,db.cards)
 if(t.card)check(sum(all.filter(x=>x.t.card===t.card),'base')+sum(a,'amount')<=db.cards.find(c=>c.id===t.card).limit,'Limite insuficiente.')
 if(db.entries.some(x=>['name','issued','due','value','category','card'].every(k=>x[k]===t[k]))&&!confirm('Lançamento semelhante já existe. Salvar outro?'))return
 month=t.due.slice(0,7)
 if(page>=2&&page<=6&&t.category!==cats[page-1]&&!(page===3&&home.includes(t.category))&&!(page===6&&t.card))page=1
 add('entries',t,'Lançamento criado')
 },v=>{
 let cc=v.category===cats[8]
 for(let k of ['group','quota','bid','awarded','card','due','rate']){
 let el=$('[name='+k+']')
 if(el)el.disabled=el.parentElement.hidden=k==='card'?!cc:k==='due'?cc:k==='rate'?v.mode===modes[0]:v.category!==cats[3]
 }
 if(cc&&!db.cards.length)return 'Cadastre primeiro um cartão na aba Cartões de crédito.'
 if(!v.value||!v.name)return 'Informe a descrição e o valor para ver a prévia.'
 let a=schedule(build(v),db.cards).map(x=>settle(x,[]))
 return `<p>Parcelas a partir de ${money(Math.min(...a.map(x=>x.amount)))} · Atraso ${money(sum(a,x=>x.fine+x.mora))} · Total hoje <b>${money(sum(a,'left'))}</b></p><details open><summary>Prévia das parcelas</summary>${a.map(x=>`<p>${x.i} · ${date(x.due)} · ${money(x.left)}<small>Amortização ${money(x.principal)} · Juros ${money(x.interest)} · Saldo principal ${money(x.balance)}</small></p>`).join('')}</details>`
 })
}

function pay(id){
 let x=all.find(x=>x.id===id),p=db.payments.filter(y=>y.row===id)
 modal(esc(x.t.name),`<p>${date(x.due)} · ${rateLabel(x.t)}</p>
 <p>Principal ${money(x.principal)} · Juros ${money(x.interest)} · Multa ${money(x.fine)} · Mora ${money(x.mora)}</p>
 ${p.map(y=>`<p>Baixa ${date(y.date)} · ${money(y.value)}</p>`).join('')}
 ${x.left?`<section class="grid">${field('date','Data da baixa',today(),'date',`min="${p.at(-1)?.date||x.t.issued}" max="${today()}" required`)}${amount('value','Valor R$',(x.left/100).toFixed(2).replace('.',','))}</section>`:''}`,
 x.left?v=>add('payments',{id:uid(),row:id,date:v.date,value:number(v.value)},x.income?'Recebimento':'Pagamento'):null,
 x.left?v=>'Saldo na data · '+money(settle(x,p,v.date).left):null,'Confirmar baixa')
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
document.onclick=async e=>{
 let button=e.target.closest('[data-a]')
 if(!button||busy)return
 let [a,k]=button.dataset.a.split(':')
 try{
 switch(a){
 case 'page':page=+k;filter={};window.scrollTo(0,0);break
 case 'theme':localStorage.theme=document.body.classList.toggle('dark')?'dark':'light';break
 case 'prev':case 'next':month=shift(month+'-01',a==='prev'?-1:1).slice(0,7);filter={};break
 case 'today':month=now();filter={};break
 case 'close':return dlg.close()
 case 'new':return entry(k|| (page===6?cats[8]:undefined))
 case 'income':return entry('',null,true)
 case 'buy':return entry(cats[8],k)
 case 'pay':return pay(k)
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
