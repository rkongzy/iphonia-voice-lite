import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanGenerate,customRequest,listConnectionProfiles,profileRequest,answerRoom} from '../core/plan-llm.js';
import {checkedPlanUrl} from '../core/request.js';
import {defaults,normalize,policy} from '../core/settings.js';
import {KeySession} from '../core/keys.js';
import {createPlanHost} from '../core/plan-host.js';
import {parseLines} from '../core/parse.js';
import {VoiceEngine} from '../core/engine.js';

const story='阿青走进房间，笑着说：“你好呀。”然后倒了一杯水。';
const row='你好呀 ⇒ “你好呀”<tts>阿青|开心|你好呀</tts>';
const audio=()=>new Blob([new Uint8Array([73,68,51,4,0,0,0,0,0,0])],{type:'audio/mpeg'});
const response=()=>new Response(audio(),{headers:{'Content-Type':'audio/mpeg'}});
const jsonReply=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});

test('默认规划模型是酒馆当前模型',()=>{
 const s=defaults();
 assert.equal(s.planModel.source,'tavern');
 assert.equal(s.planModel.temperature,0.9);
 assert.equal(s.planModel.maxTokens,1200);
 assert.equal(normalize({planModel:{source:'oops'}}).planModel.source,'tavern');
});

test('设置不写入规划密钥',()=>{
 const s=normalize({planKey:'sk-secret',planApiKey:'sk-secret',planModel:{source:'custom',url:'https://api.example.com/v1',model:'x'}});
 assert.equal(s.planKey,undefined);
 assert.equal(s.planApiKey,undefined);
 assert.equal(s.planModel.source,'custom');
});

test('规划密钥使用独立槽位，不占用 Fish 密钥槽',()=>{
 const map=new Map();
 const store={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const fish=new KeySession('unit',store);
 const plan=new KeySession('unit',store,'planKey');
 fish.set('fish-key',true);plan.set('plan-key',true);
 assert.equal(map.get('iphoniaVoiceLite.key.unit'),'fish-key');
 assert.equal(map.get('iphoniaVoiceLite.planKey.unit'),'plan-key');
 assert.equal(fish.get(),'fish-key');
 assert.equal(plan.get(),'plan-key');
});

test('自定义接口拒绝 /proxy/ 和明文 HTTP',()=>{
 assert.throws(()=>checkedPlanUrl('/proxy/https://api.example.com/v1'),/没有酒馆转发|不要填写 \/proxy/);
 assert.throws(()=>checkedPlanUrl('https://example.com/proxy/https://api.example.com/v1'),/没有酒馆转发|不要填写 \/proxy/);
 assert.throws(()=>checkedPlanUrl('http://api.example.com/v1'),/HTTPS/);
 assert.throws(()=>checkedPlanUrl('http://127.0.0.1:11434/v1'),/HTTPS/);
 assert.equal(checkedPlanUrl('http://127.0.0.1:11434/v1',true),'http://127.0.0.1:11434/v1');
 assert.equal(checkedPlanUrl('https://api.example.com/v1/chat/completions'),'https://api.example.com/v1');
});

test('酒馆当前模型走 generateRaw，不发自定义请求',async()=>{
 let raw=0,fetchCalls=0;
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'tavern'}}),
  context:()=>({generateRaw:async req=>{raw++;assert.equal(typeof req.prompt,'string');assert.ok(req.systemPrompt||req.prompt);return 'ok-tavern';}}),
  fetch:async()=>{fetchCalls++;throw Error('should not fetch');},
 });
 const text=await generate([{role:'system',content:'sys'},{role:'user',content:'hi'}],{responseLength:400});
 assert.equal(text,'ok-tavern');
 assert.equal(raw,1);
 assert.equal(fetchCalls,0);
});

