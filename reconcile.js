// Conciliação bancária: sugestões para cada movimento do extrato, aplicação sem duplicidade
// e saldos por conta para o fechamento do mês.
import {uid,rows,settle,invoice,shift,modes,money,date as br,check} from './financeEngine.js'
import {classify,clean,areaOf,incomeSubs} from './catalog.js'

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
   const same=live.filter(r=>r.t.card===acc.card&&r.amount===value&&(p?r.t.count===p.n:true)&&
     (daysBetween(r.t.issued,x.date)<=3||p&&r.i===p.i&&daysBetween(r.due,invoice(x.date,db.cards.find(c=>c.id===acc.card)))<=3||p&&r.i===p.i&&clean(r.t.name).slice(0,8).toUpperCase()===clean(x.memo).slice(0,8).toUpperCase()))
   const linked=new Set(db.transactions.filter(t=>t.entry).map(t=>t.entry+'|'+t.date+'|'+t.amount))
   for(const r of same)if(!linked.has(r.t.id+'|'+x.date+'|'+x.amount))add('existente:'+r.t.id,`Já lançada: ${r.t.name} ${r.t.count>1?r.i+'/'+r.t.count:''} (não duplicar)`)
   add('compra',p?`Nova compra parcelada ${p.i}/${p.n}`:'Nova compra no cartão')
   add('pendente','Deixar pendente');add('ignorar','Ignorar')
   pick=opts[0][0].startsWith('existente:')?opts[0][0]:hint.kind==='despesa'?'compra':'pendente'
   return {opts,value:pick,sub:hint.sub&&areaOf(hint.sub)!=='Despesas a Pagar'?hint.sub:''}
 }
 // Transferência entre contas próprias: movimento oposto em outra conta, até 3 dias.
 const pair=db.transactions.find(t=>t.account!==account&&t.amount===-x.amount&&daysBetween(t.date,x.date)<=3&&!t.pair&&['pendente','transferência'].includes(t.kind))
 // Contas do sistema com o mesmo valor (evita lançar de novo o que já existe).
 const open=live.filter(r=>r.income===credit&&!r.t.card&&r.left===value&&daysBetween(r.due,x.date)<=20)
 const rowIncome=new Map(all.map(r=>[r.id,r.income]))
 const paid=db.payments.filter(p=>!p.voided&&!p.tx&&p.value===value&&rowIncome.get(p.row)===credit&&daysBetween(p.date,x.date)<=5)
 for(const r of open)add('conciliar:'+r.id,`Baixar conta do sistema: ${r.t.name}${r.t.count>1?' '+r.i+'/'+r.t.count:''} · vence ${br(r.due)}`)
 for(const p of paid){const r=all.find(y=>y.id===p.row);add('vincular:'+p.id,`Já registrada no sistema: ${r.t.name} em ${br(p.date)} (só vincular)`)}
 if(credit)add('receita','Nova entrada')
 else add('despesa','Nova despesa')
 if(!credit)for(const c of db.cards)add('fatura:'+c.id,'Pagamento da fatura · '+c.name)
 for(const a of db.accounts)if(a.id!==account&&a.kind!=='cartão')add('transf:'+a.id,(credit?'Transferência recebida de ':'Transferência para ')+a.name)
 add('pendente','Deixar pendente');add('ignorar','Ignorar (não conta no saldo do sistema)')
 if(pair)pick='transf:'+pair.account
 else if(open.length===1)pick='conciliar:'+open[0].id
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
   }else if(action==='conciliar'){pay(ref,value);Object.assign(tx,{kind:'conciliado',row:ref});linked++}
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
     if(left){
       const t=entryBase(x,{category:'Despesas a Pagar',sub:'Fatura de cartão não detalhada',value:left,name:'Fatura sem compras lançadas · '+(data.cards.find(c=>c.id===ref)?.name||'cartão')})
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
   }else if(action==='existente'){Object.assign(tx,{kind:'conciliado',entry:ref});linked++}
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
   const pays=db.payments.filter(p=>!p.voided&&p.account===a.id&&p.date>=from)
   const transf=db.transactions.filter(t=>t.account===a.id&&t.kind==='transferência'&&t.date>=from)
   const signed=[...pays.map(p=>({date:p.date,v:income.get(p.row)?p.value:-p.value})),...transf.map(t=>({date:t.date,v:t.amount}))]
   const upto=signed.filter(s=>s.date<=last).reduce((s,x)=>s+x.v,0)
   const inMonth=signed.filter(s=>s.date.startsWith(month))
   const st=db.statements.filter(s=>s.account===a.id&&s.date<=last).sort((x,y)=>x.date.localeCompare(y.date)).at(-1)
   const system=(a.opening||0)+upto
   return {account:a,opening:a.opening||0,openingDate:a.openingDate||'',in:inMonth.filter(s=>s.v>0).reduce((s,x)=>s+x.v,0),out:inMonth.filter(s=>s.v<0).reduce((s,x)=>s-x.v,0),system,statement:st?.balance??null,statementDate:st?.date||'',diff:st?st.balance-system:null,
     pending:db.transactions.filter(t=>t.account===a.id&&t.kind==='pendente'&&t.date<=last)}
 })
}
