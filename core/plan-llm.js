// Slim text-model path for 回复后单独配音 planning. Ports customRequest / tavernProfileRequest
// from upstream core/llm.js without the 引擎 wallet, presets list, tavern /proxy/, or ledger.
import {askHost} from './voice-plan.js';
import {checkedPlanUrl} from './request.js';
import {normalizePlanModel} from './settings.js';
import {MISSING_GENERATE_RAW} from './plan-settings.js';

export const answerRoom=(asked,own)=>Math.max(Number(asked)||0,Number(own)||0)||undefined;

// idle: silence allowed while streaming; timeout: non-stream wait; whole: hard cap. Same windows as upstream llm.js.
export const PLAN_LIMITS=Object.freeze({idle:180000,whole:900000,timeout:600000});

function durationText(ms){const n=Number(ms)||0;if(n>=60000)return Math.round(n/60000)+' 分钟';if(n>=1000)return Math.round(n/1000)+' 秒';return n+' 毫秒';}
export function tooSlow(stream,all,limits=PLAN_LIMITS){
 return Error(all?`文字模型：这次请求超过 ${durationText(limits.whole)} 了，停下了`
  :stream?`文字模型：等太久了，接口 ${durationText(limits.idle)} 没有再发来任何内容`
  :`文字模型：等太久了，等了 ${durationText(limits.timeout)} 接口还没写完`);
}

function redact(text,key){let s=String(text||'');if(key)s=s.split(String(key)).join('[redacted]');return s.slice(0,300);}

export function timeoutSignal(ms){
 const ac=new AbortController(),err=Object.assign(Error('请求超时'),{name:'TimeoutError'});
 const timer=setTimeout(()=>ac.abort(err),ms);
 const dispose=()=>clearTimeout(timer);
 ac.signal.addEventListener('abort',dispose,{once:true});
 return {signal:ac.signal,dispose};
}

export function joinSignals(signals){
 const list=[...signals].filter(Boolean);
 if(!list.length)return undefined;
 if(list.length===1)return list[0];
 if(typeof AbortSignal.any==='function')return AbortSignal.any(list);
 const ac=new AbortController();
 const forward=s=>{if(!ac.signal.aborted)ac.abort(s.reason||Object.assign(Error('已停止'),{name:'AbortError'}));};
 for(const s of list){if(s.aborted){forward(s);break;}s.addEventListener('abort',()=>forward(s),{once:true});}
 return ac.signal;
}

export function planControl({signal,stream=false,limits=PLAN_LIMITS}={}){
 const used={idle:limits.idle??PLAN_LIMITS.idle,whole:limits.whole??PLAN_LIMITS.whole,timeout:limits.timeout??PLAN_LIMITS.timeout};
 const idle=new AbortController();
 let timer=0;
 const wait=stream?used.idle:used.timeout;
 const alive=()=>{clearTimeout(timer);timer=setTimeout(()=>idle.abort(Object.assign(Error('请求超时'),{name:'TimeoutError'})),wait);};
 const whole=timeoutSignal(used.whole);
 const combined=joinSignals([idle.signal,whole.signal,signal]);
 alive();
 const late=()=>{
  if(signal?.aborted)return Object.assign(Error('已停止'),{name:'AbortError'});
  return tooSlow(stream,!!whole.signal.aborted,used);
 };
 const dispose=()=>{clearTimeout(timer);whole.dispose();};
 return {signal:combined,alive,late,dispose,limits:used};
}

export function asMessages(prompt){
 if(Array.isArray(prompt))return prompt.filter(m=>m&&typeof m.content==='string').map(m=>({role:['system','user','assistant'].includes(m.role)?m.role:'user',content:m.content}));
 return [{role:'user',content:String(prompt??'')}];
}

export function chatBody(text,prompt,responseLength){
 if(!String(text?.model||'').trim())throw Error('请先填写规划模型名');
 return {model:text.model,messages:asMessages(prompt),temperature:text.temperature,max_tokens:answerRoom(responseLength,text.maxTokens),stream:false};
}

export function replyText(json){
 const choice=json?.choices?.[0];
 const content=choice?.message?.content??choice?.text;
 if(Array.isArray(content))return content.map(part=>typeof part==='string'?part:part?.text||'').join('');
 if(typeof content==='string')return content;
 throw Error('接口返回的内容里没有回复文字');
}

export function chunkText(json){
 const choice=json?.choices?.[0];
 if(choice){
  const part=choice.delta?.content??choice.message?.content??choice.text;
  if(Array.isArray(part))return part.map(p=>typeof p==='string'?p:p?.text||'').join('');
  return typeof part==='string'?part:'';
 }
 if(json?.type==='content_block_delta')return typeof json.delta?.text==='string'?json.delta.text:'';
 const parts=json?.candidates?.[0]?.content?.parts;
 if(Array.isArray(parts))return parts.filter(p=>!p?.thought).map(p=>p?.text||'').join('');
 return '';
}