test('自定义接口 POST /chat/completions，带模型名和 Authorization',async()=>{
 const calls=[];
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'custom',url:'https://api.example.com/v1',model:'gpt-lite',temperature:0.5,maxTokens:800}}),
  key:()=>'sk-test-only-placeholder',
  context:()=>({generateRaw:async()=>{throw Error('should not use generateRaw');}}),
  fetch:async(url,init)=>{calls.push({url,init});return jsonReply('planned');},
 });
 const text=await generate([{role:'user',content:'hi'}],{responseLength:400});
 assert.equal(text,'planned');
 assert.match(calls[0].url,/^https:\/\/api\.example.com\/v1\/chat\/completions$/);
 assert.equal(calls[0].init.method,'POST');
 assert.equal(calls[0].init.headers.Authorization,'Bearer sk-test-only-placeholder');
 assert.equal(calls[0].init.credentials,'omit');
 const body=JSON.parse(calls[0].init.body);
 assert.equal(body.model,'gpt-lite');
 assert.equal(body.temperature,0.5);
 assert.equal(body.max_tokens,answerRoom(400,800));
 assert.deepEqual(body.messages,[{role:'user',content:'hi'}]);
 assert.equal(calls.every(c=>!String(c.init.body).includes('generateRaw')),true);
});

test('自定义接口在没有 generateRaw 时仍可规划',async()=>{
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'custom',url:'https://api.example.com/v1',model:'x'}}),
  key:()=>'',
  context:()=>({}),
  fetch:async()=>jsonReply('ok'),
 });
 assert.equal(await generate('hi'),'ok');
});

test('answerRoom 不会把任务长度裁到用户上限以下',()=>{
 assert.equal(answerRoom(2000,1200),2000);
 assert.equal(answerRoom(400,1200),1200);
});

test('连接配置走 ConnectionManagerRequestService，不调用 generateRaw',async()=>{
 let raw=0,sent=0;
 const ctx={
  generateRaw:async()=>{raw++;return 'no';},
  ConnectionManagerRequestService:{
   getSupportedProfiles:()=>[{id:'prof-1',name:'备用',model:'m'}],
   getProfile:id=>id==='prof-1'?{id,name:'备用',model:'m'}:null,
   sendRequest:async(id,prompt,max,opts)=>{sent++;assert.equal(id,'prof-1');assert.equal(opts.stream,true);return {content:''};},
  },
 };
 // first stream empty, then non-stream
 let n=0;
 ctx.ConnectionManagerRequestService.sendRequest=async(id,_p,_m,opts)=>{
  sent++;assert.equal(id,'prof-1');n++;
  return n===1?{content:''}:{content:'from-profile'};
 };
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'profile',profile:'prof-1',temperature:0.9,maxTokens:1200}}),
  context:()=>ctx,
  fetch:async()=>{throw Error('should not fetch');},
 });
 assert.equal(await generate([{role:'user',content:'hi'}],{responseLength:500}),'from-profile');
 assert.equal(raw,0);
 assert.equal(sent,2);
});

test('没有连接配置服务或配置已删除时明确报错',async()=>{
 await assert.rejects(()=>profileRequest({context:{},text:{profile:'x'},prompt:'hi'}),/不支持连接配置/);
 const ctx={ConnectionManagerRequestService:{
  sendRequest:async()=>{throw Error('should not send');},
  getSupportedProfiles:()=>[{id:'alive',name:'A'}],
 }};
 await assert.rejects(()=>profileRequest({context:ctx,text:{profile:'gone'},prompt:'hi'}),/找不到所选的酒馆连接配置/);
 await assert.rejects(()=>profileRequest({context:ctx,text:{profile:''},prompt:'hi'}),/请先选择/);
 assert.equal(listConnectionProfiles({}).available,false);
 assert.equal(listConnectionProfiles(ctx).available,true);
 assert.deepEqual(listConnectionProfiles(ctx).profiles.map(p=>p.id),['alive']);
});

test('空的或不完整回复在自定义规划下也不发请求',async()=>{
 let calls=0;
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'custom',url:'https://api.example.com/v1',model:'x'}}),
  key:()=>'sk',
  fetch:async()=>{calls++;return jsonReply(row);},
 });
 const messages={1:{is_user:false,mes:'   ',swipe_id:0}};
 const host=createPlanHost({
  wanted:()=>true,
  snapshot:id=>{const message=messages[id];if(!message)return null;const raw=String(message.mes||'');return {id,raw,message,valid:()=>String(messages[id].mes||'')===raw};},
  parseLines,rules:()=>'',generate,wait:()=>Promise.resolve(),delay:0,checks:1,retries:1,
  write:async()=>{throw Error('should not write');},
 });
 const result=await host.consider(1);
 assert.equal(result.reason,'empty');
 assert.equal(calls,0);
});

