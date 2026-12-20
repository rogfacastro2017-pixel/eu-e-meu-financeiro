// Conciliação bancária: sugestões para cada movimento do extrato, aplicação sem duplicidade
// e saldos por conta para o fechamento do mês.
import {uid,rows,settle,invoice,shift,modes,money,date as br,check} from './financeEngine.js?v=20261220r'
import {lendStatus} from './lends.js?v=20261220r'
import {classify,clean,areaOf,incomeSubs} from './catalog.js?v=20261220r'

const daysBetween=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))/86400000
const nowIso=()=>new Date().toISOString()
export const key=(account,x)=>account+'|'+(x.fitid||x.date+'|'+x.amount+'|'+x.memo)
export const closed=(db,month)=>db.closings.some(c=>c.month===month&&!c.reopened)
export function assertOpen(db,day,what='Este lançamento'){
 check(!closed(db,day.slice(0,7)),`${what} é de ${br(day).slice(3)}, mês já fechado. Reabra o mês em Fechamento do mês para alterar.`)
}

// Movimentos novos do arquivo (ignora os já importados nessa conta).
export function fresh(db,account,list){
 const seen=new Set(db.transactions.filter(t=>t.account===account).map(t=>key(account,t)))
 const out=[]
 for(const x of list){const k=key(account,x);if(seen.has(k))continue;seen.add(k);out.push(x)}
 return out
}
export function parcel(memo){
 const m=String(memo).match(/(?:PARC(?:ELA)?\.?\s*)?(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})\s*$/i)
 if(!m)return null
 const i=+m[1],n=+m[2]
 return i>=1&&n>=2&&i<=n&&n<=48?{i,n}:null
}

