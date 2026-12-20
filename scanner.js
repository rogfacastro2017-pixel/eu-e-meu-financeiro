// Leitor pela câmera. Usa o leitor nativo do navegador (Chrome no Android) e, quando
// não existe (iPhone), carrega a biblioteca ZXing sob demanda.
const ZXING='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js'
let stream=null,zx=null,timer=0,stopped=true

async function nativeDetector(kind){
 if(!('BarcodeDetector' in window))return null
 const wanted=kind==='pix'?['qr_code']:['itf','code_128','qr_code']
 const ok=await BarcodeDetector.getSupportedFormats?.().catch(()=>[])||[]
 const formats=wanted.filter(f=>ok.includes(f))
 return formats.length?new BarcodeDetector({formats}):null
}
function loadZxing(){
 if(window.ZXing)return Promise.resolve(window.ZXing)
 return new Promise((resolve,reject)=>{
   const s=document.createElement('script');s.src=ZXING
   s.onload=()=>resolve(window.ZXing)
   s.onerror=()=>reject(Error('Não foi possível carregar o leitor. Confira a internet ou digite o código.'))
   document.head.append(s)
 })
}
function hints(Z,kind){
 const h=new Map()
 h.set(Z.DecodeHintType.POSSIBLE_FORMATS,kind==='pix'?[Z.BarcodeFormat.QR_CODE]:[Z.BarcodeFormat.ITF,Z.BarcodeFormat.CODE_128,Z.BarcodeFormat.QR_CODE])
 h.set(Z.DecodeHintType.TRY_HARDER,true)
 return h
}
// Lê continuamente até onCode devolver true (código aceito) ou stop().
export async function start(video,kind,onCode,onError){
 stop();stopped=false
 check(navigator.mediaDevices?.getUserMedia,'Este navegador não libera a câmera. Use a opção de foto ou digite o código.')
 const detector=await nativeDetector(kind)
 if(detector){
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false})
   if(stopped){stop();return}
   video.srcObject=stream;video.setAttribute('playsinline','');await video.play()
   const loop=async()=>{
     if(stopped)return
     try{
       const found=await detector.detect(video)
       for(const f of found)if(await onCode(f.rawValue)){stop();return}
     }catch(e){onError?.(e)}
     timer=setTimeout(loop,250)
   }
   loop();return
 }
 const Z=await loadZxing()
 if(stopped)return
 zx=new Z.BrowserMultiFormatReader(hints(Z,kind),250)
 await zx.decodeFromConstraints({video:{facingMode:{ideal:'environment'}},audio:false},video,async(result)=>{
   if(stopped||!result)return
   if(await onCode(result.getText()))stop()
 })
}
export function stop(){
 stopped=true;clearTimeout(timer)
 try{zx?.reset()}catch{}
 zx=null
 if(stream){for(const t of stream.getTracks())t.stop();stream=null}
}
// Foto tirada pelo celular (ou imagem salva): tenta ler o código nela.
export async function fromImage(file,kind){
 const detector=await nativeDetector(kind)
 if(detector){
   const bmp=await createImageBitmap(file)
   const found=await detector.detect(bmp)
   return found.map(f=>f.rawValue)
 }
 const Z=await loadZxing()
 const url=URL.createObjectURL(file)
 try{
   const r=await new Z.BrowserMultiFormatReader(hints(Z,kind)).decodeFromImageUrl(url)
   return [r.getText()]
 }catch{return []}finally{URL.revokeObjectURL(url)}
}
function check(ok,msg){if(!ok)throw Error(msg)}
