// 回复后单独配音, ported from upstream core/voice-plan.js (without 单独配图 / 正文范围 / 小手机).
// The story model writes the reply without a voice rule; afterwards the plugin asks the same host model
// once more and puts each voiced line in place of its line in the stored message.
import {parseDialogue,formatExample,DEFAULT_FORMAT,FREE_FORMAT} from '../upstream/protocol.js';
import {raceAbort} from './transport.js';
import {MISSING_GENERATE_RAW} from './plan-settings.js';

const OPEN='“"「『‘\'',CLOSE='”"」』’\'';
export const VOICE_ARROW='⇒';
export const PLAN_FORMAT=DEFAULT_FORMAT;
export const emptyVoiceBody='正文里没有可配音的文字。';
const isFreeFormat=format=>format===FREE_FORMAT;

const CODE=/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`|<pre\b[^>]*>[\s\S]*?<\/pre\s*>|<code\b[^>]*>[\s\S]*?<\/code\s*>/gi;

/** Ranges that must not be replaced: fenced or HTML code, same idea as parseLines. */
export function excludedRanges(message){
 const ranges=[];
 for(const m of String(message).matchAll(CODE))ranges.push([m.index,m.index+m[0].length]);
 return ranges;
}
export function planContains(message){
 const ranges=excludedRanges(message);
 return (a,b)=>!ranges.some(([x,y])=>a<y&&b>x);
}

/** What the model is told to do, after the plugin's own 台词 rules. */
export function voicePlanRule(format=PLAN_FORMAT){
 const sample=formatExample(format,{译文:'今天天气真好',角色:'小林',情绪:'开心',文本:'今天天气真好'});
 return ['【单独配音】',
  '下面这段正文已经写好了。不改正文、不续写，只给里面的台词配音。',
  '找出正文里每一句角色真正说出口的台词（一般在引号里）；旁白、动作、心理描写和没说出口的话都不要。',
  `每句台词输出一行：先写正文里这句台词的原话（一字不差，不带引号），然后写「 ${VOICE_ARROW} 」，再按上面的台词格式写这句台词。一句很长的话可以在 ${VOICE_ARROW} 后面写成好几组，但左边始终是正文里的整句原话。`,
  `例：今天天气真好 ${VOICE_ARROW} ${sample}`,
  '按正文里的先后顺序，一句一行，只输出这些行，不要标题、解释或别的内容。正文里没有台词就只输出「无」。'].join('\n');
}
const voiceSystem=(rules,format)=>[String(rules||'').trim(),voicePlanRule(format)].filter(Boolean).join('\n\n');
const story=(message,before)=>(before.length?`【前情】\n${before.map(m=>`${m.name}：${m.text}`).join('\n')}\n\n`: '')+`【这段正文】\n${String(message).trim()}`;

export function voicePlanBody(message){
 const text=String(message??'').trim();
 const length=text.replace(/<[^>]+>/g,'').replace(/&(?:nbsp|#160|#xa0);/gi,' ').replace(/[\u200b\ufeff]/g,'').trim().length;
 return {text,length};
}

export function planRules(settings,injectText=''){
 const parts=[String(injectText||'').trim()];
 const blocked=(settings?.roles||[]).filter(r=>r.blocked).map(r=>r.name).filter(Boolean);
 if(blocked.length)parts.push('这些角色不要写配音标签：'+blocked.join('、')+'。');
 const named=(settings?.roles||[]).filter(r=>!r.blocked&&r.name).map(r=>r.name);
 if(named.length)parts.push('可用角色名：'+named.join('、')+'。');
 return parts.filter(Boolean).join('\n');
}

export function beforeMessages(chat,id,{limit=2,maxChars=600,plain=t=>String(t||'')}={}){
 const out=[];
 for(let i=id-1;i>=0&&out.length<limit;i--){
  const m=chat?.[i];if(!m||m.is_system)continue;
  const text=String(plain(m.mes)||'').trim().slice(0,maxChars);
  if(text)out.unshift({name:m.name||(m.is_user?'我':'角色'),text});
 }
 return out;
}

/** The request for voicing a reply: rules = the plugin's prompt for the speakers. */
export function voicePlanRequest({rules,format=PLAN_FORMAT,message,before=[],body=voicePlanBody(message)}={}){
 if(!body.length)throw Error(emptyVoiceBody);
 return [{role:'system',content:voiceSystem(rules,format)},{role:'user',content:`${story(body.text,before)}\n\n（只输出台词行。）`}];
}

/** The rows of an answer: [said, voiced] where voiced reads as at least one line in the format. */
export function voicedRows(reply,format=PLAN_FORMAT){
 const rows=[];
 for(const raw of String(reply).split(/\r?\n/)){
  const m=raw.match(/^\s*(?:[-*•·]|\d+[.、)）])?\s*(.+?)\s*(?:⇒|=>|→|➡)\s*(.+?)\s*$/);
  if(!m)continue;
  const said=m[1].replace(new RegExp(`^[${OPEN}]+|[${CLOSE}]+$`,'g'),'').trim(),voiced=m[2].trim();
  if(said&&parseDialogue(voiced,format).length)rows.push([said,voiced]);
 }
 return rows;
}

/**
 * Puts each voiced line in place of its line in the reply (the quotes around it go too, the format brings its own).
 * Lines are looked for in order, each after the one before; one not found after it is looked for from the start,
 * outside the places already taken. Returns {text, count}. Does not write the chat itself.
 */
export function insertVoiced(message,reply,format=PLAN_FORMAT){
 const source=String(message),taken=[],spans=[],contains=planContains(source),free=(a,b)=>!taken.some(([x,y])=>a<y&&b>x);
 const find=(said,from)=>{
  for(const text of [said,said.replace(/[。！？!?…~～，,、]+$/,'')]){
   if(!text)continue;
   for(let at=source.indexOf(text,from);at>=0;at=source.indexOf(text,at+1)){
    let a=at,b=at+text.length;
    if(OPEN.includes(source[a-1]||'\0')&&CLOSE.includes(source[b]||'\0')){a--;b++;}
    else if(OPEN.includes(source[a-1]||'\0')&&CLOSE.includes(source[b+1]||'\0')&&/[。！？!?…~～，,]/.test(source[b])){a--;b+=2;}
    if(isFreeFormat(format)){const tail=/^\s*[（(][^()（）\n]{1,2000}[）)]/.exec(source.slice(b));if(tail)b+=tail[0].length;}
    if(contains(a,b)&&free(a,b))return [a,b];
   }
  }
  let match=null;
  for(const q of source.matchAll(/[“「『"]([^”」』"\n]+)[”」』"]/g)){
   const a=q.index,b=a+q[0].length;
   if(q[1].replace(/\s+/g,'')!==said.replace(/\s+/g,'')||!contains(a,b)||!free(a,b))continue;
   if(match||isFreeFormat(format))return null;
   match=[a,b];
  }
  return match;
 };
 let cursor=0;
 for(const [said,voiced] of voicedRows(reply,format)){
  const span=find(said,cursor)||find(said,0);
  if(!span)continue;
  taken.push(span);spans.push([...span,isFreeFormat(format)?source.slice(span[0],span[1])+voiced:voiced]);
  if(span[0]>=cursor)cursor=span[1];
 }
 let out='',at=0;
 for(const [a,b,voiced] of spans.sort((x,y)=>x[0]-y[0])){out+=source.slice(at,a)+voiced;at=b;}
 return {text:out+source.slice(at),count:spans.length};
}

/** generateRaw's string + systemPrompt form, which older tavern wrappers accept. */
export function toGenerateRawRequest(messages,{responseLength,trimNames=false}={}){
 const list=Array.isArray(messages)?messages:[{role:'user',content:String(messages??'')}];
 const system=list.filter(m=>m.role==='system').map(m=>m.content).filter(Boolean).join('\n\n');
 const rest=list.filter(m=>m.role!=='system');
 const prompt=rest.length===1&&rest[0].role==='user'?rest[0].content:rest.map(m=>`[${m.role}]\n${m.content}`).join('\n\n');
 const out={prompt,trimNames};
 if(system)out.systemPrompt=system;
 if(responseLength)out.responseLength=responseLength;
 return out;
}

export async function askHost(generateRaw,messages,options={}){
 if(typeof generateRaw!=='function')throw Error(MISSING_GENERATE_RAW);
 const request=toGenerateRawRequest(messages,options);
 if(options.signal){request.signal=options.signal;request.abortSignal=options.signal;if(options.signal.aborted)throw options.signal.reason||Object.assign(Error('已停止'),{name:'AbortError'});}
 const work=Promise.resolve().then(()=>generateRaw(request));
 const text=options.signal?await raceAbort(work,options.signal):await work;
 return String(text??'');
}

export function planLength(source){return Math.min(3000,400+String(source||'').length*2);}
