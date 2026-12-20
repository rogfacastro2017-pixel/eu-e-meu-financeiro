// "Emprestei": dinheiro emprestado a terceiros.
// Fica fora do saldo projetado e do ponto de equilíbrio: é crédito a receber, com risco de inadimplência.
import {shift,today,check} from './financeEngine.js?v=20261220r'

export const lendModes=[['sem','Sem juros'],['simples','Juros simples ao mês'],['composto','Juros compostos ao mês (parcela fixa)']]

// Taxa guardada como em lançamentos: % × 10000 (1,5% = 15000).
export function lendParcels(l){
 const n=l.count,P=l.value,i=l.mode==='sem'||!l.rate?0:l.rate/1e6
 let each=[]
 if(!i){const base=Math.floor(P/n);each=Array.from({length:n},(_,k)=>k===n-1?P-base*(n-1):base)}
 else if(l.mode==='simples'){const total=Math.round(P*(1+i*n)),base=Math.floor(total/n);each=Array.from({length:n},(_,k)=>k===n-1?total-base*(n-1):base)}
 else{const pmt=Math.round(P*i/(1-Math.pow(1+i,-n)));each=Array(n).fill(pmt)}
 return each.map((v,k)=>({i:k+1,due:shift(l.first,k),value:v}))
}

// Distribui o que já foi recebido nas parcelas, da mais antiga para a mais nova.
export function lendStatus(l,pays,at=today()){
 const got=pays.filter(p=>p.lend===l.id&&!p.voided).sort((a,b)=>a.date.localeCompare(b.date))
 let rest=got.reduce((s,p)=>s+p.value,0)
 const received=rest
 const parcels=lendParcels(l).map(p=>{
   const paid=Math.min(rest,p.value);rest-=paid
   const left=p.value-paid
   return {...p,paid,left,status:!left?'Recebida':paid?'Parcial':at>p.due?'Atrasada':'Aberta',late:left>0&&at>p.due}
 })
 const total=parcels.reduce((s,p)=>s+p.value,0),left=parcels.reduce((s,p)=>s+p.left,0)
 const late=parcels.filter(p=>p.late)
 return {lend:l,parcels,total,left,received,interest:total-l.value,late:late.reduce((s,p)=>s+p.left,0),lateCount:late.length,
   next:parcels.find(p=>p.left),done:!left,status:!left?'Quitado':late.length?'Em atraso':received?'Pagando':'Em aberto'}
}

export function checkLend(l){
 check(typeof l.name==='string'&&l.name.trim(),'Informe o nome da pessoa.')
 check(Number.isSafeInteger(l.value)&&l.value>0,'Informe o valor emprestado.')
 check(Number.isInteger(l.count)&&l.count>=1&&l.count<=360,'Informe de 1 a 360 parcelas.')
 check(lendModes.some(m=>m[0]===l.mode),'Tipo de juros inválido.')
 check(Number.isSafeInteger(l.rate)&&l.rate>=0&&l.rate<=1e8,'Taxa de juros inválida.')
 check(/^\d{4}-\d{2}-\d{2}$/.test(l.date)&&/^\d{4}-\d{2}-\d{2}$/.test(l.first),'Confira as datas.')
 check(l.first>=l.date,'O primeiro vencimento não pode ser antes da data do empréstimo.')
}

// Link de WhatsApp a partir do telefone digitado (assume Brasil quando não tem DDI).
export function whats(phone){
 let d=String(phone||'').replace(/\D/g,'')
 if(!d)return ''
 if(d.length<=11)d='55'+d
 return 'https://wa.me/'+d
}

// ---------- Cadastro de pessoas/empresas (um cadastro, vários empréstimos) ----------
export const foldName=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim()
export const nextCode=people=>Math.max(0,...people.map(p=>p.code||0))+1
export const codeTxt=p=>'#'+String(p?.code||0).padStart(3,'0')
export function findPerson(people,name){const k=foldName(name);return people.find(p=>!p.deleted&&foldName(p.name)===k)}
// Liga empréstimos antigos (sem cadastro) a um cadastro, juntando nomes iguais. Devolve quantos mudou.
export function linkPeople(data,uid,at=new Date().toISOString()){
 data.people=data.people||[];let n=0
 for(const l of data.lends||[]){
   if(l.person&&data.people.some(p=>p.id===l.person))continue
   let p=findPerson(data.people,l.name)
   if(!p){p={id:uid(),code:nextCode(data.people),name:String(l.name||'SEM NOME').trim(),phone:l.phone||'',kind:'pessoa',notes:'',updated:at};data.people.push(p)}
   else if(!p.phone&&l.phone){p.phone=l.phone;p.updated=at}
   l.person=p.id;l.updated=at;n++
 }
 return n
}
