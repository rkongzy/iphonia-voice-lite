import {escapeHTML} from '../upstream/protocol.js';
import {parseLines} from './parse.js';

// Marks copied from upstream protocol.js so regex/Markdown see ordinary text; waveMarks turns them into ivl- waves.
const ch=n=>String.fromCharCode(n),MARK_OPEN=ch(0xE000),MARK_MID=ch(0xE001),MARK_CLOSE=ch(0xE002),MARK_BASE=0xE100;
const MARKED=new RegExp(`${MARK_OPEN}([${ch(0xE100)}-${ch(0xE8FF)}])${MARK_MID}([^]*?)${MARK_CLOSE}`,'g');
const MARK_LEFT=new RegExp(`${MARK_OPEN}[${ch(0xE100)}-${ch(0xE8FF)}]?${MARK_MID}?|${MARK_CLOSE}`,'g');
const FRAMED=/```[\s\S]*?(?:```|$)|<(?:!doctype\s+html|html)\b[\s\S]*?(?:<\/html\s*>|$)/gi;
const WAVE=/<span class="ivl-utterance"[^>]*><span class="ivl-translation"[^>]*>([\s\S]*?)<\/span> <button type="button" class="ivl-play"[^>]*>[\s\S]*?<\/button><\/span>/g;
const RAW_TAG=/<(?:tts\b[^>]*|Talk-Emo\s*)>[\s\S]*?<\/(?:tts|Talk-Emo)\s*>/gi;
const ESC_TAG=/&lt;(?:tts(?:\s+[^&]*)?|Talk-Emo\s*)&gt;[\s\S]*?&lt;\/(?:tts|Talk-Emo)\s*&gt;/gi;

