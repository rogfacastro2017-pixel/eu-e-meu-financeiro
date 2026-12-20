export const categories=['Despesas a Pagar','Despesas Pessoais','Despesas de Casa','Consórcios','Financiamentos','Aluguel','Água','Energia','Cartão de Crédito','Outros']
export const incomes=['Salário','Comissões','Bônus','Outras receitas']
export const modes=['Sem juros','Simples % a.m.','Compostos % a.m.','Price % a.m.','Valor total R$']
export const uid=()=>crypto.randomUUID()
export function check(ok,msg='Dados inválidos'){if(!ok)throw Error(msg)}
export function number(s,digits=2){
 let t=String(s).trim()
 check(/^(?:\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?$/.test(t),'Use o formato brasileiro, como 1.250,50.')
 let [a,b='']=t.replaceAll('.','').split(',')
 check(b.length<=digits,'Máximo de '+digits+' casas decimais.')
 let x=Number(a+b.padEnd(digits,'0'))
 check(Number.isSafeInteger(x),'Número muito alto')
 return x
}
export const money=x=>(x/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const date=s=>s.split('-').reverse().join('/')
export function today(){
 let d=new Date()
 return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
export const valid=s=>typeof s==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(s)&&isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
export function shift(s,n,day=+s.slice(8)){
 let [y,m]=s.split('-').map(Number)
 return new Date(Date.UTC(y,m-1+n,Math.min(day,new Date(Date.UTC(y,m+n,0)).getUTCDate()))).toISOString().slice(0,10)
}
export function invoice(s,c){
 let close=shift(s,0,c.close)
 if(s>close)close=shift(s,1,c.close)
 let due=shift(close,0,c.day)
 return due<=close?shift(close,1,c.day):due
}
const int=(x,max=1e11,min=0)=>Number.isSafeInteger(x)&&x>=min&&x<=max
const label=x=>typeof x==='string'&&x.length<=120
export function schedule(t,cards=[]){
 let card=cards.find(c=>c.id===t.card)
 check(label(t.name)&&t.name.trim()&&label(t.party)&&valid(t.issued)&&valid(t.due)&&t.due>=t.issued,'Confira descrição, emissão e vencimento.')
 check(int(t.value,1e11,1)&&int(t.count,1200,1)&&t.count<=t.value,'Informe valor positivo e parcelas de pelo menos um centavo.')
 check([...categories,...incomes].includes(t.category)&&modes.includes(t.mode))
 check(t.sub===undefined||label(t.sub),'Confira o tipo de gasto.')
 check(t.deleted===undefined||typeof t.deleted==='boolean')
 check(t.code===undefined||typeof t.code==='string'&&t.code.length<=512,'Código inválido.')
 check(t.recurrence===undefined||typeof t.recurrence==='string'&&t.recurrence.length<=80,'Recorrência inválida.')
 check(t.category==='Cartão de Crédito'?card&&invoice(t.issued,card)===t.due:t.card==='','Confira o cartão e a primeira fatura.')
 check(int(t.rate,t.mode===modes[4]?1e11:1e6)&&int(t.fine,1e6)&&int(t.daily,1e6),'Taxas de 0 a 100% ou juros fixos até R$ 1 bilhão.')
 check(t.mode!==modes[0]||!t.rate)
 if(incomes.includes(t.category))check(t.count===1&&!t.rate&&!t.daily&&!t.fine)
 if(t.category==='Consórcios')check(label(t.group)&&t.group.trim()&&label(t.quota)&&t.quota.trim()&&int(t.bid)&&typeof t.awarded==='boolean','Preencha grupo, cota e lance.')
 const p=t.value,n=t.count,r=t.rate/1e6
 const scale=1000000n,factor=scale+BigInt(t.rate)
 const ratio=(a,b)=>Number((2n*a+b)/(2n*b))
 let total=p
 if(t.mode===modes[1])total+=charge(p,t.rate*n)
 if(t.mode===modes[2])total=ratio(BigInt(p)*factor**BigInt(n),scale**BigInt(n))
 if(t.mode===modes[4])total+=t.rate
 check(int(total,1e12),'Total acima do limite de R$ 10 bilhões.')
 const split=(v,i)=>Math.floor(v/n)+(i<v%n?1:0)
 let balance=p
 let fixed=0
 if(t.mode===modes[3]&&r){
   const power=factor**BigInt(n)
   fixed=ratio(BigInt(p)*BigInt(t.rate)*power,scale*(power-scale**BigInt(n)))
 }
 return Array.from({length:n},(_,i)=>{
   let principal=split(p,i),interest=split(total-p,i)
   if(fixed){
     interest=charge(balance,t.rate)
     principal=i===n-1?balance:fixed-interest
     check(principal>0&&principal<=balance,'Price sem amortização positiva. Revise taxa, prazo ou valor.')
   }
   balance-=principal
   let due=shift(t.due,i,card?.day)
   check(valid(due),'Data fora de 1900–2199')
   return {id:t.id+'/'+(i+1),t,i:i+1,due,principal,interest,amount:principal+interest,balance,income:incomes.includes(t.category)}
 })
}
// Percentuais em unidades de 0,0001%. Arredondamento comercial positivo.
const charge=(base,rate)=>Number((BigInt(base)*BigInt(rate)+500000n)/1000000n)
export function settle(row,payments,at=today()){
 let base=row.amount,fees=0,paid=0,last=row.due,fine=0,mora=0,late=false,feesPaid=0,extraPaid=0
 function accrue(end){
   if(end<=last||!base)return
   if(!late){fine=charge(base,row.t.fine);fees+=fine;late=true}
   let x=charge(base,row.t.daily*((Date.parse(end)-Date.parse(last))/86400000))
   fees+=x;mora+=x;last=end
   check(int(fees,1e13),'Encargos excessivos')
 }
 for(let p of payments){
   check(valid(p.date)&&p.date>=row.t.issued&&p.date<=at&&int(p.value,1e13,1),'Data ou valor da baixa inválido.')
   const extra=p.extra||0
   check(int(extra,1e13)&&extra<p.value,'Juros/multa da baixa inválidos.')
   accrue(p.date)
   const v=p.value-extra
   check(v<=base+fees,'Pagamento maior que o saldo na data. Informe a diferença em "Juros e multa pagos".')
   const f=Math.min(fees,v)
   feesPaid+=f;extraPaid+=extra
   base-=Math.max(0,v-fees);fees=Math.max(0,fees-v);paid+=p.value
 }
 accrue(at)
 let left=base+fees
 return {...row,base,left,paid,fine,mora,feesPaid,extraPaid,overdue:left>0&&at>row.due,status:!left?(row.income?'Recebida':'Paga'):paid?'Parcial':at>row.due?'Vencida':'Aberta'}
}
export const extra=['accounts','transactions','statements','closings','payrolls','people','lends','lendPays']
export const empty=()=>({version:1,id:uid(),revision:0,cards:[],entries:[],payments:[],audit:[],accounts:[],transactions:[],statements:[],closings:[],payrolls:[],people:[],lends:[],lendPays:[]})
export const sum=(a,key)=>a.reduce((s,x)=>s+(typeof key==='function'?key(x):x[key]),0)
export function rows(db,at=today()){
 const ids=new Set(),by=new Map()
 function unique(x){check(typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id)&&!ids.has(x.id),'ID inválido ou repetido');ids.add(x.id)}
 check(db.version===1&&int(db.revision)&&[db.cards,db.entries,db.payments,db.audit].every(Array.isArray)&&db.audit.length===db.revision,'Versão ou histórico inválido')
 unique(db)
 for(let log of db.audit){unique(log);check(label(log.action)&&label(log.target)&&label(log.at)&&isFinite(Date.parse(log.at)))}
 for(let c of db.cards){
   unique(c);check(label(c.name)&&c.name.trim()&&label(c.brand)&&c.brand.trim()&&int(c.limit,1e11,1)&&int(c.close,31,1)&&int(c.day,31,1),'Confira o cadastro do cartão.')
 }
 for(const k of extra){if(db[k]===undefined)db[k]=[];check(Array.isArray(db[k]),'Base inválida')}
 const accounts=new Set()
 for(let a of db.accounts){unique(a);accounts.add(a.id);check(label(a.name)&&a.name.trim()&&['corrente','poupança','cartão','dinheiro'].includes(a.kind)&&(a.kind!=='cartão'||db.cards.some(c=>c.id===a.card))&&Number.isSafeInteger(a.opening??0)&&(a.openingDate===undefined||a.openingDate===''||valid(a.openingDate)),'Confira a conta bancária.')}
 const txs=new Set()
 for(let x of db.transactions){unique(x);txs.add(x.id);check(accounts.has(x.account)&&valid(x.date)&&Number.isSafeInteger(x.amount)&&x.amount&&label(x.memo)&&typeof x.kind==='string','Movimento de extrato inválido.')}
 for(let x of db.statements){unique(x);check(accounts.has(x.account)&&valid(x.date)&&Number.isSafeInteger(x.balance),'Saldo de extrato inválido.')}
 for(let x of db.payrolls){unique(x);check(/^\d{4}-\d{2}$/.test(x.ref)&&valid(x.pay)&&Number.isSafeInteger(x.net)&&Array.isArray(x.items),'Holerite inválido.')}
 const people=new Set()
 for(let x of db.people){unique(x);people.add(x.id);check(label(x.name)&&x.name.trim()&&int(x.code,1e6,1),'Cadastro de pessoa inválido.')}
 const lendIds=new Set()
 for(let x of db.lends){unique(x);lendIds.add(x.id);check(label(x.name)&&Number.isSafeInteger(x.value)&&x.value>0&&int(x.count,360,1)&&valid(x.date)&&valid(x.first)&&(!x.account||accounts.has(x.account))&&(!x.tx||txs.has(x.tx))&&(!x.person||people.has(x.person)),'Empréstimo a terceiros inválido.')}
 for(let x of db.lendPays){unique(x);check(lendIds.has(x.lend)&&valid(x.date)&&Number.isSafeInteger(x.value)&&x.value>0&&(!x.account||accounts.has(x.account))&&(!x.tx||txs.has(x.tx)),'Recebimento de empréstimo inválido.')}
 for(let x of db.closings){unique(x);check(/^\d{4}-\d{2}$/.test(x.month)&&Array.isArray(x.balances),'Fechamento inválido.')}
 let list=db.entries.flatMap(t=>{unique(t);return schedule(t,db.cards)})
 for(let x of list)by.set(x.id,[])
 for(let p of db.payments){
   unique(p)
   check(!p.account||accounts.has(p.account),'Conta da baixa não encontrada.')
   check(!p.tx||txs.has(p.tx),'Movimento da baixa não encontrado.')
   if(p.voided)continue
   let a=by.get(p.row)
   if(p.receipt!==undefined){let r=p.receipt;check(r&&/^[a-f0-9-]{36}$/.test(r.id)&&label(r.name)&&r.name&&label(r.type)&&int(r.size,10485760,1),'Comprovante inválido.')}
   check(a&&(!a.length||a.at(-1).date<=p.date),'Baixa sem parcela ou fora de ordem.');a.push(p)
 }
 let result=list.map(x=>({...settle(x,by.get(x.id),at),deleted:!!x.t.deleted})).sort((a,b)=>a.due.localeCompare(b.due))
 check(Number.isSafeInteger(sum(result,x=>x.left+x.paid)),'Total excede precisão segura.')
 return result
}
