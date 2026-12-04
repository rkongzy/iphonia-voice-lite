import {nameKey,validateRoles} from './names.js';
import {normalizeVoicePool,packRoles} from './roles.js';
export {nameKey,validateRoles};
export const NAMESPACE='iphoniaVoiceLite';
export function defaults(){return {version:1,scope:globalThis.crypto.randomUUID(),enabled:true,prompt:false,voiceMode:'inline',autoGenerate:false,prefetch:false,cache:true,endpoint:'https://api.fish.audio/compat/v1/audio/speech',relay:'',protocol:'fish-compat',model:'s2.1-pro',speed:1,format:'mp3',timeoutMs:120000,allowLoopback:false,roles:[],roleGroups:[],voicePool:[]};}
export function normalize(value){
 const out={...defaults(),...value};
 delete out.key;delete out.apiKey;
 out.voiceMode=out.voiceMode==='separate'?'separate':'inline';
 const packed=packRoles(out.roles,out.roleGroups);
 out.roles=packed.roles;
 out.roleGroups=packed.roleGroups;
 out.voicePool=normalizeVoicePool(out.voicePool);
 return out;
}
export function roleFor(settings,name){const key=nameKey(name);return settings.roles.find(r=>[r.name,...r.aliases].some(n=>nameKey(n)===key));}
export function policy(settings,line){if(!settings.enabled)return {allowed:false,reason:'扩展已停用'};const matches=settings.roles.filter(r=>[r.name,...r.aliases].some(n=>nameKey(n)===nameKey(line.role)));const role=matches[0];if(matches.some(r=>r.blocked))return {allowed:false,reason:'角色已屏蔽'};if(matches.length>1)return {allowed:false,reason:'角色别名冲突，请修正设置'};if(!role?.voice?.trim())return {allowed:false,reason:'未绑定音色'};return {allowed:true,role};}
