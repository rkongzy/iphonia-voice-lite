import {validateRoles} from './names.js';
import {freshGroupName,layerTree,tidyGroups} from './layers.js';

export const POOL_LIMIT=200;
export const AUDITION_PHRASE='你好，这是音色试听。';
export const FILTERS={
 voice:['待配音',r=>!String(r.voice||'').trim()],
 blocked:['已禁止',r=>r.blocked===true]
};

export function newRoleId(){return globalThis.crypto?.randomUUID?.()||('r-'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));}

export function cleanAliases(value,name=''){
 const list=(Array.isArray(value)?value:String(value??'').split(/[,，、;；\n]+/)).map(x=>String(x??'').trim().slice(0,40)).filter(Boolean);
 return [...new Set(list)].filter(x=>x!==String(name||'').trim()).slice(0,20);
}

export function normalizeRole(value={}){
 const name=String(value.name??'').trim();
 const role={
  id:String(value.id??'').trim()||newRoleId(),
  name,
  aliases:cleanAliases(value.aliases,name),
  voice:String(value.voice??'').trim(),
  blocked:value.blocked===true
 };
 const group=String(value.group??'').trim();
 if(group)role.group=group;
 return role;
}

export function normalizeVoicePool(list){
 const out=[],seen=new Set();
 for(const v of Array.isArray(list)?list:[]){
  const voice=String(v?.voice??v?.id??'').trim().slice(0,2000);
  if(!voice||seen.has(voice))continue;
  seen.add(voice);
  out.push({
   voice,
   name:String(v.name??'').trim().slice(0,60)||voice.slice(0,24),
   style:String(v.style??'').trim().slice(0,120)
  });
  if(out.length>=POOL_LIMIT)break;
 }
 return out;
}

export function poolKey(entry){return String(entry?.voice??'').trim();}

export function voiceLabel(voice,pool=[]){
 const id=String(voice||'').trim();
 if(!id)return '';
 const hit=(pool||[]).find(f=>poolKey(f)===id);
 const name=hit?.name||id;
 return name.length>16?name.slice(0,15)+'…':name;
}

export function matchRole(role,query,pool=[]){
 const word=String(query||'').trim().toLowerCase();
 if(!word)return true;
 const hay=[role.name,...(role.aliases||[]),role.voice?voiceLabel(role.voice,pool):'',role.voice||''].join(' ').toLowerCase();
 return hay.includes(word);
}

export function filterRoles(roles, {query='',filter='',pool=[]}={}){
 const test=filter&&FILTERS[filter]?FILTERS[filter][1]:null;
 return (roles||[]).filter(r=>(!test||test(r))&&matchRole(r,query,pool));
}

export function filterChips(roles,filter=''){
 return Object.entries(FILTERS).map(([key,[label,test]])=>[key,label,(roles||[]).filter(test).length]).filter(([key,,n])=>n>0||filter===key);
}

export function listTree(roles,groups, {query='',filter='',pool=[]}={}){
 if(String(query||'').trim()||filter)return filterRoles(roles,{query,filter,pool}).map(style=>({style}));
 return layerTree(roles,groups);
}

export function packRoles(roles,groups){
 const list=(Array.isArray(roles)?roles:[]).map(normalizeRole);
 const packed=tidyGroups(list,groups);
 return {roles:packed[0],roleGroups:packed[1]};
}

export function roleSummary(roles){
 const list=roles||[];
 const pending=list.filter(r=>!r.voice).length;
 const blocked=list.filter(r=>r.blocked).length;
 const parts=[`${list.length} 个角色`];
 if(pending)parts.push(`${pending} 个待配音`);
 if(blocked)parts.push(`${blocked} 个已禁止`);
 return parts.join(' · ');
}

export function deleteRoles(roles,groups,ids){
 const gone=new Set((ids||[]).map(String));
 const next=roles.filter(r=>!gone.has(r.id));
 const packed=tidyGroups(next,groups);
 return {roles:packed[0],roleGroups:packed[1]};
}

export function mergeRoles(roles,groups,ids){
 const list=(ids||[]).map(id=>roles.find(r=>r.id===String(id))).filter(Boolean);
 if(list.length<2)throw Error('至少选两个角色才能合并');
 const keep={...(list.find(r=>r.voice)||list[0])};
 const others=list.filter(r=>r.id!==keep.id);
 keep.aliases=cleanAliases([...(keep.aliases||[]),...others.flatMap(r=>[r.name,...(r.aliases||[])])],keep.name);
 keep.blocked=keep.blocked===true||others.some(r=>r.blocked);
 if(!keep.voice){const from=others.find(r=>r.voice);if(from)keep.voice=from.voice;}
 const gone=new Set(others.map(r=>r.id));
 const next=roles.map(r=>r.id===keep.id?normalizeRole(keep):r).filter(r=>!gone.has(r.id));
 validateRoles(next);
 const packed=tidyGroups(next,groups);
 return {roles:packed[0],roleGroups:packed[1],keep:packed[0].find(r=>r.id===keep.id)};
}

