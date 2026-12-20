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
import {recurring,createRecurring} from './reconcile.js'
test('recorrências: detecta aluguel fixo, luz variável e salário; concilia valor real sem duplicar',()=>{
 const d=empty(),acc={id:uid(),name:'Conta',kind:'corrente',opening:0,openingDate:'2026-08-01'};d.accounts.push(acc)
 const months=['2026-08','2026-09','2026-10','2026-11'],light=[18000,21000,19500,23000]
 const items=[]
 months.forEach((m,i)=>{
   items.push({x:{fitid:'a'+i,date:m+'-10',amount:-80000,memo:'PIX ENVIADO IMOBILIARIA CASA'},choice:'despesa',sub:'Aluguel'})
   items.push({x:{fitid:'l'+i,date:m+'-'+(14+i),amount:-light[i],memo:'LIGHT SERVICOS ELETRIC '+m},choice:'despesa',sub:'Energia elétrica'})
   items.push({x:{fitid:'s'+i,date:m+'-05',amount:500000,memo:'CRED SALARIO EMPRESA'},choice:'receita',sub:'Salário'})
   items.push({x:{fitid:'m'+i,date:m+'-'+String(3+i*5).padStart(2,'0'),amount:-(10000+i*3333),memo:'SUPERMERCADO GUANABARA'},choice:'despesa',sub:'Supermercado'})
 })
 apply(d,acc.id,items)
 const c=recurring(d,rows(d),'2026-12-01')
 const names=c.map(x=>x.name+'|'+x.fixed+'|'+x.value+'|'+x.day)
 assert.ok(c.find(x=>x.sub==='Aluguel'&&x.fixed&&x.value===80000&&x.day===10&&x.start==='2026-12-10'),names.join('\n'))
 const lz=c.find(x=>x.sub==='Energia elétrica');assert.ok(lz&&!lz.fixed&&lz.value===Math.round((21000+19500+23000)/3),names.join('\n'))
 assert.ok(c.find(x=>x.credit&&x.sub==='Salário'))
 assert.ok(!c.find(x=>x.sub==='Supermercado'),'supermercado com dias espalhados não é recorrente')
 for(const x of c)createRecurring(d,x,{name:x.name,sub:x.sub,value:x.value,day:x.day,count:6})
 assert.ok(recurring(d,rows(d),'2026-12-01').every(x=>x.existing),'depois de lançar, aparece como já cadastrado')
 const dec={fitid:'l9',date:'2026-12-16',amount:-20500,memo:'LIGHT SERVICOS ELETRIC 12'}
 const s=suggest(d,rows(d),acc.id,dec);assert.match(s.value,/^conciliar:/)
 const before=d.entries.length
 apply(d,acc.id,[{x:dec,choice:s.value}])
 assert.equal(d.entries.length,before)
 const row=rows(d).find(r=>r.id===s.value.slice(10));assert.equal(row.left,0);assert.equal(row.paid,20500)
})
test('conta de água paga no cartão: baixa pela fatura do cartão, fatura não duplica e saldo bate',()=>{
 const {d,acc}=base(),card={id:uid(),name:'Azul',brand:'Visa',limit:500000,close:20,day:27};d.cards.push(card)
 const cacc={id:uid(),name:'Cartão Azul',kind:'cartão',card:card.id};d.accounts.push(cacc)
 const agua=entry({category:'Despesas de Casa',sub:'Água e esgoto',name:'Conta de água',due:'2026-12-08',value:12000});d.entries.push(agua)
 const x={fitid:'c1',date:'2026-12-07',amount:-12000,memo:'CEDAE AGUA'}
 const s=suggest(d,rows(d),cacc.id,x);assert.equal(s.value,'conciliar:'+agua.id+'/1')
 apply(d,cacc.id,[{x,choice:s.value}])
 assert.equal(rows(d).find(r=>r.t.id===agua.id).left,0)
 const f={fitid:'b1',date:'2026-12-27',amount:-12000,memo:'PAGTO FATURA CARTAO'}
 apply(d,acc.id,[{x:f,choice:'fatura:'+card.id}])
 assert.equal(d.entries.length,1,'fatura não cria despesa nova')
 assert.equal(balances(d,rows(d),'2026-12')[0].system,100000-12000)
})
test('pagamento com atraso: diferença vira juros/multa',()=>{
 const {d,acc}=base(),t=entry({sub:'Condomínio',name:'Condomínio',value:50000,due:'2026-12-05'});d.entries.push(t)
 const x={fitid:'j',date:'2026-12-12',amount:-52500,memo:'PIX CONDOMINIO EDIFICIO'}
 const s=suggest(d,rows(d),acc.id,x);assert.equal(s.value,'conciliar:'+t.id+'/1')
 apply(d,acc.id,[{x,choice:s.value}])
 const r=rows(d)[0];assert.equal(r.left,0);assert.equal(r.extraPaid,2500)
})
test('fatura lançada como conta e detalhada pelo OFX do cartão (antes de pagar)',()=>{
 const {d,acc}=base(),card={id:uid(),name:'NUBANK',brand:'MASTER',limit:900000,close:9,day:16};d.cards.push(card)
 const cacc={id:uid(),name:'NUBANK',kind:'cartão',card:card.id};d.accounts.push(cacc)
 const bill=entry({category:'Despesas Pessoais',sub:'Cartão de crédito',name:'FATURA NUBANK',billCard:card.id,issued:'2026-12-01',due:'2026-12-16',value:125040});d.entries.push(bill)
 const c1={fitid:'n1',date:'2026-11-20',amount:-10000,memo:'DROGARIA SAO PAULO'},c2={fitid:'n2',date:'2026-11-25',amount:-30000,memo:'SUPERMERCADO EXTRA'}
 const s1=suggest(d,rows(d),cacc.id,c1);assert.equal(s1.value,'parte:'+bill.id)
 apply(d,cacc.id,[{x:c1,choice:s1.value,sub:'Farmácia e medicamentos'},{x:c2,choice:'parte:'+bill.id,sub:'Supermercado'}])
 const all=rows(d).filter(r=>!r.deleted)
 assert.equal(all.reduce((s,r)=>s+r.amount,0),125040,'total continua o da fatura')
 assert.equal(all.find(r=>r.t.id===bill.id).amount,85040)
 const f={fitid:'b',date:'2026-12-16',amount:-125040,memo:'PAGTO FATURA NUBANK'}
 const s2=suggest(d,rows(d),acc.id,f);assert.equal(s2.value,'faturatotal:'+bill.id)
 apply(d,acc.id,[{x:f,choice:s2.value}])
 assert.ok(rows(d).filter(r=>!r.deleted).every(r=>r.left===0))
 assert.equal(balances(d,rows(d),'2026-12')[0].system,100000-125040)
})
test('fatura já paga e detalhada depois: itens entram pagos e o saldo não muda',()=>{
 const {d,acc}=base(),card={id:uid(),name:'NUBANK',brand:'MASTER',limit:900000,close:9,day:16};d.cards.push(card)
 const cacc={id:uid(),name:'NUBANK',kind:'cartão',card:card.id};d.accounts.push(cacc)
 const bill=entry({category:'Despesas Pessoais',sub:'Cartão de crédito',name:'FATURA NUBANK',billCard:card.id,issued:'2026-12-01',due:'2026-12-16',value:50000});d.entries.push(bill)
 const f={fitid:'b',date:'2026-12-16',amount:-50000,memo:'PAGTO FATURA NUBANK'}
 apply(d,acc.id,[{x:f,choice:'conciliar:'+bill.id+'/1'}])
 const before=balances(d,rows(d),'2026-12')[0].system
 const c1={fitid:'n1',date:'2026-11-20',amount:-20000,memo:'POSTO IPIRANGA'}
 apply(d,cacc.id,[{x:c1,choice:'parte:'+bill.id,sub:'Combustível'}])
 const all=rows(d).filter(r=>!r.deleted)
 assert.ok(all.every(r=>r.left===0));assert.equal(all.reduce((s,r)=>s+r.amount,0),50000)
 assert.equal(balances(d,rows(d),'2026-12')[0].system,before)
})
test('Emprestei: saída e devolução pelo extrato mexem só no saldo da conta, nunca em despesas/entradas',async()=>{
 const {lendStatus,lendParcels}=await import('./lends.js')
 const {d,acc}=base()
 const l={id:uid(),name:'JOAO DA SILVA',phone:'11988887777',value:100000,date:'2026-12-02',count:4,first:'2027-01-02',mode:'simples',rate:20000,notes:''};d.lends.push(l)
 assert.deepEqual(lendParcels(l).map(p=>p.value),[27000,27000,27000,27000])
 const out={fitid:'o',date:'2026-12-02',amount:-100000,memo:'PIX ENVIADO JOAO DA SILVA'}
 const s1=suggest(d,rows(d),acc.id,out);assert.equal(s1.value,'emprestimo:'+l.id)
 apply(d,acc.id,[{x:out,choice:s1.value}])
 const back={fitid:'b',date:'2026-12-18',amount:27000,memo:'PIX RECEBIDO JOAO SILVA'}
 const s2=suggest(d,rows(d),acc.id,back);assert.equal(s2.value,'devolucao:'+l.id)
 apply(d,acc.id,[{x:back,choice:s2.value}])
 assert.equal(rows(d).length,0,'nada vira despesa ou entrada')
 assert.equal(balances(d,rows(d),'2026-12')[0].system,100000-100000+27000)
 const st=lendStatus(l,d.lendPays,'2026-12-20');assert.equal(st.left,81000);assert.equal(st.parcels[0].status,'Recebida')
 // sem extrato: empréstimo e recebimento manuais com conta informada
 const l2={id:uid(),name:'MARIA',phone:'',value:5000,date:'2026-12-10',count:1,first:'2027-01-10',mode:'sem',rate:0,notes:'',account:acc.id};d.lends.push(l2)
 d.lendPays.push({id:uid(),lend:l2.id,date:'2026-12-15',value:5000,account:acc.id})
 rows(d);assert.equal(balances(d,rows(d),'2026-12')[0].system,27000)
 assert.equal(lendStatus(l2,d.lendPays).done,true)
})
