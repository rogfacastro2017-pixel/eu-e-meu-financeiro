// Leitura de boletos (código de barras / linha digitável) e de Pix (QR Code / copia e cola).
// O boleto bancário traz banco emissor, vencimento e valor; o nome do credor não vem no código.
// O Pix traz o nome e a cidade de quem recebe e, quando informado, o valor.

const banks={'001':'Banco do Brasil','004':'Banco do Nordeste','033':'Santander','037':'Banpará','041':'Banrisul','047':'Banese','070':'BRB','077':'Banco Inter','085':'Ailos','104':'Caixa','136':'Unicred','197':'Stone','208':'BTG Pactual','212':'Banco Original','237':'Bradesco','260':'Nubank','290':'PagBank','323':'Mercado Pago','336':'C6 Bank','341':'Itaú','380':'PicPay','389':'Mercantil','403':'Cora','422':'Safra','655':'Votorantim','745':'Citibank','748':'Sicredi','756':'Sicoob'}
const segments={'1':['Prefeitura / tributo municipal','IPTU e taxas do imóvel'],'2':['Saneamento (água e esgoto)','Água e esgoto'],'3':['Energia elétrica ou gás','Energia elétrica'],'4':['Telecomunicações','Internet, TV e telefone fixo'],'5':['Órgão governamental','Impostos e taxas'],'6':['Carnê / empresa conveniada',''],'7':['Multa de trânsito','IPVA, seguro e licenciamento'],'9':['Uso exclusivo do banco','']}

const digits=s=>String(s).replace(/\D/g,'')
function mod10(n){
 let sum=0,w=2
 for(let i=n.length-1;i>=0;i--){let x=+n[i]*w;sum+=x>9?Math.floor(x/10)+x%10:x;w=w===2?1:2}
 return (10-sum%10)%10
}
function mod11(n,min=0){
 let sum=0,w=2
 for(let i=n.length-1;i>=0;i--){sum+=+n[i]*w;w=w===9?2:w+1}
 const r=11-sum%11
 return min?(r===0||r===10||r===11?1:r):(r>9?0:r)
}
const iso=d=>d.toISOString().slice(0,10)
const addDays=(base,n)=>{const d=new Date(base+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return iso(d)}
// Fator de vencimento: base 07/10/1997; a partir de 22/02/2025 recomeça em 1000.
function dueFromFactor(f,today=new Date().toISOString().slice(0,10)){
 if(!f)return ''
 const a=addDays('1997-10-07',f),b=addDays('2025-02-22',f-1000)
 const dist=x=>Math.abs(Date.parse(x)-Date.parse(today))
 return dist(b)<dist(a)?b:a
}
function bankBarcode(code){
 if(code.length===47)code=code.slice(0,4)+code[32]+code.slice(33,47)+code.slice(4,9)+code.slice(10,20)+code.slice(21,31)
 if(code.length!==44||code[0]==='8')return null
 if(mod11(code.slice(0,4)+code.slice(5),1)!==+code[4])throw Error('Código do boleto inválido. Leia ou digite novamente.')
 const bank=code.slice(0,3)
 return {type:'boleto',barcode:code,line:lineFromBarcode(code),bank,bankName:banks[bank]||'Banco '+bank,due:dueFromFactor(+code.slice(5,9)),value:+code.slice(9,19)}
}
function lineFromBarcode(c){
 const f1=c.slice(0,4)+c.slice(19,24),f2=c.slice(24,34),f3=c.slice(34,44)
 return f1+mod10(f1)+f2+mod10(f2)+f3+mod10(f3)+c[4]+c.slice(5,19)
}
function collection(code){
 if(code.length===48){
   const blocks=code.match(/.{12}/g)
   code=blocks.map(b=>b.slice(0,11)).join('')
 }
 if(code.length!==44||code[0]!=='8')return null
 const ref=code[2]
 const dv=['6','7'].includes(ref)?mod10(code.slice(0,3)+code.slice(4)):mod11(code.slice(0,3)+code.slice(4))
 if(dv!==+code[3])throw Error('Código da conta inválido. Leia ou digite novamente.')
 const [segName,sub]=segments[code[1]]||['Conta de consumo','']
 // Algumas empresas colocam o vencimento (AAAAMMDD) logo após o código da empresa.
 let due=''
 const m=code.slice(19,27).match(/^(20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/)
 if(m){const d=`${m[1]}-${m[2]}-${m[3]}`;if(Math.abs(Date.parse(d)-Date.now())<400*86400000)due=d}
 const line=code.match(/.{11}/g).map(b=>b+(['6','7'].includes(ref)?mod10(b):mod11(b))).join('')
 return {type:'conta',barcode:code,line,segment:segName,sub,due,value:['6','8'].includes(ref)?+code.slice(4,15):0}
}
function tlv(text){
 const out={};let i=0
 while(i+4<=text.length){
   const id=text.slice(i,i+2),len=+text.slice(i+2,i+4)
   if(!Number.isInteger(len))break
   out[id]=text.slice(i+4,i+4+len);i+=4+len
 }
 return out
}
function crc16(s){
 let crc=0xFFFF
 for(const ch of new TextEncoder().encode(s)){crc^=ch<<8;for(let k=0;k<8;k++)crc=crc&0x8000?(crc<<1)^0x1021:crc<<1;crc&=0xFFFF}
 return crc.toString(16).toUpperCase().padStart(4,'0')
}
function pix(text){
 const t=String(text).trim()
 if(!t.startsWith('000201'))return null
 if(/6304[0-9A-F]{4}$/i.test(t)&&crc16(t.slice(0,-4)).toUpperCase()!==t.slice(-4).toUpperCase())throw Error('QR Code Pix inválido (verificação falhou). Leia novamente.')
 const f=tlv(t),acc=tlv(f['26']||''),extra=tlv(f['62']||'')
 if(!/br\.gov\.bcb\.pix/i.test(acc['00']||''))return null
 return {type:'pix',code:t,name:(f['59']||'').trim(),city:(f['60']||'').trim(),key:acc['01']||'',dynamic:!!acc['25'],description:acc['02']||'',txid:extra['05']&&extra['05']!=='***'?extra['05']:'',value:f['54']?Math.round(Number(f['54'])*100):0}
}
export function decode(raw){
 const text=String(raw).trim()
 const p=pix(text)
 if(p)return p
 const d=digits(text)
 if(text.replace(/[\d\s.\-]/g,'').length)throw Error('Código não reconhecido. Use o código de barras de um boleto ou um QR Code Pix.')
 const r=bankBarcode(d)||collection(d)
 if(!r)throw Error('Código com '+d.length+' dígitos. Boletos têm 44 (barras), 47 ou 48 (linha digitável).')
 return r
}
export const _test={mod10,mod11,dueFromFactor,crc16,lineFromBarcode}