// Opções e sugestão para um movimento. all = rows(db) já calculado.
export function suggest(db,all,account,x){
 const acc=db.accounts.find(a=>a.id===account),credit=x.amount>0,value=Math.abs(x.amount)
 const live=all.filter(r=>!r.deleted)
 const opts=[],add=(v,l)=>opts.push([v,l])
 let pick='',hint=classify(x.memo,credit)
 if(acc.kind==='cartão'){
   if(credit){
     add('ignorar','Pagamento ou crédito da fatura (já tratado pelo extrato do banco)');add('pendente','Deixar pendente')
     return {opts,value:'ignorar',sub:''}
   }
   const p=parcel(x.memo)
   const same=live.filter(r=>r.t.card===acc.card&&(r.amount===value||looksRecurring(r,x,value)&&daysBetween(r.t.issued,x.date)<=8)&&(p?r.t.count===p.n:true)&&
     (daysBetween(r.t.issued,x.date)<=3||p&&r.i===p.i&&daysBetween(r.due,invoice(x.date,db.cards.find(c=>c.id===acc.card)))<=3||p&&r.i===p.i&&clean(r.t.name).slice(0,8).toUpperCase()===clean(x.memo).slice(0,8).toUpperCase()))
   const linked=new Set(db.transactions.filter(t=>t.entry).map(t=>t.entry+'|'+t.date+'|'+t.amount))
   for(const r of same)if(!linked.has(r.t.id+'|'+x.date+'|'+x.amount))add('existente:'+r.t.id,`Já lançada: ${r.t.name} ${r.t.count>1?r.i+'/'+r.t.count:''} (não duplicar)`)
   // Conta de casa ou pessoal (água, luz, escola…) paga com este cartão: dá baixa nela.
   const bills=live.filter(r=>!r.income&&!r.t.card&&r.left&&daysBetween(r.due,x.date)<=20&&(r.left===value||looksRecurring(r,x,value)||value>r.left&&value<=r.left*1.3&&sameName(r,x)))
   for(const r of bills)add('conciliar:'+r.id,`Conta do sistema paga neste cartão: ${r.t.name}${r.t.count>1?' '+r.i+'/'+r.t.count:''} · vence ${br(r.due)}${r.left!==value?' · '+feeLabel(r,value):''}`)
   const bill=billFor(db,all,acc.card,x.date)
   if(bill)add('parte:'+bill.t.id,`Detalhar a fatura de ${br(bill.t.due)} (dá baixa dentro da fatura, sem somar de novo)`)
   add('compra',p?`Nova compra parcelada ${p.i}/${p.n}`:'Nova compra no cartão')
   add('pendente','Deixar pendente');add('ignorar','Ignorar')
   const firstBill=opts.find(o=>o[0].startsWith('conciliar:'))
   pick=opts[0][0].startsWith('existente:')?opts[0][0]:firstBill&&bills.length===1?firstBill[0]:bill?'parte:'+bill.t.id:hint.kind==='despesa'?'compra':'pendente'
   return {opts,value:pick,sub:hint.sub&&areaOf(hint.sub)!=='Despesas a Pagar'?hint.sub:''}
 }
 // Transferência entre contas próprias: movimento oposto em outra conta, até 3 dias.
 const pair=db.transactions.find(t=>t.account!==account&&t.amount===-x.amount&&daysBetween(t.date,x.date)<=3&&!t.pair&&['pendente','transferência'].includes(t.kind))
 // Contas do sistema com o mesmo valor (evita lançar de novo o que já existe).
 const open=live.filter(r=>r.income===credit&&!r.t.card&&r.left&&daysBetween(r.due,x.date)<=20&&(r.left===value||looksRecurring(r,x,value)||!credit&&value>r.left&&value<=r.left*1.3&&sameName(r,x)))
   .sort((a,b)=>(a.left===value?0:1)-(b.left===value?0:1)||daysBetween(a.due,x.date)-daysBetween(b.due,x.date))
 const rowIncome=new Map(all.map(r=>[r.id,r.income]))
 const paid=db.payments.filter(p=>!p.voided&&!p.tx&&p.value===value&&rowIncome.get(p.row)===credit&&daysBetween(p.date,x.date)<=5)
 const slips=credit?(db.payrolls||[]).filter(p=>!p.deleted&&!p.tx&&p.net===value&&daysBetween(p.pay,x.date)<=10):[]
 const whole=!credit?live.filter(r=>r.t.sub==='Cartão de crédito'&&!r.t.card&&!r.income&&daysBetween(r.due,x.date)<=20&&billOpen(db,all,r)===value&&billOpen(db,all,r)!==r.left):[]
 for(const r of whole)add('faturatotal:'+r.t.id,`Pagar a fatura de ${br(r.due)} inteira (fatura + compras detalhadas)`)
 for(const p of slips)add('holerite:'+p.id,`Crédito do holerite ${p.ref.slice(5)}/${p.ref.slice(0,4)} (já lançado pelo PDF: só vincular)`)
 for(const r of open)add('conciliar:'+r.id,`Baixar conta do sistema: ${r.t.name}${r.t.count>1?' '+r.i+'/'+r.t.count:''} · vence ${br(r.due)}${r.left!==value?' · '+feeLabel(r,value):''}`)
 for(const p of paid){const r=all.find(y=>y.id===p.row);add('vincular:'+p.id,`Já registrada no sistema: ${r.t.name} em ${br(p.date)} (só vincular)`)}
 // Emprestei: devolução de quem pegou emprestado, ou saída do valor emprestado.
 const word=fold(x.memo)
 const lendsOpen=(db.lends||[]).filter(l=>!l.deleted).map(l=>lendStatus(l,db.lendPays||[])).filter(st=>credit?st.left>0:!st.lend.tx&&st.lend.value===value&&daysBetween(st.lend.date,x.date)<=7)
 const nameHit=st=>fold(st.lend.name).split(' ').some(w=>w.length>2&&word.includes(w))
 const backs=credit?lendsOpen.filter(st=>nameHit(st)||st.next?.left===value).sort((a,b)=>nameHit(b)-nameHit(a)):lendsOpen
 for(const st of backs)add((credit?'devolucao:':'emprestimo:')+st.lend.id,credit?`Emprestei · devolução de ${st.lend.name} (falta ${money(st.left)})`:`Emprestei · valor emprestado a ${st.lend.name} (não é despesa)`)
 if(credit)add('receita','Nova entrada')
 else add('despesa','Nova despesa')
 if(!credit)for(const c of db.cards)add('fatura:'+c.id,'Pagamento da fatura · '+c.name)
 for(const a of db.accounts)if(a.id!==account&&a.kind!=='cartão')add('transf:'+a.id,(credit?'Transferência recebida de ':'Transferência para ')+a.name)
 add('pendente','Deixar pendente');add('ignorar','Ignorar (não conta no saldo do sistema)')
 const lendPick=backs.length&&(!credit||nameHit(backs[0]))?(credit?'devolucao:':'emprestimo:')+backs[0].lend.id:''
 if(slips.length)pick='holerite:'+slips[0].id
 else if(lendPick&&!open.length)pick=lendPick
 else if(whole.length)pick='faturatotal:'+whole[0].t.id
 else if(pair)pick='transf:'+pair.account
 else if(open.length&&(open.length===1||open[0].left===value&&open[1].left!==value))pick='conciliar:'+open[0].id
 else if(paid.length===1)pick='vincular:'+paid[0].id
 else if(hint.kind==='fatura')pick=db.cards.length===1?'fatura:'+db.cards[0].id:'pendente'
 else if(hint.kind==='despesa'&&!credit)pick='despesa'
 else if(hint.kind==='receita'&&credit)pick='receita'
 else pick='pendente'
 return {opts,value:pick,sub:hint.sub||'',transfer:hint.transfer}
}

