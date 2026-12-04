import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanHost} from '../core/plan-host.js';
import {askHost,beforeMessages,emptyVoiceBody,insertVoiced,PLAN_FORMAT,planRules,toGenerateRawRequest,voicePlanBody,voicePlanRequest,voicePlanRule,voicedRows,VOICE_ARROW} from '../core/voice-plan.js';
import {parseLines} from '../core/parse.js';
import {renderFromLines} from '../core/typography.js';
import {defaults,normalize,policy} from '../core/settings.js';
import {VoiceEngine} from '../core/engine.js';

const story='阿青走进房间，笑着说：“你好呀。”然后倒了一杯水。';
const row=`你好呀 ${VOICE_ARROW} “你好呀”<tts>阿青|开心|你好呀</tts>`;
const audio=()=>new Blob([new Uint8Array([73,68,51,4,0,0,0,0,0,0])],{type:'audio/mpeg'});
const response=()=>new Response(audio(),{headers:{'Content-Type':'audio/mpeg'}});

function snapshotter(messages){
 return function snapshot(id){
  const message=messages[id];
  if(!message||message.is_user||message.is_system)return null;
  const raw=String(message.mes||''),swipe=message.swipe_id;
  return {id,raw,message,valid:()=>messages[id]===message&&String(message.mes||'')===raw&&message.swipe_id===swipe};
 };
}
function latch(){
 const q=[];
 return {
  wait(){return new Promise(r=>q.push(r));},
  async flush(n=1){for(let i=0;i<n;i++){if(!q.length)throw Error('no pending wait');q.shift()();await Promise.resolve();}},
  get pending(){return q.length;},
 };
}
async function until(fn){for(let i=0;i<1000;i++){if(fn())return;await new Promise(r=>setImmediate(r));}throw Error('mock did not reach expected state');}

function hostFor({messages,generate,clock,wanted=()=>true,writes=[]}={}){
 const notes=[];
 const host=createPlanHost({
  wanted,snapshot:snapshotter(messages),parseLines,
  rules:()=>planRules({roles:[{name:'阿青',blocked:false}]}),
  before:id=>beforeMessages(messages,id,{plain:m=>String(m||'')}),
  generate,wait:clock?()=>clock.wait():()=>Promise.resolve(),
  delay:0,checks:clock?6:1,retries:clock?6:3,
  note:text=>notes.push(text),
  async write({id,from,text,snap}){
   if(!snap.valid()||String(messages[id].mes||'')!==from)throw new DOMException('已停止','AbortError');
   messages[id].mes=text;
   if(Array.isArray(messages[id].swipes))messages[id].swipes[messages[id].swipe_id??0]=text;
   writes.push({id,text});
  },
 });
 return {host,notes,writes};
}

test('默认配音方式是正文里顺手写',()=>{
 const s=defaults();
 assert.equal(s.voiceMode,'inline');
 assert.equal(normalize({voiceMode:'separate'}).voiceMode,'separate');
 assert.equal(normalize({voiceMode:'manual'}).voiceMode,'inline');
 assert.equal(normalize({}).voiceMode,'inline');
});

test('voicePlanRequest 在正文为空时不构造请求',()=>{
 assert.equal(voicePlanBody('   ').length,0);
 assert.throws(()=>voicePlanRequest({rules:'x',message:'   '}),e=>e.message===emptyVoiceBody);
});

test('voicePlanRule 和请求含单独配音说明与台词格式',()=>{
 const prompt=voicePlanRequest({rules:'规则A',message:story,before:[{name:'我',text:'嗨'}]});
 assert.equal(prompt[0].role,'system');
 assert.match(prompt[0].content,/规则A/);
 assert.match(prompt[0].content,/【单独配音】/);
 assert.ok(prompt[0].content.includes(VOICE_ARROW));
 assert.match(prompt[0].content,/<tts>小林\|开心\|今天天气真好<\/tts>/);
 assert.equal(prompt[1].role,'user');
 assert.match(prompt[1].content,/【前情】/);
 assert.match(prompt[1].content,/【这段正文】/);
 assert.match(prompt[1].content,/你好呀/);
 assert.match(voicePlanRule(),/不改正文、不续写/);
});

test('voicedRows 解析箭头行并忽略无格式行',()=>{
 const rows=voicedRows(`说明不要\n${row}\n随便 => 不是格式\n1. 你好呀 => “你好呀”<tts>阿青|开心|你好呀</tts>`);
 assert.equal(rows.length,2);
 assert.equal(rows[0][0],'你好呀');
});

