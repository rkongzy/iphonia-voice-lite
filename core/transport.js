import {VoiceError} from './request.js';
import {audioKind} from '../upstream/audio-bytes.js';
export const abortError=()=>new DOMException('已停止','AbortError');
export function raceAbort(promise,signal){if(signal.aborted)return Promise.reject(signal.reason||abortError());return new Promise((resolve,reject)=>{const abort=()=>reject(signal.reason||abortError());signal.addEventListener('abort',abort,{once:true});Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});}
export async function fetchAudio(request,key,{signal,fetcher=globalThis.fetch,timeoutMs=120000,maxBytes=32*1024*1024,onSent=()=>{}}={}){
 if(!String(key??'').trim())throw new VoiceError('KEY','请先填写 Fish API Key');
 if(signal?.aborted)throw signal.reason||abortError();
 const controller=new AbortController();const parent=()=>controller.abort(signal.reason||abortError());signal?.addEventListener('abort',parent,{once:true});
 const ms=Math.max(1,Math.min(300000,Number(timeoutMs)||120000));
 const timer=setTimeout(()=>controller.abort(new VoiceError('TIMEOUT','语音请求超时；上游可能已扣费，不会自动重试',true)),ms);
 let sent=false,reader,body;
 try{
  sent=true;onSent();
  const response=await raceAbort(fetcher(request.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,...request.headers},body:JSON.stringify(request.body),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal}),controller.signal);
  body=response.body;
  if(!response.ok)throw new VoiceError('HTTP_'+response.status,`语音服务返回 HTTP ${response.status}；未自动重试`,response.status>=500||response.status===408);
  const announced=Number(response.headers.get('Content-Length'));
  if(announced>maxBytes)throw new VoiceError('AUDIO_SIZE','音频超过本版大小上限；不要重复生成',true);
  const chunks=[];let length=0;
  if(response.body?.getReader){reader=response.body.getReader();while(true){const part=await raceAbort(reader.read(),controller.signal);if(part.done)break;length+=part.value.byteLength;if(length>maxBytes)throw new VoiceError('AUDIO_SIZE','音频超过本版大小上限；不要重复生成',true);chunks.push(part.value);}}
  else {const bytes=new Uint8Array(await raceAbort(response.arrayBuffer(),controller.signal));length=bytes.length;if(length>maxBytes)throw new VoiceError('AUDIO_SIZE','音频超过本版大小上限',true);chunks.push(bytes);}
  const bytes=new Uint8Array(length);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}
  const kind=audioKind(bytes);if(!length||!['mp3','wav','flac','ogg','m4a'].includes(kind))throw new VoiceError('AUDIO','服务未返回可识别音频；不要重复生成',true);
  return new Blob([bytes],{type:kind==='wav'?'audio/wav':kind==='mp3'?'audio/mpeg':kind==='ogg'?'audio/ogg':kind==='flac'?'audio/flac':'audio/mp4'});
 }catch(error){
  if(error instanceof VoiceError)throw error;
  if(controller.signal.reason instanceof VoiceError)throw controller.signal.reason;
  if(sent)throw new VoiceError('OUTCOME_UNKNOWN',signal?.aborted?'已停止；已发送的请求可能仍执行，不会自动重发':'连接或下载中断，结果未知；上游可能已扣费，不会自动重发',true);
  throw abortError();
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',parent);try{if(reader)void reader.cancel().catch(()=>{});else if(body&&!body.locked)void body.cancel().catch(()=>{});}catch{}controller.abort();}
}