test('屏蔽角色的标签仍不触发 TTS 计费',async()=>{
 const s=normalize({enabled:true,roles:[{name:'阿青',aliases:[],voice:'voice-a',blocked:true}]});
 const line=parseLines('“你好呀”<tts>阿青|开心|你好呀</tts>')[0];
 assert.equal(policy(s,line).allowed,false);
 const stats={sent:0};
 const e=new VoiceEngine({settings:()=>s,key:()=>'test-only-placeholder',cache:{get:async()=>null,put:async()=>{}},sink:{unlock:async()=>{},play:async()=>{},stop(){}},fetcher:async()=>{stats.sent++;return response();}});
 await e.run([line],{play:false});
 assert.equal(stats.sent,0);
});

test('customRequest 失败信息不包含密钥',async()=>{
 await assert.rejects(()=>customRequest({
  text:{url:'https://api.example.com/v1',model:'x'},
  key:'sk-should-not-leak',
  prompt:'hi',
  fetch:async()=>new Response(JSON.stringify({error:{message:'bad sk-should-not-leak'}}),{status:401}),
 }),e=>e.message.includes('密钥无效')&&!e.message.includes('sk-should-not-leak'));
});

const shortLimits={idle:40,timeout:50,whole:80};
test('CORS 失败提示使用允许 CORS 的 HTTPS 接口，不建议酒馆转发',async()=>{
 await assert.rejects(()=>customRequest({
  text:{url:'https://api.example.com/v1',model:'x'},
  prompt:'hi',
  fetch:async()=>{throw TypeError('Failed to fetch');},
 }),e=>/不允许网页直接访问（CORS）/.test(e.message)&&/允许 CORS 的 HTTPS 接口/.test(e.message)&&!/经酒馆/.test(e.message)&&!/enableCorsProxy/.test(e.message)&&!/试试切换/.test(e.message)&&!/\/proxy\//.test(e.message.replace('没有酒馆 /proxy/ 转发','')));
});

test('自定义接口在流式被拒绝后回退到普通 JSON',async()=>{
 const calls=[];
 const text=await customRequest({
  text:{url:'https://api.example.com/v1',model:'x'},
  prompt:'hi',
  fetch:async(url,init)=>{
   const body=JSON.parse(init.body);
   calls.push(body.stream);
   if(body.stream)return new Response(JSON.stringify({error:'streaming is not supported'}),{status:400,headers:{'Content-Type':'application/json'}});
   return jsonReply('from-json');
  },
 });
 assert.equal(text,'from-json');
 assert.deepEqual(calls,[true,false]);
});

test('连接配置在流式失败后回退到普通请求',async()=>{
 const sent=[];
 const ctx={
  ConnectionManagerRequestService:{
   getSupportedProfiles:()=>[{id:'p1',name:'A'}],
   getProfile:()=>({id:'p1',name:'A'}),
   sendRequest:async(id,_p,_m,opts)=>{
    sent.push(opts.stream);
    if(opts.stream)throw Error('this profile does not support stream mode');
    return {content:'from-non-stream'};
   },
  },
 };
 const text=await profileRequest({context:ctx,text:{profile:'p1',temperature:0.9,maxTokens:1200},prompt:'hi'});
 assert.equal(text,'from-non-stream');
 assert.deepEqual(sent,[true,false]);
});

test('自定义接口超时会中止请求，文案不是已停止',async()=>{
 let aborted=false;
 await assert.rejects(()=>customRequest({
  text:{url:'https://api.example.com/v1',model:'x'},
  prompt:'hi',
  limits:shortLimits,
  fetch:async(url,init)=>new Promise((_,reject)=>{
   init.signal.addEventListener('abort',()=>{aborted=true;reject(Object.assign(Error('aborted'),{name:'AbortError'}));},{once:true});
  }),
 }),e=>e.name!=='AbortError'&&/等太久了/.test(e.message)&&!/已停止/.test(e.message));
 assert.equal(aborted,true);
});

test('用户中止自定义接口时返回已停止，并取消 in-flight 请求',async()=>{
 const user=new AbortController();
 let aborted=false;
 const pending=customRequest({
  text:{url:'https://api.example.com/v1',model:'x'},
  prompt:'hi',
  signal:user.signal,
  limits:{idle:5000,timeout:5000,whole:5000},
  fetch:async(url,init)=>new Promise((_,reject)=>{
   init.signal.addEventListener('abort',()=>{aborted=true;reject(Object.assign(Error('aborted'),{name:'AbortError'}));},{once:true});
  }),
 });
 await Promise.resolve();
 user.abort();
 await assert.rejects(pending,e=>e.name==='AbortError'&&/已停止/.test(e.message));
 assert.equal(aborted,true);
});

test('连接配置超时会中止 sendRequest 的 signal',async()=>{
 let aborted=false;
 const ctx={
  ConnectionManagerRequestService:{
   getSupportedProfiles:()=>[{id:'p1',name:'A'}],
   getProfile:()=>({id:'p1',name:'A'}),
   sendRequest:async(_id,_p,_m,opts)=>new Promise((_,reject)=>{
    opts.signal.addEventListener('abort',()=>{aborted=true;reject(Object.assign(Error('aborted'),{name:'AbortError'}));},{once:true});
   }),
  },
 };
 await assert.rejects(()=>profileRequest({
  context:ctx,text:{profile:'p1',temperature:0.9,maxTokens:1200},prompt:'hi',limits:shortLimits,
 }),e=>/等太久了/.test(e.message));
 assert.equal(aborted,true);
});

test('停止规划不会写入 pending 缓存，迟到结果也不会写标签',async()=>{
 const story='阿青走进房间，笑着说：“你好呀。”然后倒了一杯水。';
 const row='你好呀 ⇒ “你好呀”<tts>阿青|开心|你好呀</tts>';
 const messages={1:{is_user:false,mes:story,swipe_id:0,swipes:[story]}};
 let finish,sawSignal=false,writes=0;
 const generate=createPlanGenerate({
  settings:()=>normalize({planModel:{source:'custom',url:'https://api.example.com/v1',model:'x'}}),
  key:()=>'sk',
  fetch:(url,init)=>new Promise((resolve,reject)=>{
   sawSignal=typeof init.signal?.aborted==='boolean';
   init.signal.addEventListener('abort',()=>reject(Object.assign(Error('aborted'),{name:'AbortError'})),{once:true});
   finish=()=>resolve(jsonReply(row));
  }),
 });
 const host=createPlanHost({
  wanted:()=>true,
  snapshot:id=>{const message=messages[id];if(!message)return null;const raw=String(message.mes||'');return {id,raw,message,valid:()=>String(messages[id].mes||'')===raw};},
  parseLines,rules:()=>'',generate,wait:()=>Promise.resolve(),delay:0,checks:1,retries:1,
  write:async({id,text})=>{writes++;messages[id].mes=text;},
 });
 const job=host.consider(1);
 await (async()=>{for(let i=0;i<1000;i++){if(finish)return;await new Promise(r=>setImmediate(r));}throw Error('generate did not start');})();
 assert.equal(sawSignal,true);
 host.cancel();
 const result=await job;
 assert.equal(result.aborted,true);
 assert.equal(host.pending.size,0);
 assert.equal(writes,0);
 finish();
 await new Promise(r=>setImmediate(r));
 assert.equal(host.pending.size,0);
 assert.equal(writes,0);
 assert.equal(messages[1].mes,story);
});

test('酒馆当前模型没有 generateRaw 时提示可改用其他规划源',async()=>{
 const generate=createPlanGenerate({settings:()=>normalize({planModel:{source:'tavern'}}),context:()=>({})});
 await assert.rejects(()=>generate('hi'),e=>/无法使用酒馆当前模型规划/.test(e.message)&&/自定义接口/.test(e.message)&&/酒馆连接配置/.test(e.message)&&!/无法使用回复后单独配音/.test(e.message));
});