const entryBase=(x,extra)=>({id:uid(),name:clean(x.memo)||'Movimento do extrato',party:'',issued:x.date,due:x.date,card:'',count:1,mode:modes[0],rate:0,fine:0,daily:0,source:'extrato',...extra})

// Aplica as escolhas. data é uma cópia da base; items = [{x, choice, sub}].
export function apply(data,account,items,parsed){
 const acc=data.accounts.find(a=>a.id===account),at=nowIso(),log=[]
 let created=0,linked=0
 for(const {x,choice,sub} of items){
   assertOpen(data,x.date,'O movimento de '+money(Math.abs(x.amount)))
   const tx={id:uid(),account,fitid:x.fitid||'',date:x.date,amount:x.amount,memo:clean(x.memo)||'Movimento',kind:'pendente',updated:at}
   const value=Math.abs(x.amount),credit=x.amount>0
   const [action,ref]=choice.split(/:(.*)/s)
   const pay=(row,v)=>data.payments.push({id:uid(),row,date:x.date,value:v,account,tx:tx.id})
   if(action==='ignorar'||action==='pendente')tx.kind=action
   else if(action==='despesa'||action==='receita'){
     check(sub,'Escolha o tipo de '+(credit?'entrada':'gasto')+' para: '+tx.memo)
     const category=credit?Object.entries(incomeSubs).find(([,l])=>l.includes(sub))?.[0]:areaOf(sub)
     check(category,'Tipo inválido para: '+tx.memo)
     const t=entryBase(x,{category,sub,value})
     data.entries.push(t);pay(t.id+'/1',value)
     Object.assign(tx,{kind:action,entry:t.id,sub});created++
   }else if(action==='conciliar'){
     adjust(data,ref.split('/')[0],value,at)
     const r=rows(data).find(y=>y.id===ref);check(r,'Conta não encontrada para conciliar.')
     const before=data.payments.filter(p=>!p.voided&&p.row===ref&&p.date<=x.date)
     const due=settle(r,before,x.date).left
     const p={id:uid(),row:ref,date:x.date,value,account,tx:tx.id}
     if(value>due)p.extra=value-due
     data.payments.push(p);Object.assign(tx,{kind:'conciliado',row:ref});linked++
   }
   else if(action==='vincular'){
     const p=data.payments.find(p=>p.id===ref);check(p&&!p.tx,'Baixa já vinculada.')
     Object.assign(p,{account,tx:tx.id,updated:at});Object.assign(tx,{kind:'vinculado',payment:p.id});linked++
   }else if(action==='fatura'){
     const open=rows(data).filter(r=>!r.deleted&&r.t.card===ref&&r.left>0&&r.t.issued<=x.date&&!(r.due>x.date&&daysBetween(r.due,x.date)>45)).sort((a,b)=>a.due.localeCompare(b.due))
     let left=value
     for(const r of open){
       if(!left)break
       const before=data.payments.filter(p=>!p.voided&&p.row===r.id&&p.date<=x.date)
       if(data.payments.some(p=>!p.voided&&p.row===r.id&&p.date>x.date))continue
       const due=settle(r,before,x.date).left
       if(due<=0)continue
       const v=Math.min(left,due);pay(r.id,v);left-=v
     }
     // Contas de casa/pessoais pagas no cartão (conciliadas pelo extrato do cartão) já são despesa: a fatura só as quita.
     const cardAccs=new Set(data.accounts.filter(a=>a.kind==='cartão'&&a.card===ref).map(a=>a.id))
     for(const t of data.transactions.filter(t=>cardAccs.has(t.account)&&t.kind==='conciliado'&&t.row&&!t.covered&&t.date<=x.date).sort((a,b)=>a.date.localeCompare(b.date))){
       if(!left)break
       const v=Math.abs(t.amount);if(v>left)continue
       Object.assign(t,{covered:tx.id,updated:at});left-=v
     }
     if(left){
       const t=entryBase(x,{category:'Despesas Pessoais',sub:'Fatura de cartão não detalhada',value:left,name:'Fatura sem compras lançadas · '+(data.cards.find(c=>c.id===ref)?.name||'cartão')})
       data.entries.push(t);pay(t.id+'/1',left);tx.entry=t.id
     }
     Object.assign(tx,{kind:'fatura',card:ref});linked++
   }else if(action==='transf'){
     const other=data.transactions.find(t=>t.account===ref&&t.amount===-x.amount&&daysBetween(t.date,x.date)<=3&&!t.pair&&['pendente','transferência'].includes(t.kind))
     Object.assign(tx,{kind:'transferência',target:ref})
     if(other){Object.assign(other,{kind:'transferência',target:account,pair:tx.id,updated:at});tx.pair=other.id}
   }else if(action==='compra'){
     check(acc.kind==='cartão','Compra de cartão só em extrato de cartão.')
     check(sub,'Escolha o tipo de gasto para: '+tx.memo)
     const card=data.cards.find(c=>c.id===acc.card),p=parcel(x.memo)
     const issued=p?shift(x.date,-(p.i-1)):x.date
     const t=entryBase(x,{category:'Cartão de Crédito',card:card.id,sub,issued,due:invoice(issued,card),value:p?value*p.n:value,count:p?p.n:1,name:clean(x.memo.replace(/(?:PARC(?:ELA)?\.?\s*)?\d{1,2}\s*(?:\/|DE)\s*\d{1,2}\s*$/i,''))||'Compra no cartão'})
     data.entries.push(t);Object.assign(tx,{kind:'compra',entry:t.id,sub});created++
   }else if(action==='devolucao'){
     const l=(data.lends||[]).find(l=>l.id===ref);check(l&&!l.deleted,'Empréstimo não encontrado.')
     check(credit,'Devolução de empréstimo só em crédito.')
     data.lendPays.push({id:uid(),lend:ref,date:x.date,value,account,tx:tx.id,updated:at})
     Object.assign(tx,{kind:'devolução de empréstimo',lend:ref});linked++
   }else if(action==='emprestimo'){
     const l=(data.lends||[]).find(l=>l.id===ref);check(l&&!l.deleted,'Empréstimo não encontrado.')
     Object.assign(l,{tx:tx.id,account,updated:at})
     Object.assign(tx,{kind:'empréstimo concedido',lend:ref});linked++
   }else if(action==='parte'){
     check(acc.kind==='cartão','Detalhar fatura só com extrato de cartão.')
     check(sub,'Escolha o tipo de gasto para: '+tx.memo)
     const t=detailBill(data,ref,x,sub,value,at)
     Object.assign(tx,{kind:'parte',entry:t.id,sub,bill:ref});created++
   }else if(action==='faturatotal'){
     const r0=rows(data)
     for(const r of r0.filter(r=>!r.deleted&&r.left>0&&(r.t.id===ref||r.t.bill===ref)))pay(r.id,r.left)
     Object.assign(tx,{kind:'conciliado',entry:ref});linked++
   }else if(action==='holerite'){
     const p=data.payrolls.find(y=>y.id===ref);check(p&&!p.tx,'Holerite já vinculado.')
     linkPayroll(data,p,tx,account,at);linked++
   }else if(action==='existente'){adjust(data,ref,value,at);Object.assign(tx,{kind:'conciliado',entry:ref});linked++}
   else throw Error('Ação desconhecida: '+choice)
   data.transactions.push(tx);log.push(tx)
 }
 if(parsed&&parsed.balance!==null&&acc.kind!=='cartão'){
   if(acc.opening===undefined||acc.opening===null||acc.opening===''){
     const sumFile=parsed.transactions.reduce((s,x)=>s+x.amount,0)
     acc.opening=parsed.balance-sumFile
     acc.openingDate=parsed.start||parsed.transactions.map(x=>x.date).sort()[0]||parsed.balanceDate
     acc.updated=at
   }
   if(!data.statements.some(s=>s.account===account&&s.date===parsed.balanceDate&&s.balance===parsed.balance))
     data.statements.push({id:uid(),account,date:parsed.balanceDate,balance:parsed.balance})
 }
 return {log,created,linked}
}

