// Leitura do contracheque (demonstrativo de pagamento) em PDF e cálculos de folha 2026.
// O PDF é lido no próprio navegador com pdf.js; nada é enviado para fora.
const PDFJS='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/legacy/build/'
let lib=null
async function load(){
 if(lib)return lib
 lib=await import(PDFJS+'pdf.min.mjs')
 lib.GlobalWorkerOptions.workerSrc=PDFJS+'pdf.worker.min.mjs'
 return lib
}
// Itens de texto de cada página: {s, x, y (do topo), w}
export async function textPages(data,pdfjs){
 const L=pdfjs||await load()
 const doc=await L.getDocument({data,isEvalSupported:false,useSystemFonts:true}).promise
 const pages=[]
 for(let i=1;i<=doc.numPages;i++){
   const page=await doc.getPage(i),vp=page.getViewport({scale:1}),tc=await page.getTextContent()
   pages.push(tc.items.filter(t=>t.str).map(t=>({s:t.str,x:t.transform[4],y:vp.height-t.transform[5],w:t.width||0})))
 }
 return pages
}
const isNum=s=>/^-?\d{1,3}(\.\d{3})*,\d{2}$/.test(s.trim())
const cents=s=>Math.round(Number(s.trim().replace(/\./g,'').replace(',','.'))*100)
const isoDate=s=>{const m=s.match(/(\d{2})\/(\d{2})\/(\d{4})/);return m?`${m[3]}-${m[2]}-${m[1]}`:''}
function lines(items){
 const out=[]
 for(const it of [...items].sort((a,b)=>a.y-b.y||a.x-b.x)){
   if(!it.s.trim()&&!out.length)continue
   const l=out.find(l=>Math.abs(l.y-it.y)<=2.5)
   if(l)l.items.push(it);else out.push({y:it.y,items:[it]})
 }
 for(const l of out){l.items.sort((a,b)=>a.x-b.x);l.text=join(l.items);l.items=l.items.filter(x=>x.s.trim()).length?l.items:l.items}
 return out.sort((a,b)=>a.y-b.y)
}
// Junta os pedaços de texto: espaços reais vêm do próprio PDF; distância grande também vira espaço.
function join(items){
 let s='',end=null
 for(const it of items){
   const gap=end===null?0:it.x-end
   if(end!==null&&gap>3.2&&!/\s$/.test(s)&&!/^\s/.test(it.s))s+=' '
   s+=it.s;end=it.x+it.w
 }
 return s.replace(/\s+/g,' ').trim()
}
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
// O PDF separa letras por espaçamento ("A ssistência", "V eiculos"): junta letra isolada à palavra seguinte.
const stop=new Set(['de','da','do','das','dos','e','a','o','as','os','em','no','na','nos','nas','s','p','c','por','com','sem','ao','aos','um','uma','ou'])
const L='a-záéíóúâêôãõçà'
const tidy=s=>{
 let t=s.replace(/\/ /g,'/').replace(new RegExp(`(^|[\\s/.])([A-ZÁÉÍÓÚÂÊÔÃÕÇ]) (?=[${L}]{2})`,'g'),'$1$2')
 for(let k=0;k<4;k++){
   t=t.replace(new RegExp(`([${L}]+) ([${L}]+)`,'g'),(m,a,b)=>{
     const lastA=a,firstB=b
     if(stop.has(lastA.toLowerCase())||stop.has(firstB.toLowerCase()))return m
     return lastA.length<=3||firstB.length<=3?a+b:m
   })
 }
 return t.replace(/\s+/g,' ').trim()
}
const debit=/ASSIST|INSS|IRRF|IMPOSTO|I\.R\.|ASSIST|PLANO|ODONT|TICKET|VALE|CONVENIO|EMPREST|CONSIG|CONTRIB|DESC|ADIANT|PENS|FALTA|ATRASO|SINDIC|MENSALIDADE/
export function parsePayslip(pages){
 const items=new Map(),res={ref:'',pay:'',adm:'',employer:'',account:'',bank:'',items:[],totals:{}}
 for(const page of pages){
   const ls=lines(page)
   // Coluna de descontos: cabeçalho "Descontos" (não o "Total Descontos" do rodapé), o mais próximo acima da linha.
   const heads=page.filter(x=>/^\s*Descontos\s*$/.test(x.s)).sort((a,b)=>a.y-b.y)
   const descAt=y=>{const h=heads.filter(x=>x.y<=y+1).at(-1)||heads[0];return h?h.x:null}
   for(const [i,l] of ls.entries()){
     const t=l.text,tight=t.replace(/\s+/g,'')
     const ref=tight.match(/Folha\D*?de(\d{2})\/(\d{4})/i);if(ref&&!res.ref)res.ref=`${ref[2]}-${ref[1]}`
     const descX=descAt(l.y)
     if(/quita/i.test(t)&&!res.pay)res.pay=isoDate(t)
     const adm=t.match(/Adm:\s*(\d{2}\/\d{2}\/\d{4})/);if(adm)res.adm=isoDate(adm[1])
     const acc=t.match(/Depositado na Conta:\s*([\d.-]+)/);if(acc)res.account=acc[1]
     const bank=t.match(/Banco\s+(.+?)\s*-\s*Ag/);if(bank)res.bank=bank[1].trim()
     if(!res.employer){const left=l.items.filter(x=>x.x<290);const lt=join(left);if(/Ltda|S\/A|S\.A\.|EIRELI|\bME\b/i.test(lt))res.employer=lt.replace(/^M\s*\.\s*/,'M. ').replace(/\s+/g,' ').trim()}
     // Linha de verba: código de 3 a 6 dígitos no começo, descrição, quantidade e valor.
     const first=l.items.find(x=>x.s.trim())
     if(!first)continue
     if(/^\d{3,6}$/.test(first.s.trim())&&first.x<90){
       const desc=tidy(join(l.items.filter(x=>x!==first&&x.x>=85&&x.x<295&&!isNum(x.s))))
       const vals=l.items.filter(x=>x.x>=370&&isNum(x.s))
       if(!desc||!vals.length)continue
       const v=vals.at(-1),qty=l.items.find(x=>x.x>=295&&x.x<370&&isNum(x.s))
       const kind=descX!==null?(v.x+v.w>descX+8?'D':'V'):(debit.test(fold(desc))&&!/ESTORNO|DEVOLU/.test(fold(desc))?'D':'V')
       const it={code:first.s.trim(),desc,qty:qty?qty.s.trim():'',value:cents(v.s),kind}
       items.set([it.code,it.desc,it.value,it.kind].join('|'),it)
     }
     // Rodapé: rótulos numa linha e valores na seguinte.
     if(/TotalV\s*enc/i.test(tight)){
       const labels=l.items.map(x=>({s:fold(x.s).replace(/\s+/g,''),c:x.x+x.w/2}))
       const next=ls.slice(i+1).find(n=>n.y-l.y>4&&n.y-l.y<22)
       if(next)for(const x of next.items.filter(x=>isNum(x.s))){
         const c=x.x+x.w/2,lab=labels.reduce((a,b)=>Math.abs(b.c-c)<Math.abs(a.c-c)?b:a)
         const key=/TOTALVENC/.test(lab.s)?'v':/TOTALDESC/.test(lab.s)?'d':/FGTS/.test(lab.s)?'fgts':/BASEINSS/.test(lab.s)?'baseInss':/BASEIR/.test(lab.s)?'baseIrrf':/SAL/.test(lab.s)?'salary':''
         if(key)res.totals[key]=cents(x.s)
       }
     }
     if(/L\s*[ií]\s*q\s*u\s*i\s*d\s*o/i.test(t)){
       const lab=l.items.find(x=>/L\s*[ií]/i.test(x.s))
       const near=ls.filter(n=>n.y>=l.y-1&&n.y-l.y<20).flatMap(n=>n.items).filter(x=>isNum(x.s)&&x.x>=(lab?lab.x-60:420))
       if(near.length)res.totals.net=cents(near[0].s)
     }
   }
 }
 res.items=[...items.values()]
 // Conferência com os totais impressos; se não bater, tenta pela descrição.
 const sum=k=>res.items.filter(i=>i.kind===k).reduce((a,b)=>a+b.value,0)
 const ok=()=>res.totals.v===undefined||sum('V')===res.totals.v&&sum('D')===res.totals.d
 if(!ok())for(const i of res.items)i.kind=debit.test(fold(i.desc))&&!/ESTORNO|DEVOLU|EST\.?\s*PROV/.test(fold(i.desc))?'D':'V'
 res.check={v:sum('V'),d:sum('D'),ok:ok(),netOk:res.totals.net===undefined||sum('V')-sum('D')===res.totals.net}
 if(!res.ref&&res.pay)res.ref=res.pay.slice(0,7)
 return res
}
// Em qual entrada/despesa cada verba entra.
export function groupOf(it){
 const d=fold(it.desc)
 if(it.kind==='V'){
   if(/COMISS|DSR|REPOUSO S/.test(d))return {category:'Comissões',sub:'Comissões',label:'Comissão'}
   if(/BONUS|PREMI|PLR|PARTICIPA|GRATIF/.test(d))return {category:'Bônus',sub:'Bônus e PLR',label:'Bônus'}
   if(/ESTORNO|DEVOLU|REEMBOLS|EST\.?PROV/.test(d))return {category:'Outras receitas',sub:'Reembolsos e estornos',label:'Estorno'}
   if(/FERIAS|ABONO/.test(d))return {category:'Salário',sub:'Férias',label:'Férias'}
   if(/13|DECIMO/.test(d))return {category:'Salário',sub:'13º salário',label:'13º'}
   if(/ADIANT/.test(d))return {category:'Salário',sub:'Adiantamento',label:'Adiantamento'}
   return {category:'Salário',sub:'Salário',label:'Salário'}
 }
 if(/INSS/.test(d))return {category:'Despesas Pessoais',sub:'Previdência (INSS)',label:'INSS'}
 if(/IRRF|IMPOSTO|I\.R\./.test(d))return {category:'Despesas Pessoais',sub:'Imposto de renda retido',label:'IR'}
 if(/MEDIC|HOSPIT|PLANO|SAUDE/.test(d))return {category:'Despesas Pessoais',sub:'Plano de saúde',label:'Saúde'}
 if(/ODONT/.test(d))return {category:'Despesas Pessoais',sub:'Consultas, exames e dentista',label:'Odonto'}
 if(/TICKET|ALIMENT|REFEI|VALE/.test(d))return {category:'Despesas Pessoais',sub:'Vale-alimentação e refeição',label:'Alimentação'}
 if(/EMPREST|CONSIG/.test(d))return {category:'Despesas Pessoais',sub:'Empréstimos pessoais',label:'Empréstimo'}
 return {category:'Despesas Pessoais',sub:'Descontos em folha',label:'Desconto'}
}