export function saveRole(roles,groups,value,{mergeIds=[]}={}){
 const name=String(value?.name??'').trim();
 if(!name)throw Error('角色名不能为空');
 const id=String(value.id??'').trim()||newRoleId();
 const prev=roles.find(r=>r.id===id);
 const role=normalizeRole({...(prev||{}),...value,id,name,aliases:value.aliases,voice:value.voice,blocked:value.blocked,group:value.group});
 if(value.group==='')delete role.group;
 if(!Array.isArray(mergeIds))throw Error('合并的角色无效');
 const merging=[...new Set(mergeIds.map(String))].map(key=>roles.find(r=>r.id===key));
 if(merging.some(r=>!r||r.id===id||!(role.aliases||[]).includes(r.name)))throw Error('角色资料已变化，请重新确认合并');
 let next=roles.filter(r=>!merging.some(m=>m.id===r.id));
 const at=next.findIndex(r=>r.id===id);
 if(at>=0)next[at]=role;else next=[...next,role];
 validateRoles(next);
 const packed=tidyGroups(next,groups);
 return {roles:packed[0],roleGroups:packed[1],role:packed[0].find(r=>r.id===id)};
}

export function makeGroup(roles,groups,ids,name=''){
 const picked=new Set((ids||[]).map(String));
 if(!picked.size)throw Error('先选要进组的角色');
 const group={id:newRoleId(),name:(String(name||'').trim().slice(0,40)||freshGroupName(groups)),open:true};
 const next=roles.map(r=>picked.has(r.id)?{...r,group:group.id}:r);
 const packed=tidyGroups(next,[...(groups||[]),group]);
 return {roles:packed[0],roleGroups:packed[1],group:packed[1].find(g=>g.id===group.id)};
}

export function renameGroup(groups,id,name){
 const label=String(name??'').trim().slice(0,40);
 if(!label)throw Error('请填写组名');
 return (groups||[]).map(g=>g.id===id?{...g,name:label}:g);
}

export function ungroup(roles,groups,id){
 const next=roles.map(r=>{if(r.group!==id)return r;const o={...r};delete o.group;return o;});
 const packed=tidyGroups(next,groups);
 return {roles:packed[0],roleGroups:packed[1]};
}

export function deleteGroup(roles,groups,id){
 const gone=roles.filter(r=>r.group===id).map(r=>r.id);
 return deleteRoles(roles,groups,gone);
}

export function toggleGroupOpen(groups,id){
 return (groups||[]).map(g=>g.id===id?{...g,open:g.open===false}:g);
}

export function addFavorite(pool,entry){
 const voice=String(entry?.voice??'').trim();
 if(!voice)throw Error('先填音色 ID');
 const list=normalizeVoicePool(pool);
 if(list.some(f=>poolKey(f)===voice))throw Error('这个音色已经在收藏夹里了');
 const next=normalizeVoicePool([{voice,name:entry.name,style:entry.style},...list]);
 if(!next.some(f=>poolKey(f)===voice))throw Error('收藏夹已满，未能保存这个音色');
 return next;
}

export function updateFavorite(pool,voice,patch){
 const id=String(voice||'').trim();
 const list=normalizeVoicePool(pool);
 const at=list.findIndex(f=>poolKey(f)===id);
 if(at<0)throw Error('这个音色不在收藏夹里');
 const next=[...list];
 next[at]={...next[at],...patch,voice:id};
 return normalizeVoicePool(next);
}

export function removeFavorite(pool,voice){
 const id=String(voice||'').trim();
 return normalizeVoicePool(pool).filter(f=>poolKey(f)!==id);
}

export function isFavorite(pool,voice){return normalizeVoicePool(pool).some(f=>poolKey(f)===String(voice||'').trim());}

export function matchFavorite(entry,query){
 const word=String(query||'').trim().toLowerCase();
 if(!word)return true;
 return [entry.name,entry.style,entry.voice].filter(Boolean).join(' ').toLowerCase().includes(word);
}

export function auditionGate(role,phrase=AUDITION_PHRASE){
 if(role?.blocked)return {allowed:false,reason:'角色已屏蔽，不会试听'};
 if(!String(role?.voice||'').trim())return {allowed:false,reason:'还没有选择音色'};
 return {allowed:true,phrase,hint:`试听会向 Fish 发送一句「${phrase}」，可能消耗语音额度。不会自动播放。`};
}

/** Names in aliases that already belong to another role (for the merge-on-save confirm). */
export function aliasTwins(roles,role){
 const aliases=cleanAliases(role.aliases,role.name);
 return (roles||[]).filter(x=>x.id!==role.id&&aliases.includes(x.name));
}
