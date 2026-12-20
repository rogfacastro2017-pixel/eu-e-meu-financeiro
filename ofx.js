// Leitura de extratos OFX (versões 1.x em SGML e 2.x em XML), de conta corrente e de cartão.

export async function readFile(file){
 const buffer=await file.arrayBuffer()
 const head=new TextDecoder('latin1').decode(buffer.slice(0,600))
 const utf=/ENCODING:UTF-?8|encoding="utf-?8"|CHARSET:(65001|UTF-?8)/i.test(head)
 return new TextDecoder(utf?'utf-8':'windows-1252').decode(buffer)
}
const tag=(block,name)=>{
 const m=block.match(new RegExp('<'+name+'>([^<\\r\\n]*)','i'))
 return m?m[1].trim():''
}
const day=s=>{
 const m=String(s).match(/^(\d{4})(\d{2})(\d{2})/)
 return m?`${m[1]}-${m[2]}-${m[3]}`:''
}
// "-1.234,56", "-1234.56", "1234" -> centavos
export function cents(s){
 let t=String(s).trim().replace(/\s/g,'')
 if(/,\d{1,2}$/.test(t))t=t.replace(/\./g,'').replace(',','.')
 else t=t.replace(/,/g,'')
 const n=Number(t)
 if(!Number.isFinite(n))throw Error('Valor inválido no extrato: '+s)
 return Math.round(n*100)
}
export function parse(text){
 if(!/<OFX>/i.test(text))throw Error('O arquivo não parece ser um extrato OFX.')
 const card=/<CCSTMTRS>/i.test(text)
 const list=text.split(/<STMTTRN>/i).slice(1).map(chunk=>{
   const block=chunk.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]
   const memo=[tag(block,'NAME'),tag(block,'MEMO')].filter(Boolean)
   const unique=[...new Set(memo)].join(' · ')
   return {fitid:tag(block,'FITID'),date:day(tag(block,'DTPOSTED')),amount:cents(tag(block,'TRNAMT')),memo:unique||tag(block,'TRNTYPE')||'Movimento',type:tag(block,'TRNTYPE')}
 }).filter(x=>x.date&&x.amount)
 const ledger=(text.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i)||[])[1]||''
 const balance=ledger&&tag(ledger,'BALAMT')?cents(tag(ledger,'BALAMT')):null
 const range=(text.match(/<BANKTRANLIST>([\s\S]*?)<STMTTRN>/i)||[])[1]||text
 return {
   card,
   bank:tag(text,'BANKID')||tag(text,'ORG'),
   number:tag(text,'ACCTID'),
   start:day(tag(range,'DTSTART')),
   end:day(tag(range,'DTEND')),
   balance,
   balanceDate:day(tag(ledger,'DTASOF'))||day(tag(range,'DTEND')),
   transactions:list
 }
}