// Classificar depois um movimento que ficou pendente.
export function classifyLater(data,txId,choice,sub){
 const i=data.transactions.findIndex(t=>t.id===txId),old=data.transactions[i]
 check(old&&old.kind==='pendente','Movimento já classificado.')
 data.transactions.splice(i,1)
 const r=apply(data,old.account,[{x:{fitid:old.fitid,date:old.date,amount:old.amount,memo:old.memo},choice,sub}])
 const now=data.transactions.at(-1),temp=now.id
 // Mantém o mesmo id e posição para a sincronização tratar como edição.
 data.transactions.pop();now.id=old.id
 for(const p of data.payments)if(p.tx===temp)p.tx=old.id
 for(const t of data.transactions)if(t.pair===temp)t.pair=old.id
 data.transactions.splice(i,0,now)
 return now
}

export const lastDay=m=>new Date(Date.parse(shift(m+'-01',1))-86400000).toISOString().slice(0,10)
export function balances(db,all,month){
 const last=lastDay(month)
 const income=new Map(all.map(r=>[r.id,r.income]))
 return db.accounts.filter(a=>a.kind!=='cartão').map(a=>{
   const from=a.openingDate||'0000-00-00'
   const faturas=new Set(db.transactions.filter(t=>t.kind==='fatura').map(t=>t.id))
   const pays=db.payments.filter(p=>!p.voided&&p.account===a.id&&p.date>=from&&!faturas.has(p.tx))
   const transf=db.transactions.filter(t=>t.account===a.id&&['transferência','fatura','empréstimo concedido','devolução de empréstimo'].includes(t.kind)&&t.date>=from)
   // Emprestei: o dinheiro sai e volta da conta, mas não é despesa nem receita.
   const lends=(db.lends||[]).filter(l=>!l.deleted&&!l.tx&&l.account===a.id&&l.date>=from).map(l=>({date:l.date,v:-l.value}))
   const backs=(db.lendPays||[]).filter(p=>!p.voided&&!p.tx&&p.account===a.id&&p.date>=from).map(p=>({date:p.date,v:p.value}))
   const signed=[...pays.map(p=>({date:p.date,v:income.get(p.row)?p.value:-p.value})),...transf.map(t=>({date:t.date,v:t.amount})),...lends,...backs]
   const upto=signed.filter(s=>s.date<=last).reduce((s,x)=>s+x.v,0)
   const inMonth=signed.filter(s=>s.date.startsWith(month))
   const st=db.statements.filter(s=>s.account===a.id&&s.date<=last).sort((x,y)=>x.date.localeCompare(y.date)).at(-1)
   const system=(a.opening||0)+upto
   return {account:a,opening:a.opening||0,openingDate:a.openingDate||'',in:inMonth.filter(s=>s.v>0).reduce((s,x)=>s+x.v,0),out:inMonth.filter(s=>s.v<0).reduce((s,x)=>s-x.v,0),system,statement:st?.balance??null,statementDate:st?.date||'',diff:st?st.balance-system:null,
     pending:db.transactions.filter(t=>t.account===a.id&&t.kind==='pendente'&&t.date<=last)}
 })
}

