import {nameKey,validateRoles} from './names.js';
import {normalizeVoicePool,packRoles} from './roles.js';
export {nameKey,validateRoles};
export const NAMESPACE='iphoniaVoiceLite';
export function defaultPlanModel(){return {source:'tavern',url:'',model:'',temperature:0.9,maxTokens:1200,profile:''};}
function clamp(value,min,max,fallback,round=false){const n=round?Math.round(Number(value)):Number(value);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;}
export function normalizePlanModel(value){
 const base=defaultPlanModel();
 if(!value||typeof value!=='object')return base;
 const source=['tavern','custom','profile'].includes(value.source)?value.source:'tavern';
 return {source,url:String(value.url||'').trim().slice(0,500),model:String(value.model||'').trim().slice(0,200),
  temperature:Math.round(clamp(value.temperature,0,2,base.temperature)*100)/100,maxTokens:clamp(value.maxTokens,64,128000,base.maxTokens,true),
  profile:String(value.profile||'').trim().slice(0,120)};
}
export function defaults(){return {version:1,scope:globalThis.crypto.randomUUID(),enabled:true,prompt:false,voiceMode:'inline',planModel:defaultPlanModel(),autoGenerate:false,prefetch:false,cache:true,endpoint:'https://api.fish.audio/compat/v1/audio/speech',relay:'',protocol:'fish-compat',model:'s2.1-pro',speed:1,format:'mp3',timeoutMs:120000,allowLoopback:false,roles:[],roleGroups:[],voicePool:[]};}
export function normalize(value){
 const out={...defaults(),...value};
 delete out.key;delete out.apiKey;delete out.planKey;delete out.planApiKey;
 out.voiceMode=out.voiceMode==='separate'?'separate':'inline';
 out.planModel=normalizePlanModel(out.planModel);
 const packed=packRoles(out.roles,out.roleGroups);
 out.roles=packed.roles;
 out.roleGroups=packed.roleGroups;
 out.voicePool=normalizeVoicePool(out.voicePool);
 return out;
}
export function roleFor(settings,name){const key=nameKey(name);return settings.roles.find(r=>[r.name,...r.aliases].some(n=>nameKey(n)===key));}
export function policy(settings,line){if(!settings.enabled)return {allowed:false,reason:'扩展已停用'};const matches=settings.roles.filter(r=>[r.name,...r.aliases].some(n=>nameKey(n)===nameKey(line.role)));const role=matches[0];if(matches.some(r=>r.blocked))return {allowed:false,reason:'角色已屏蔽'};if(matches.length>1)return {allowed:false,reason:'角色别名冲突，请修正设置'};if(!role?.voice?.trim())return {allowed:false,reason:'未绑定音色'};return {allowed:true,role};}