test('insertVoiced 把引号里的原话换成台词格式，旁白不动',()=>{
 const {text,count}=insertVoiced(story,row);
 assert.equal(count,1);
 assert.match(text,/<tts>阿青\|开心\|你好呀<\/tts>/);
 assert.match(text,/阿青走进房间/);
 assert.match(text,/然后倒了一杯水/);
 assert.doesNotMatch(text,/“你好呀。”/);
});

test('代码块里的对白不会被配音行替换',()=>{
 const message='正文说：“你好呀。”\n```\n“你好呀。”\n```';
 const {text,count}=insertVoiced(message,row);
 assert.equal(count,1);
 assert.equal((text.match(/<tts>/g)||[]).length,1);
 assert.match(text,/```\n“你好呀。”\n```/);
});

test('匹配不上时不改写正文',()=>{
 const {text,count}=insertVoiced(story,'另一句 ⇒ “另一句”<tts>阿青|calm|另一句</tts>');
 assert.equal(count,0);
 assert.equal(text,story);
});

test('insertVoiced 的结果能被排版成声波，且不把它写进入参字符串',()=>{
 const source=story;
 const {text,count}=insertVoiced(source,row);
 assert.equal(count,1);
 assert.equal(source,story);
 const lines=parseLines(text);
 assert.equal(lines.length,1);
 assert.equal(lines[0].role,'阿青');
 const html=renderFromLines(text,lines,'tok');
 assert.match(html,/data-ivl-action="line"/);
 assert.match(html,/data-ivl-bar/);
 assert.match(html,/你好呀/);
});

test('blocked 角色仍写入标签，但 TTS 门禁在计费前拦截',async()=>{
 const {text}=insertVoiced(story,row);
 const s={...defaults(),enabled:true,roles:[{name:'阿青',aliases:[],voice:'voice-a',blocked:true}]};
 const line=parseLines(text)[0];
 assert.equal(policy(s,line).allowed,false);
 const stats={sent:0};
 const e=new VoiceEngine({settings:()=>s,key:()=>'test-only-placeholder',cache:{get:async()=>null,put:async()=>{}},sink:{unlock:async()=>{},play:async()=>{},stop(){}},fetcher:async()=>{stats.sent++;return response();}});
 await e.run([line],{play:false});
 assert.equal(stats.sent,0);
});

test('generateRaw 请求使用 systemPrompt + 字符串 prompt',()=>{
 const req=toGenerateRawRequest(voicePlanRequest({rules:'R',message:story}),{responseLength:800});
 assert.equal(typeof req.prompt,'string');
 assert.match(req.systemPrompt,/【单独配音】/);
 assert.match(req.prompt,/【这段正文】/);
 assert.equal(req.trimNames,false);
 assert.equal(req.responseLength,800);
});

test('回复稳定后才向文字模型请求配音',async()=>{
 const messages={1:{is_user:false,mes:'',swipe_id:0,swipes:['']}};
 const clock=latch();const calls=[];
 const {host,writes}=hostFor({messages,clock,generate:async prompt=>{calls.push(prompt);return row;}});
 const job=host.consider(1);
 await until(()=>clock.pending);
 assert.equal(calls.length,0);
 messages[1].mes=story;messages[1].swipes[0]=story;
 await clock.flush(1);
 assert.equal(calls.length,0,'body just appeared; wait for a quiet interval');
 await clock.flush(1);
 const result=await job;
 assert.equal(result.written,true);
 assert.equal(result.voiced,1);
 assert.equal(calls.length,1);
 assert.equal(writes.length,1);
 assert.match(messages[1].mes,/<tts>阿青\|开心\|你好呀<\/tts>/);
 assert.equal(messages[1].swipes[0],messages[1].mes);
});

test('MESSAGE_UPDATED 不中断未改动正文的配音请求',async()=>{
 let finish;
 const messages={1:{is_user:false,mes:story,swipe_id:0}};
 const {host}=hostFor({messages,generate:()=>new Promise(r=>{finish=r;})});
 const job=host.consider(1);
 await until(()=>finish);
 assert.equal(host.touched(1),'keep');
 finish(row);
 const result=await job;
 assert.equal(result.written,true);
 assert.equal(result.aborted,undefined);
});