// ---------- Cálculo da folha 2026 ----------
// INSS: Portaria Interministerial MPS/MF nº 13/2026 (progressivo, teto R$ 8.475,55).
export const inssTable=[[162100,750],[290284,900],[435427,1200],[847555,1400]]
export function inss(gross){
 let prev=0,tax=0
 for(const [lim,rate] of inssTable){
   if(gross<=prev)break
   tax+=(Math.min(gross,lim)-prev)*rate/10000;prev=lim
 }
 return Math.floor(tax+1e-9) // folha arredonda para baixo (confere com o holerite)
}
// IRRF mensal 2026 (Lei 15.191/2025) + redução da Lei 15.270/2025.
const irTable=[[242880,0,0],[282665,750,18216],[375105,1500,39416],[466468,2250,67549],[Infinity,2750,90873]]
export function irrf(gross,inssValue,dependents=0){
 const deductions=Math.max(inssValue+dependents*18959,60720)
 const base=Math.max(0,gross-deductions)
 const [,rate,ded]=irTable.find(([lim])=>base<=lim)
 let tax=Math.max(0,Math.round(base*rate/10000-ded))
 let red=0
 if(gross<=500000)red=Math.min(tax,31289)
 else if(gross<=735000)red=Math.max(0,Math.round(97862-0.133145*gross))
 tax=Math.max(0,tax-Math.min(red,tax))
 return {base,tax}
}
export function payroll({salary=0,commission=0,bonus=0,other=0,dependents=0}){
 const gross=salary+commission+bonus
 const i=inss(gross),ir=irrf(gross,i,dependents)
 return {gross,inss:i,irrf:ir.tax,irBase:ir.base,fgts:Math.round(gross*0.08),net:gross-i-ir.tax-other}
}