async function streamText(response,info={}){
 const reader=response.body?.getReader?.();
 const decoder=new TextDecoder();
 let buffer='',text='',raw='',events=false;
 const take=block=>{
  const data=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('');
  if(data)events=true;else if(!events&&raw.length<4_000_000)raw+=block+'\n\n';
  if(!data||data==='[DONE]')return;
  let json;try{json=JSON.parse(data);}catch{return;}
  const message=json?.error?.message||(typeof json?.error==='string'?json.error:'');
  if(message)throw Error(redact(message,info.key));
  info.alive?.();
  const choice=json?.choices?.[0];
  if(choice?.delta?.reasoning_content||choice?.delta?.reasoning||json?.candidates?.[0]?.content?.parts?.some?.(p=>p?.thought))info.thought=true;
  if(choice?.finish_reason)info.finish=choice.finish_reason;
  text+=chunkText(json);
 };
 const end=()=>{info.raw=events?'':raw.trim();return text;};
 if(!reader){for(const block of (await response.text()).split(/\r?\n\r?\n/))take(block);return end();}
 for(;;){
  const {done,value}=await reader.read();
  buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
  const blocks=buffer.split(/\r?\n\r?\n/);
  buffer=done?'':blocks.pop();
  for(const block of blocks)take(block);
  if(done){if(buffer)take(buffer);return end();}
 }
}

export function failure(status,body,key=''){
 let detail='';
 try{const json=typeof body==='string'?JSON.parse(body):body;detail=json?.error?.message||json?.message||json?.detail||'';}catch{detail=String(body||'');}
 detail=redact(detail,key);
 const reason={401:'密钥无效或已过期',403:'这个密钥没有权限',404:'地址或模型名不对',408:'接口超时了',413:'请求内容太长',429:'请求太频繁或额度用完了',500:'接口服务出错了',502:'接口服务暂时不可用',503:'接口服务暂时不可用'}[status]||`接口返回错误 ${status}`;
 return Error(`文字模型：${reason}${detail?'（'+detail+'）':''}`);
}

function thoughtOnly(finish){return Error(finish==='length'?'文字模型：模型把能写的长度都用在思考上了，没写出回复。可以把「最长回复」调大。':'文字模型：模型只写了思考，没写回复。');}

export const CONNECT_FAIL='文字模型：连不上这个接口。可能是地址写错了，或者这个接口不允许网页直接访问（CORS）。Android TauriTavern 没有酒馆 /proxy/ 转发，请使用允许 CORS 的 HTTPS 接口。';

function isAbort(error){return error?.name==='AbortError'||error?.name==='TimeoutError';}

export async function customRequest({text,key,prompt,responseLength,fetch:send=globalThis.fetch,signal,limits=PLAN_LIMITS}={}){
 const used=text?.limits||limits;
 const base=checkedPlanUrl(text.url,text.allowLoopback===true);
 const body=chatBody(text,prompt,responseLength);
 const post=async stream=>{
  const ctl=planControl({signal,stream,limits:used});
  let response;
  try{
   response=await send(base+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify({...body,stream}),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctl.signal});
  }catch(error){
   ctl.dispose();
   if(isAbort(error))throw ctl.late();
   throw Error(CONNECT_FAIL);
  }
  const read=async work=>{
   try{ctl.alive();return await work(ctl.alive);}
   catch(error){if(isAbort(error))throw ctl.late();throw error;}
   finally{ctl.dispose();}
  };
  return {response,read};
 };
 const fromJson=async raw=>{
  let json;try{json=JSON.parse(raw);}catch{throw Error('文字模型：接口返回的不是 JSON，地址可能填错了');}
  let reply='';
  try{reply=replyText(json);}catch{/* no text */}
  const choice=json?.choices?.[0];
  if(reply.trim())return reply;
  if(choice?.message?.reasoning_content||choice?.message?.reasoning)throw thoughtOnly(choice.finish_reason);
  return '';
 };
 const first=await post(true);
 if(!first.response.ok){
  const raw=await first.read(()=>first.response.text());
  if(!(first.response.status===400||first.response.status===422)||!/stream/i.test(raw))throw failure(first.response.status,raw,key);
 }else if(/json/i.test(first.response.headers?.get?.('content-type')||'')){
  const reply=await fromJson(await first.read(()=>first.response.text()));
  if(reply)return reply;
 }else{
  const info={key};
  const reply=await first.read(alive=>streamText(first.response,Object.assign(info,{alive,key})));
  if(reply.trim())return reply;
  if(info.thought)throw thoughtOnly(info.finish);
  if(info.raw){const plain=await fromJson(info.raw);if(plain)return plain;}
 }
 const second=await post(false);
 const raw=await second.read(()=>second.response.text());
 if(!second.response.ok)throw failure(second.response.status,raw,key);
 const reply=await fromJson(raw);
 if(!reply)throw Error('文字模型：接口没有返回内容（流式请求和普通请求都试过了）');
 return reply;
}

