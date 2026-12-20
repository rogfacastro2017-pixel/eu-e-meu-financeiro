// Relatórios em PDF (gerados no próprio aparelho, sem enviar dados para fora).
// Recebe um "spec" já calculado pelo app e desenha: cabeçalho, quadro-resumo, gráficos e tabelas.
const LIB='https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'
let loading
function lib(){
 if(window.PDFLib)return Promise.resolve(window.PDFLib)
 return loading??=new Promise((ok,bad)=>{const s=document.createElement('script');s.src=LIB;s.onload=()=>ok(window.PDFLib);s.onerror=()=>{loading=null;bad(Error('Não foi possível carregar o gerador de PDF. Verifique a internet e tente de novo.'))};document.head.append(s)})
}
// Fontes padrão do PDF usam WinAnsi: troca o que não existe nela.
const extra='€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'
const clean=s=>String(s??'').replace(/→/g,'->').replace(/[✓✔]/g,'ok').replace(/\s+/g,' ').split('').map(c=>c.charCodeAt(0)<256||extra.includes(c)?c:'?').join('')
const hex=h=>{const n=parseInt(h.slice(1),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]}

export async function buildPdf(spec){
 const {PDFDocument,StandardFonts,rgb}=await lib()
 const doc=await PDFDocument.create()
 doc.setTitle(clean(spec.title));doc.setAuthor('Eu e Meu Financeiro');doc.setCreator('Eu e Meu Financeiro')
 const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold)
 const W=595.28,H=841.89,M=36,inner=W-2*M
 const C={ink:rgb(...hex('#18283f')),muted:rgb(...hex('#59697f')),line:rgb(...hex('#e3e9f0')),accent:rgb(...hex('#08745e')),soft:rgb(...hex('#def6ed')),red:rgb(...hex('#b73a4d')),green:rgb(...hex('#16ab89')),blue:rgb(...hex('#6485ef')),gold:rgb(...hex('#94600a')),white:rgb(1,1,1),band:rgb(...hex('#f3f6fa'))}
 let page,y
 const pages=[]
 const newPage=()=>{page=doc.addPage([W,H]);pages.push(page);y=H-M
   page.drawRectangle({x:0,y:H-6,width:W,height:6,color:C.accent})
   page.drawText(clean(spec.title),{x:M,y:H-24,size:8,font,color:C.muted})
   y=H-44}
 const need=h=>{if(y-h<M+20)newPage()}
 const width=(t,s,f=font)=>f.widthOfTextAtSize(clean(t),s)
 const fit=(t,s,max,f=font)=>{t=clean(t);if(width(t,s,f)<=max)return t;while(t.length>1&&width(t+'…',s,f)>max)t=t.slice(0,-1);return t+'…'}
 const wrap=(t,s,max,f=font)=>{const out=[];let line='';for(const w of clean(t).split(' ')){const tryL=line?line+' '+w:w;if(width(tryL,s,f)>max&&line){out.push(line);line=w}else line=tryL}if(line)out.push(line);return out}
 const text=(t,x,yy,o={})=>page.drawText(clean(t),{x,y:yy,size:o.size||9,font:o.bold?bold:font,color:o.color||C.ink})
 const right=(t,x,yy,o={})=>text(t,x-width(t,o.size||9,o.bold?bold:font),yy,o)
 const para=(t,o={})=>{const s=o.size||9;for(const l of wrap(t,s,inner,o.bold?bold:font)){need(s+4);text(l,M,y-s,{...o,size:s});y-=s+4}}
 const h1=t=>{need(40);y-=8;text(t,M,y-16,{size:15,bold:true});y-=24;page.drawLine({start:{x:M,y},end:{x:W-M,y},thickness:1,color:C.line});y-=10}
 const h2=(t,sub)=>{need(56);y-=6;text(t,M,y-12,{size:12,bold:true,color:C.accent});if(sub)right(sub,W-M,y-12,{size:9,color:C.muted});y-=20}

 // Capa / cabeçalho
 newPage()
 page.drawRectangle({x:M,y:y-74,width:inner,height:74,color:C.accent})
 text('Eu e Meu Financeiro',M+16,y-24,{size:10,color:C.white})
 text(spec.title,M+16,y-46,{size:18,bold:true,color:C.white})
 text(spec.subtitle||'',M+16,y-64,{size:9,color:C.white})
 y-=90

 // Quadro-resumo em cartões
 if(spec.summary?.length){
   const cols=3,gap=8,cw=(inner-gap*(cols-1))/cols,ch=46
   spec.summary.forEach((s,i)=>{
     if(i%cols===0){need(ch+gap);if(i)y-=gap}
     const x=M+(i%cols)*(cw+gap),top=y
     page.drawRectangle({x,y:top-ch,width:cw,height:ch,color:C.band,borderColor:C.line,borderWidth:.6})
     text(fit(s[0],8,cw-16),x+8,top-15,{size:8,color:C.muted})
     text(fit(s[1],13,cw-16,bold),x+8,top-34,{size:13,bold:true,color:C[s[2]]||C.ink})
     if(i%cols===cols-1||i===spec.summary.length-1)y-=ch
   })
   y-=10
 }
 for(const n of spec.notes||[])para(n,{size:8,color:C.muted})

 // Gráfico de barras: entradas x despesas por mês
 if(spec.monthly?.length){
   h2('Evolução mensal','Entradas x despesas')
   const ch=150;need(ch+30)
   const top=y,base=top-ch,n=spec.monthly.length,max=Math.max(1,...spec.monthly.flatMap(m=>[m[1],m[2]]))
   const slot=inner/n,bw=Math.min(16,slot*.34)
   for(let k=0;k<=4;k++){const yy=base+ch*k/4;page.drawLine({start:{x:M,y:yy},end:{x:W-M,y:yy},thickness:.4,color:C.line})}
   spec.monthly.forEach(([lab,a,b],i)=>{
     const cx=M+slot*i+slot/2
     if(a)page.drawRectangle({x:cx-bw-1,y:base,width:bw,height:ch*a/max,color:C.green})
     if(b)page.drawRectangle({x:cx+1,y:base,width:bw,height:ch*b/max,color:C.blue})
     const step=Math.ceil(n/14)
     if(i%step===0){const l=fit(lab,7,slot*step-2);text(l,cx-width(l,7)/2,base-10,{size:7,color:C.muted})}
   })
   right('maior valor no gráfico: '+spec.money(max),W-M,base-22,{size:7,color:C.muted})
   y=base-22
   page.drawRectangle({x:M,y:y+1,width:8,height:8,color:C.green});text('Entradas',M+12,y+2,{size:8})
   page.drawRectangle({x:M+70,y:y+1,width:8,height:8,color:C.blue});text('Despesas',M+82,y+2,{size:8})
   y-=14
 }

 // Rosca: despesas por tipo
 if(spec.types?.length){
   const colors=['#16ab89','#6485ef','#f6ae49','#f07577','#956cd9','#42adcd','#da739b','#68b450','#ab8562','#758697'].map(h=>rgb(...hex(h)))
   const parts=spec.types.length>10?[...spec.types.slice(0,9),['Demais tipos',spec.types.slice(9).reduce((s,x)=>s+x[1],0)]]:spec.types
   const total=parts.reduce((s,x)=>s+x[1],0)
   h2(spec.typesTitle||'Despesas por tipo','Total '+spec.money(total))
   const R=70,r=40,boxH=Math.max(2*R+10,parts.length*15+10);need(boxH)
   const cx=M+R+6,cy=y-R-4
   let a0=Math.PI/2
   parts.forEach(([,v],i)=>{
     if(!v)return
     const a1=a0+2*Math.PI*v/total,large=a1-a0>Math.PI?1:0
     const P=(rad,ang)=>`${(rad*Math.cos(ang)).toFixed(2)} ${(-rad*Math.sin(ang)).toFixed(2)}`
     const path=parts.filter(x=>x[1]).length===1?`M ${R} 0 A ${R} ${R} 0 1 0 ${-R} 0 A ${R} ${R} 0 1 0 ${R} 0 M ${r} 0 A ${r} ${r} 0 1 1 ${-r} 0 A ${r} ${r} 0 1 1 ${r} 0 Z`
       :`M ${P(R,a0)} A ${R} ${R} 0 ${large} 0 ${P(R,a1)} L ${P(r,a1)} A ${r} ${r} 0 ${large} 1 ${P(r,a0)} Z`
     page.drawSvgPath(path,{x:cx,y:cy,color:colors[i%colors.length]})
     a0=a1
   })
   let ly=y-10;const lx=M+2*R+30,lw=W-M-lx
   parts.forEach(([name,v],i)=>{
     page.drawRectangle({x:lx,y:ly-7,width:8,height:8,color:colors[i%colors.length]})
     text(fit(name,8.5,lw-150),lx+13,ly-6,{size:8.5})
     right(spec.money(v),W-M-40,ly-6,{size:8.5,bold:true})
     right((100*v/total).toFixed(1).replace('.',',')+'%',W-M,ly-6,{size:8,color:C.muted})
     ly-=15
   })
   y-=boxH+6
 }

 // Tabelas
 const table=(cols,rows,o={})=>{
   const total=cols.reduce((s,c)=>s+c.w,0),scale=inner/total,ws=cols.map(c=>c.w*scale)
   const head=(first)=>{need(first?18+14*Math.min(4,rows.length):18);page.drawRectangle({x:M,y:y-16,width:inner,height:16,color:C.band});let x=M;cols.forEach((c,i)=>{const t=fit(c.t,7.5,ws[i]-6,bold);c.r?right(t,x+ws[i]-4,y-11,{size:7.5,bold:true,color:C.muted}):text(t,x+4,y-11,{size:7.5,bold:true,color:C.muted});x+=ws[i]});y-=18}
   head(true)
   rows.forEach((row,ri)=>{
     if(y-14<M+20){newPage();head()}
     let x=M
     if(row.strong)page.drawRectangle({x:M,y:y-13,width:inner,height:14,color:C.soft})
     cols.forEach((c,i)=>{const v=row.cells[i],col=row.colors?.[i]?C[row.colors[i]]:C.ink,t=fit(v,8,ws[i]-6,row.strong?bold:font);c.r?right(t,x+ws[i]-4,y-10,{size:8,color:col,bold:row.strong}):text(t,x+4,y-10,{size:8,color:col,bold:row.strong});x+=ws[i]})
     y-=14
     if(ri<rows.length-1&&!row.strong)page.drawLine({start:{x:M,y:y+1},end:{x:W-M,y:y+1},thickness:.3,color:C.line})
   })
   y-=8
 }
 for(const s of spec.sections||[]){
   if(s.page)newPage()
   if(s.h1)h1(s.h1)
   if(s.title)h2(s.title,s.sub)
   for(const n of s.notes||[])para(n,{size:8.5,color:C.muted})
   if(s.rows?.length)table(s.cols,s.rows)
   else if(s.empty)para(s.empty,{size:8.5,color:C.muted})
 }

 // Rodapé
 pages.forEach((p,i)=>{p.drawText(clean(`${spec.footer||''}  ·  página ${i+1} de ${pages.length}`),{x:M,y:18,size:7,font,color:C.muted})})
 return new Blob([await doc.save()],{type:'application/pdf'})
}

export function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),60000)
 return url
}