// ---------- Recorrências ----------
const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
const noise=/\b(PIX|ENVIADO|ENVIADA|RECEBIDO|RECEBIDA|TRANSF|TRANSFERENCIA|COMPRA|COMPRAS|CARTAO|CART|DEB|DEBITO|CRED|CREDITO|PAGTO|PGTO|PAGAMENTO|PAG|TED|DOC|BOLETO|AUTOMATICO|AUT|ELO|VISA|MASTERCARD|MASTER|PARC|PARCELA|NACIONAL|INTERNACIONAL|LTDA|ME|EIRELI|SA|DE|DA|DO|DOS|DAS|EM|NO|NA|E)\b/g
export function normalize(memo){
 return fold(memo).replace(/\d+/g,' ').replace(/[^A-Z ]/g,' ').replace(noise,' ').replace(/\s+/g,' ').trim().split(' ').filter(w=>w.length>1).slice(0,3).join(' ')
}
// Conta recorrente com valor estimado: aceita diferença de até 35% (luz, água) do mesmo tipo.
function looksRecurring(r,x,value){
 if(!r.t.recurrence||r.paid||r.t.count!==1)return false
 if(Math.abs(r.left-value)>Math.max(r.left*.35,3000))return false
 const n=normalize(x.memo)
 return n&&n===normalize(r.t.name)||!!r.t.sub&&classify(x.memo,x.amount>0).sub===r.t.sub
}
function adjust(data,entryId,value,at){
 const t=data.entries.find(e=>e.id===entryId)
 if(!t||!t.recurrence||t.count!==1||t.value===value)return
 if(data.payments.some(p=>!p.voided&&p.row===t.id+'/1'))return
 Object.assign(t,{value,estimate:false,updated:at})
}
const monthsBetween=(a,b)=>(+b.slice(0,4)-+a.slice(0,4))*12+(+b.slice(5,7)-+a.slice(5,7))
export function recurring(db,all,now=new Date().toISOString().slice(0,10)){
 const accounts=new Map(db.accounts.map(a=>[a.id,a]))
 const groups=new Map()
 for(const t of db.transactions){
   if(['transferência','fatura','ignorar'].includes(t.kind))continue
   const n=normalize(t.memo);if(!n)continue
   const k=(t.amount>0?'+':'-')+'|'+t.account+'|'+n
   if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)
 }
 const live=all.filter(r=>!r.deleted)
 const out=[]
 for(const [key,list] of groups){
   const byMonth=new Map()
   for(const t of list.sort((a,b)=>a.date.localeCompare(b.date))){const m=t.date.slice(0,7);byMonth.set(m,(byMonth.get(m)||[]).concat(t))}
   const months=[...byMonth.keys()]
   if(months.length<2)continue
   // Uma ocorrência por mês (a maior), para não confundir com compras avulsas no mesmo lugar.
   const occ=months.map(m=>byMonth.get(m).reduce((a,b)=>Math.abs(b.amount)>Math.abs(a.amount)?b:a))
   if([...byMonth.values()].some(v=>v.length>2))continue
   const values=occ.map(t=>Math.abs(t.amount)),min=Math.min(...values),max=Math.max(...values)
   if(max>min*1.8)continue
   const days=occ.map(t=>+t.date.slice(8)),spread=Math.max(...days)-Math.min(...days)
   if(spread>8)continue
   const last=months.at(-1)
   if(monthsBetween(last,now.slice(0,7))>2)continue
   const gaps=months.slice(1).map((m,i)=>monthsBetween(months[i],m))
   if(gaps.some(g=>g>2))continue
   const credit=occ[0].amount>0,acc=accounts.get(occ[0].account)
   const fixed=max<=min*1.03
   const recent=values.slice(-3)
   const value=fixed?values.at(-1):Math.round(recent.reduce((a,b)=>a+b,0)/recent.length)
   const day=Math.round(days.slice(-3).reduce((a,b)=>a+b,0)/Math.min(3,days.length))
   const linked=occ.map(t=>db.entries.find(e=>e.id===t.entry)).find(Boolean)
   const hint=classify(occ.at(-1).memo,credit)
   const sub=linked?.sub||(hint.kind==='despesa'||hint.kind==='receita'?hint.sub:'')
   let start=shift(last+'-01',1,day)
   while(start<now&&monthsBetween(start.slice(0,7),now.slice(0,7))>0)start=shift(start,1,day)
   const norm=normalize(occ.at(-1).memo)
   const existing=live.find(r=>r.income===credit&&r.left&&r.due>=shift(start,0,1)&&
     (r.t.recurrence===key||normalize(r.t.name)===norm||sub&&r.t.sub===sub&&Math.abs(r.amount-value)<=value*.25))
   out.push({key,credit,account:acc?.id,accountName:acc?.name||'',card:acc?.kind==='cartão'?acc.card:'',
     name:clean(linked?.name||occ.at(-1).memo),sub,value,fixed,day,start,months:months.length,
     occurrences:occ.map(t=>({date:t.date,amount:t.amount})),strong:months.length>=3,
     existing:existing?`${existing.t.name} · vence ${br(existing.due)}`:''})
 }
 return out.sort((a,b)=>Number(b.strong)-Number(a.strong)||b.value-a.value)
}
// Cria uma conta por mês (valor estimado quando varia), ligadas pelo mesmo grupo.
export function createRecurring(data,c,{name,sub,value,day,count}){
 check(name&&name.trim(),'Informe a descrição da recorrência.')
 check(Number.isSafeInteger(value)&&value>0,'Valor inválido em '+name)
 check(Number.isInteger(count)&&count>=1&&count<=1200,'Informe quantos meses lançar.')
 const category=c.credit?Object.entries(incomeSubs).find(([,l])=>l.includes(sub))?.[0]||'Outras receitas':c.card?'Cartão de Crédito':areaOf(sub)
 check(category,'Escolha o tipo de '+(c.credit?'entrada':'gasto')+' para '+name)
 const card=c.card&&data.cards.find(x=>x.id===c.card)
 const group=uid(),made=[]
 for(let i=0;i<count;i++){
   const issued=shift(c.start,i,day)
   const due=card?invoice(issued,card):issued
   const t={id:uid(),category,name:name.trim().slice(0,120),party:'',issued,due,card:card?card.id:'',value,count:1,mode:modes[0],rate:0,fine:0,daily:0,recurrence:group,estimate:!c.fixed}
   if(sub)t.sub=sub
   data.entries.push(t);made.push(t)
 }
 return made
}