export function listConnectionProfiles(context){
 const svc=context?.ConnectionManagerRequestService;
 if(typeof svc?.sendRequest!=='function')return {available:false,profiles:[]};
 let profiles=[];
 try{
  const list=svc.getSupportedProfiles?.();
  if(Array.isArray(list))profiles=list.filter(p=>p&&p.id!=null).map(p=>({id:String(p.id),name:String(p.name||p.id),model:String(p.model||'')}));
 }catch{profiles=[];}
 return {available:true,profiles};
}

export async function profileRequest({context,text,prompt,responseLength,signal,limits=PLAN_LIMITS}={}){
 const used=text?.limits||limits;
 const svc=context?.ConnectionManagerRequestService;
 if(typeof svc?.sendRequest!=='function')throw Error('当前酒馆版本不支持连接配置（Connection Manager）。请改用「酒馆当前模型」或「自定义接口」。');
 const id=String(text?.profile||'').trim();
 if(!id)throw Error('请先选择一个酒馆连接配置');
 let profile=null;
 try{profile=svc.getProfile?.(id)||svc.getSupportedProfiles?.()?.find(p=>String(p.id)===id)||null;}catch{profile=null;}
 if(!profile)throw Error('找不到所选的酒馆连接配置，可能已在酒馆里删除，请重新选择');
 const messages=asMessages(prompt);
 const maxTokens=answerRoom(responseLength,text.maxTokens)||1200;
 const override={temperature:text.temperature,max_tokens:maxTokens};
 let promptArg=messages;
 try{
  const apiMap=context.CONNECT_API_MAP?.[profile.api];
  if(apiMap?.selected==='textgenerationwebui'&&typeof svc.constructPrompt==='function')promptArg=svc.constructPrompt(messages,id);
 }catch{/* fall back to message array */}
 const ask=async stream=>{
  const ctl=planControl({signal,stream,limits:used});
  try{
   const res=await svc.sendRequest(id,promptArg,maxTokens,{stream,signal:ctl.signal,extractData:true,includePreset:false,includeInstruct:true},override);
   if(typeof res==='function'){
    let content='';
    for await(const chunk of res()){
     if(ctl.signal?.aborted)throw ctl.late();
     ctl.alive();
     if(typeof chunk?.text==='string')content=chunk.text;
    }
    return content;
   }
   return typeof res==='string'?res:typeof res?.content==='string'?res.content:'';
  }catch(error){
   if(isAbort(error))throw ctl.late();
   throw error;
  }finally{ctl.dispose();}
 };
 try{
  try{
   const first=await ask(true);
   if(String(first).trim())return first;
  }catch(error){
   if(error?.name==='AbortError'||/^文字模型/.test(error?.message||'')||!/stream/i.test(error?.message||''))throw error;
  }
  const second=await ask(false);
  if(String(second).trim())return second;
  throw Error('文字模型（酒馆连接配置）：模型没有返回内容');
 }catch(error){
  if(error?.name==='AbortError'||/^文字模型|^当前酒馆|^请先选择|^找不到所选|^已停止/.test(error?.message||''))throw error;
  throw Error('文字模型（酒馆连接配置）：'+(error?.message||String(error)).slice(0,300));
 }
}

export function createPlanGenerate(options={}){
 return async function generate(messages,opts={}){
  const settings=typeof options.settings==='function'?options.settings():options.settings||{};
  const plan=normalizePlanModel(settings.planModel);
  const limits=opts.limits||options.limits||PLAN_LIMITS;
  if(plan.source==='custom'){
   const url=checkedPlanUrl(plan.url,settings.allowLoopback===true);
   const key=typeof options.key==='function'?options.key():options.key||'';
   return customRequest({text:{...plan,url,allowLoopback:settings.allowLoopback===true},key,prompt:messages,responseLength:opts.responseLength,fetch:options.fetch||globalThis.fetch,signal:opts.signal,limits});
  }
  if(plan.source==='profile'){
   const context=typeof options.context==='function'?options.context():options.context;
   return profileRequest({context,text:plan,prompt:messages,responseLength:opts.responseLength,signal:opts.signal,limits});
  }
  const ctx=typeof options.context==='function'?options.context():options.context;
  const generateRaw=typeof options.generateRaw==='function'?options.generateRaw():ctx?.generateRaw?.bind(ctx);
  if(typeof generateRaw!=='function')throw Error(MISSING_GENERATE_RAW);
  const ctl=planControl({signal:opts.signal,stream:false,limits});
  try{
   return await askHost(generateRaw,messages,{...opts,signal:ctl.signal});
  }catch(error){
   if(isAbort(error))throw ctl.late();
   throw error;
  }finally{ctl.dispose();}
 };
}