export const isInner=line=>/^\s*心声/.test(String(line?.emotion||''));
export function spokenText(line){let t=String(line?.translation||'');if(line?.kind==='talk-emo')t=t.replace(/^\[[^\]]{1,100}\]\s*/,'');return t;}
export function displayText(line,inner=isInner(line)){if(line.tagOnly)return '';const t=escapeHTML(spokenText(line));return inner?t:`“${t}”`;}
export const waveButton=role=>`<button type="button" class="ivl-play" data-ivl-action="line" data-ivl-state="ungenerated" aria-label="生成并朗读 ${escapeHTML(role||'')} 的台词"><span data-ivl-wave aria-hidden="true"><i data-ivl-bar></i><i data-ivl-bar></i><i data-ivl-bar></i><i data-ivl-bar></i><i data-ivl-bar></i></span></button>`;
export function utteranceHtml(index,marker,inner,text,role){return `<span class="ivl-utterance" data-ivl-line="${index}" data-ivl-token="${marker}"${inner?' data-ivl-inner':''}><span class="ivl-translation" data-ivl-translation>${text}</span> ${waveButton(role)}</span>`;}
function spliceLines(message,lines,write){let out='',at=0;lines.forEach((line,index)=>{out+=message.slice(at,line.start)+write(line,index);at=line.end;});return out+message.slice(at);}
export function markFromLines(message,lines,inner=lines.map(isInner)){return spliceLines(message,lines,(line,index)=>MARK_OPEN+String.fromCharCode(MARK_BASE+index)+MARK_MID+displayText(line,inner[index])+MARK_CLOSE);}
export function renderFromLines(message,lines,marker,inner=lines.map(isInner)){return spliceLines(message,lines,(line,index)=>utteranceHtml(index,marker,inner[index],displayText(line,inner[index]),line.role));}
export function plainFromLines(message,lines,inner=lines.map(isInner)){return spliceLines(message,lines,(line,index)=>displayText(line,inner[index]));}
function cutInto(html){let t=String(html).replace(/<br\s*\/?>/gi,''),before;do{before=t;t=t.replace(/<([A-Za-z][\w-]*)(?:\s[^<>]*)?>([^<]*)<\/\1\s*>/g,'$2');}while(t!==before);return t.includes('<');}
export function waveMarks(html,marker,roles=[],inner=[]){return String(html).replace(MARKED,(m,n,text)=>{const index=n.charCodeAt(0)-MARK_BASE;if(cutInto(text))return text;return utteranceHtml(index,marker,inner[index],text,roles[index]||'');}).replace(MARK_LEFT,'');}
export const unmark=text=>String(text).replace(MARKED,'$2').replace(MARK_LEFT,'');
export function unwaveFramed(text){return String(text).replace(FRAMED,block=>unmark(block.replace(WAVE,'$1')));}
function visibleForHtml(line,inner,before){
 const text=displayText(line,inner);
 if(!text)return '';
 const bare=spokenText(line);
 if(line.kind!=='talk-emo'&&bare&&before.includes(bare))return '';
 return text;
}
function replaceTags(html,lines,marker,inner,regex,start){
 let i=start,last=0,out='';
 for(const m of html.matchAll(regex)){
  const line=lines[i];if(!line)break;
  out+=html.slice(last,m.index)+utteranceHtml(i,marker,inner[i],visibleForHtml(line,inner[i],html.slice(Math.max(0,m.index-400),m.index)),line.role);
  i++;last=m.index+m[0].length;
 }
 return {html:out+html.slice(last),used:i};
}
export function applyWavesToHtml(html,lines,marker,inner=lines.map(isInner)){
 if(!lines.length)return String(html);
 let source=String(html),used=0;
 ({html:source,used}=replaceTags(source,lines,marker,inner,RAW_TAG,0));
 if(used<lines.length)({html:source,used}=replaceTags(source,lines,marker,inner,ESC_TAG,used));
 return source;
}
export function ensureWavesHtml(html,raw,marker){
 const text=String(html);
 if(text.includes(`data-ivl-token="${marker}"`))return text;
 const lines=parseLines(raw);
 if(!lines.length)return text;
 return applyWavesToHtml(text,lines,marker);
}
export function formatDisplay(raw,marker,{marks=false,markRoles=null,id=null}={}){
 const lines=parseLines(raw);
 if(!lines.length)return raw;
 const inner=lines.map(isInner);
 if(marks){if(markRoles&&id!=null)markRoles.set(Number(id),{roles:lines.map(l=>l.role),inner});return markFromLines(raw,lines,inner);}
 return renderFromLines(raw,lines,marker,inner);
}
export function actionsRowHtml(id,marker){return `<div class="ivl-actions-row" data-ivl-id="${Number(id)}" data-ivl-token="${escapeHTML(marker)}"><button type="button" class="menu_button" data-ivl-action="all">整条播放</button><button type="button" class="menu_button" data-ivl-action="generate">只生成并缓存</button><button type="button" class="menu_button" data-ivl-action="stop">停止</button></div>`;}
export function resolveWaveClick(target,marker){
 const button=target?.closest?.('[data-ivl-action]');
 if(!button)return null;
 const owner=button.closest('[data-ivl-token], .ivl-actions-row');
 if(owner?.dataset?.ivlToken&&owner.dataset.ivlToken!==marker)return null;
 const mes=button.closest('.mes[mesid]');
 const id=Number(mes?.getAttribute('mesid')??owner?.dataset?.ivlId);
 const action=button.dataset.ivlAction;
 const index=action==='line'?Number(owner?.dataset?.ivlLine):undefined;
 if(action==='line'&&!Number.isInteger(index))return null;
 if(!Number.isInteger(id))return null;
 return {action,id,index};
}
export function installFormatterHooks(ctx,{getEnabled=()=>true,marker,markRoles=new Map()}={}){
 const fmt=ctx?.messageFormatter;
 if(!fmt?.addHook||!fmt.stage?.BEFORE_REGEX)return {hooked:false,late:false};
 const late=!!fmt.stage.AFTER_MARKDOWN;
 const skip=meta=>!getEnabled()||meta.isUser||meta.isSystem||meta.isReasoning||meta.messageId<0;
 fmt.addHook((text,meta)=>{if(skip(meta))return text;try{return formatDisplay(text,marker,{marks:late,markRoles,id:meta.messageId});}catch{return text;}},{stage:fmt.stage.BEFORE_REGEX,order:100});
 if(late)fmt.addHook((text,meta)=>{if(skip(meta))return unmark(text);try{const m=markRoles.get(Number(meta.messageId));return waveMarks(text,marker,m?.roles||[],m?.inner||[]);}catch{return unmark(text);}},{stage:fmt.stage.AFTER_MARKDOWN,order:100});
 if(fmt.stage.AFTER_REGEX)fmt.addHook((text,meta)=>{if(skip(meta))return text;try{return unwaveFramed(text);}catch{return text;}},{stage:fmt.stage.AFTER_REGEX,order:100});
 return {hooked:true,late};
}