function sameName(r,x){const n=normalize(x.memo);return !!n&&(normalize(r.t.name).includes(n.split(' ')[0])||n.includes(normalize(r.t.name).split(' ')[0]||'#'))||!!r.t.sub&&classify(x.memo,x.amount>0).sub===r.t.sub}
function feeLabel(r,value){return r.t.recurrence&&r.t.estimate?`previsto ${money(r.left)}, valor real ${money(value)}`:value>r.left?`pago com ${money(value-r.left)} de juros/multa`:`valor ${money(value)} (conta ${money(r.left)})`}

// Liga o crédito do extrato ao holerite: as baixas do holerite passam a contar nesta conta.
export function linkPayroll(data,p,tx,account,at){
 Object.assign(p,{tx:tx.id,account,updated:at})
 const ids=new Set(p.items.map(i=>i.entry+'/1'))
 for(const pay of data.payments)if(ids.has(pay.row)&&!pay.voided&&pay.account!==account)Object.assign(pay,{account,updated:at})
 Object.assign(tx,{kind:'holerite',payroll:p.id})
}

// ---------- Fatura do cartão lançada como conta, detalhada pelo OFX do cartão ----------
// Fatura em aberto (ou paga) do cartão que cobre a data da compra.
function billFor(db,all,card,dateStr){
 const c=db.cards.find(k=>k.id===card)
 const target=c?invoice(dateStr,c):dateStr
 const bills=all.filter(r=>!r.deleted&&r.t.sub==='Cartão de crédito'&&!r.t.card&&r.t.billCard===card&&r.t.value>0&&r.due>=dateStr&&daysBetween(r.due,dateStr)<=50)
   .sort((a,b)=>daysBetween(a.due,target)-daysBetween(b.due,target))
 return bills[0]||null
}
// Valor em aberto da fatura inteira: resto da fatura + itens detalhados.
export function billOpen(db,all,r){
 return r.left+all.filter(x=>!x.deleted&&x.t.bill===r.t.id).reduce((s,x)=>s+x.left,0)
}
// Cria o item detalhado e tira o valor de dentro da fatura (sem somar duas vezes).
export function detailBill(data,billId,x,sub,value,at){
 const bill=data.entries.find(e=>e.id===billId)
 check(bill&&!bill.deleted,'Fatura não encontrada.')
 const billRow=rows(data).find(r=>r.t.id===billId)
 const pays=data.payments.filter(p=>!p.voided&&p.row===billId+'/1')
 check(value<=bill.value,`As compras passam do valor da fatura de ${br(bill.due)}. Confira o valor da fatura.`)
 const category=areaOf(sub)||'Despesas Pessoais'
 const t={id:uid(),category,sub,name:(clean(x.memo)||'Compra no cartão'),party:'',issued:x.date<=bill.due?x.date:bill.due,due:bill.due,card:'',value,count:1,mode:modes[0],rate:0,fine:0,daily:0,source:'fatura',bill:billId,updated:at}
 data.entries.push(t)
 bill.original=bill.original||bill.value
 const rest=bill.value-value
 // Primeiro usa a parte ainda em aberto da fatura; o que faltar vem da parte já paga
 // (o pagamento é dividido entre a fatura e o item, na mesma data e conta).
 let move=value-Math.min(value,billRow.left)
 for(const p of pays.sort((a,b)=>b.date.localeCompare(a.date))){
   if(move<=0)break
   const m=Math.min(move,p.value-(p.extra||0))
   if(m<=0)continue
   data.payments.push({id:uid(),row:t.id+'/1',date:p.date,value:m,...(p.account?{account:p.account}:{}),...(p.tx?{tx:p.tx}:{})})
   if(p.value-m>0)Object.assign(p,{value:p.value-m,updated:at});else Object.assign(p,{voided:true,updated:at})
   move-=m
 }
 if(rest>0)Object.assign(bill,{value:rest,updated:at})
 else Object.assign(bill,{deleted:true,updated:at})
 return t
}