test('空的或不完整回复不发文字模型请求',async()=>{
 const messages={1:{is_user:false,mes:'   ',swipe_id:0}};
 let calls=0;
 const {host}=hostFor({messages,generate:async()=>{calls++;return row;}});
 const result=await host.consider(1);
 assert.equal(result.started,false);
 assert.equal(result.reason,'empty');
 assert.equal(calls,0);
});

test('正文被改写或滑页后不写入',async()=>{
 let finish;
 const messages={1:{is_user:false,mes:story,swipe_id:0}};
 const {host,writes}=hostFor({messages,generate:()=>new Promise(r=>{finish=r;})});
 const job=host.consider(1);
 await until(()=>finish);
 messages[1].mes=story+'（改过）';
 assert.equal(host.touched(1),'abort');
 finish(row);
 const result=await job;
 assert.equal(result.aborted,true);
 assert.equal(writes.length,0);
});

test('已有配音标签时不再请求模型',async()=>{
 const messages={1:{is_user:false,mes:'“你好呀”<tts>阿青|开心|你好呀</tts>',swipe_id:0}};
 let calls=0;
 const {host}=hostFor({messages,generate:async()=>{calls++;return row;}});
 const result=await host.consider(1);
 assert.equal(result.reason,'has-lines');
 assert.equal(calls,0);
});

test('关闭单独配音时 consider 直接跳过',async()=>{
 const messages={1:{is_user:false,mes:story,swipe_id:0}};
 let calls=0;
 const {host}=hostFor({messages,wanted:()=>false,generate:async()=>{calls++;return row;}});
 const result=await host.consider(1);
 assert.equal(result.reason,'skip');
 assert.equal(calls,0);
});

test('保存失败时回滚正文，并允许复用已返回的模型结果',async()=>{
 const messages={1:{is_user:false,mes:story,swipe_id:0,swipes:[story]}};
 let calls=0;
 const host=createPlanHost({
  wanted:()=>true,snapshot:snapshotter(messages),parseLines,rules:()=>'',
  generate:async()=>{calls++;return row;},
  wait:()=>Promise.resolve(),delay:0,checks:1,retries:1,
  async write({id,from,text}){
   messages[id].mes=text;messages[id].swipes[0]=text;
   messages[id].mes=from;messages[id].swipes[0]=from;
   throw Error('保存失败');
  },
 });
 const first=await host.consider(1);
 assert.equal(first.error.message,'保存失败');
 assert.equal(messages[1].mes,story);
 const second=await host.consider(1);
 assert.equal(second.error.message,'保存失败');
 assert.equal(calls,1,'retry reuses the cached model answer');
});

test('配音写入后提前生成与播放共用同一缓存，不二次 TTS',async()=>{
 const messages={1:{is_user:false,mes:story,swipe_id:0,swipes:[story]}};
 const {host}=hostFor({messages,generate:async()=>row});
 const planned=await host.consider(1);
 assert.equal(planned.written,true);
 const s={...defaults(),cache:true,enabled:true,roles:[{name:'阿青',aliases:[],voice:'voice-a',blocked:false}]};
 const stats={sent:0,played:0};const data=new Map();
 const e=new VoiceEngine({settings:()=>s,key:()=>'test-only-placeholder',cache:{get:async k=>data.get(k),put:async(k,v)=>{data.set(k,v);}},sink:{unlock:async()=>{},play:async()=>{stats.played++;},stop(){}},fetcher:async()=>{stats.sent++;return response();}});
 const lines=parseLines(messages[1].mes);
 await e.run(lines,{play:false});
 await e.run(lines,{play:true});
 assert.equal(stats.sent,1);
 assert.equal(stats.played,1);
});

test('askHost 在没有 generateRaw 时不发请求',async()=>{
 await assert.rejects(()=>askHost(undefined,[]),e=>/generateRaw/.test(e.message)&&/自定义接口/.test(e.message)&&/酒馆连接配置/.test(e.message));
 const seen=[];
 const text=await askHost(async req=>{seen.push(req);return '无';},voicePlanRequest({rules:'',message:story}));
 assert.equal(text,'无');
 assert.equal(typeof seen[0].prompt,'string');
});

test('屏蔽名单会出现在配音规则里',()=>{
 const text=planRules({roles:[{name:'小白',blocked:true},{name:'阿青',blocked:false}]},'基础规则');
 assert.match(text,/基础规则/);
 assert.match(text,/这些角色不要写配音标签：小白/);
 assert.match(text,/可用角色名：阿青/);
});
