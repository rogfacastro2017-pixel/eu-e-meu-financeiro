import test from 'node:test'
import assert from 'node:assert/strict'
import {empty,uid,rows,modes} from './financeEngine.js'
import {merge} from './autoSync.js'
import {suggest,apply,balances,fresh,classifyLater} from './reconcile.js'
import {classify} from './catalog.js'
import {decode} from './codes.js'
import {parse} from './ofx.js'

const entry=(o={})=>({id:uid(),category:'Despesas de Casa',sub:'Aluguel',name:'Aluguel',party:'',issued:'2026-12-01',due:'2026-12-10',card:'',value:80000,count:1,mode:modes[0],rate:0,fine:0,daily:0,...o})
function base(){
 const d=empty(),acc={id:uid(),name:'Conta',kind:'corrente',opening:100000,openingDate:'2026-12-01'}
 d.accounts.push(acc);return {d,acc}
}
test('edição em um aparelho vence a versão antiga do outro',()=>{
 const a=empty(),t=entry();a.entries.push(t)
 const b=structuredClone(a)
 Object.assign(b.entries[0],{value:96000,updated:'2026-12-19T10:00:00.000Z'})
 assert.equal(merge(a,b).entries[0].value,96000)
 assert.equal(merge(b,a).entries[0].value,96000)
})
test('exclusão lógica some das contas e estorno não conta no saldo',()=>{
 const {d,acc}=base(),t=entry();d.entries.push(t)
 d.payments.push({id:uid(),row:t.id+'/1',date:'2026-12-10',value:80000,account:acc.id,voided:true})
 t.deleted=true
 const r=rows(d);assert.equal(r[0].deleted,true);assert.equal(r[0].paid,0)
 assert.equal(balances(d,r,'2026-12')[0].system,100000)
})
test('extrato concilia com conta existente em vez de duplicar',()=>{
 const {d,acc}=base(),t=entry();d.entries.push(t)
 const x={fitid:'1',date:'2026-12-10',amount:-80000,memo:'PIX ENVIADO IMOBILIARIA'}
 const s=suggest(d,rows(d),acc.id,x);assert.equal(s.value,'conciliar:'+t.id+'/1')
 apply(d,acc.id,[{x,choice:s.value}],{balance:20000,balanceDate:'2026-12-18',transactions:[x]})
 assert.equal(d.entries.length,1);assert.equal(rows(d)[0].left,0)
 const b=balances(d,rows(d),'2026-12')[0];assert.equal(b.system,20000);assert.equal(b.diff,0)
 assert.equal(fresh(d,acc.id,[x]).length,0)
})
test('transferência entre contas próprias não vira gasto',()=>{
 const {d,acc}=base(),poup={id:uid(),name:'Poupança',kind:'poupança',opening:0,openingDate:'2026-12-01'};d.accounts.push(poup)
 const out={fitid:'a',date:'2026-12-06',amount:-50000,memo:'TRANSF'}
 apply(d,acc.id,[{x:out,choice:'transf:'+poup.id}])
 const inn={fitid:'b',date:'2026-12-06',amount:50000,memo:'TRANSF REC'}
 assert.equal(suggest(d,rows(d),poup.id,inn).value,'transf:'+acc.id)
 apply(d,poup.id,[{x:inn,choice:'transf:'+acc.id}])
 assert.equal(d.entries.length,0)
 const [a,p]=balances(d,rows(d),'2026-12');assert.equal(a.system,50000);assert.equal(p.system,50000)
 assert.ok(d.transactions.every(t=>t.pair))
})
test('pagamento de fatura baixa as compras do cartão sem criar despesa nova',()=>{
 const {d,acc}=base(),card={id:uid(),name:'Azul',brand:'Visa',limit:500000,close:20,day:27};d.cards.push(card)
 const c=entry({category:'Cartão de Crédito',card:card.id,sub:'Farmácia e medicamentos',name:'Drogaria',issued:'2026-12-02',due:'2026-12-27',value:10000})
 d.entries.push(c)
 const x={fitid:'f',date:'2026-12-15',amount:-10000,memo:'PAGTO FATURA CARTAO'}
 assert.equal(suggest(d,rows(d),acc.id,x).value,'fatura:'+card.id)
 apply(d,acc.id,[{x,choice:'fatura:'+card.id}])
 assert.equal(d.entries.length,1);assert.equal(rows(d)[0].left,0)
})
test('pendente classificado depois mantém o mesmo id',()=>{
 const {d,acc}=base(),x={fitid:'p',date:'2026-12-12',amount:-5000,memo:'PIX ENVIADO JOAO'}
 apply(d,acc.id,[{x,choice:'pendente'}]);const id=d.transactions[0].id
 classifyLater(d,id,'despesa','Presentes e doações')
 assert.equal(d.transactions[0].id,id);assert.equal(d.payments[0].tx,id);rows(d)
})
test('regras de tipo e leitura de OFX',()=>{
 assert.equal(classify('DROGARIA SAO PAULO').sub,'Farmácia e medicamentos')
 assert.equal(classify('PAGTO FATURA CARTAO').kind,'fatura')
 const o=parse('<OFX><BANKACCTFROM><ACCTID>123</BANKACCTFROM><BANKTRANLIST><DTSTART>20261201<DTEND>20261218<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203<TRNAMT>-1.234,56<FITID>9<MEMO>X</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>10.50<DTASOF>20261218</LEDGERBAL></OFX>')
 assert.equal(o.transactions[0].amount,-123456);assert.equal(o.balance,1050);assert.equal(o.number,'123')
})
test('conta de consumo (arrecadação) pelo código de barras',()=>{
 // 8 3 6 DV valor(11) empresa(4) livre(25) — DV mod10
 const body='836'+'00000012345'+'0048'+'2026122812345678901234567'
 const mod10=n=>{let s=0,w=2;for(let i=n.length-1;i>=0;i--){let x=+n[i]*w;s+=x>9?Math.floor(x/10)+x%10:x;w=w===2?1:2}return (10-s%10)%10}
 const bar=body.slice(0,3)+mod10(body)+body.slice(3)
 const r=decode(bar);assert.equal(r.value,12345);assert.equal(r.sub,'Energia elétrica');assert.equal(r.due,'2026-12-28')
 assert.equal(decode(r.line).barcode,bar)
})
