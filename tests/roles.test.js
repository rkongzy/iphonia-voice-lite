import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,normalize,policy,roleFor,validateRoles} from '../core/settings.js';
import {
 AUDITION_PHRASE,addFavorite,aliasTwins,auditionGate,cleanAliases,deleteGroup,deleteRoles,
 filterChips,filterRoles,isFavorite,makeGroup,mergeRoles,normalizeRole,normalizeVoicePool,
 packRoles,removeFavorite,renameGroup,roleSummary,saveRole,toggleGroupOpen,ungroup,
 updateFavorite,voiceLabel
} from '../core/roles.js';
import {layerTree} from '../core/layers.js';
import {favoritePickHtml,listRowsHtml,listToolsHtml,roleEditorHtml,roleRowHtml,rolesEntryHtml,rolesListHtml,rolesSheetHtml,voicePoolHtml} from '../core/roles-panel.js';

const role=(p={})=>normalizeRole({name:'阿青',aliases:['青'],voice:'voice-a',blocked:false,...p});

test('migrate old roles without ids and keep them on later normalize',()=>{
 const raw={...defaults(),roles:[{name:'阿青',aliases:['青'],voice:'voice-a',blocked:false},{name:'小白',aliases:[],voice:'',blocked:true}]};
 const first=normalize(raw);
 assert.equal(first.roles.length,2);
 assert.ok(first.roles[0].id);
 assert.ok(first.roles[1].id);
 assert.notEqual(first.roles[0].id,first.roles[1].id);
 assert.equal(first.roles[0].name,'阿青');
 assert.deepEqual(first.roles[0].aliases,['青']);
 assert.equal(first.roles[0].voice,'voice-a');
 assert.equal(first.roles[1].blocked,true);
 assert.deepEqual(first.roleGroups,[]);
 assert.deepEqual(first.voicePool,[]);
 const second=normalize(first);
 assert.equal(second.roles[0].id,first.roles[0].id);
 assert.equal(second.roles[1].id,first.roles[1].id);
});

test('search and filters cover name, alias, voice label, 待配音 and 已禁止',()=>{
 const pool=[{voice:'voice-a',name:'清亮女声',style:''}];
 const roles=[
  role({id:'1',name:'阿青',aliases:['青'],voice:'voice-a'}),
  role({id:'2',name:'小白',aliases:['白白'],voice:'',blocked:false}),
  role({id:'3',name:'旁白',aliases:[],voice:'narr',blocked:true})
 ];
 assert.deepEqual(filterRoles(roles,{query:'青'}).map(r=>r.id),['1']);
 assert.deepEqual(filterRoles(roles,{query:'白白'}).map(r=>r.id),['2']);
 assert.deepEqual(filterRoles(roles,{query:'清亮',pool}).map(r=>r.id),['1']);
 assert.deepEqual(filterRoles(roles,{query:'narr'}).map(r=>r.id),['3']);
 assert.deepEqual(filterRoles(roles,{filter:'voice'}).map(r=>r.id),['2']);
 assert.deepEqual(filterRoles(roles,{filter:'blocked'}).map(r=>r.id),['3']);
 const chips=Object.fromEntries(filterChips(roles).map(([k,l,n])=>[k,n]));
 assert.equal(chips.voice,1);
 assert.equal(chips.blocked,1);
 const tools=listToolsHtml(roles,{query:'',filter:''});
 assert.equal(tools.includes('搜索名字、别名、音色'),false);
 assert.match(listToolsHtml(roles.concat(roles,roles),{query:''}),/搜索名字、别名、音色/);
 assert.match(listToolsHtml(roles,{query:'青'}),/搜索名字、别名、音色/);
 assert.match(listToolsHtml(roles,{filter:'voice'}),/待配音 · 1/);
 assert.match(listRowsHtml(roles,[],pool,{query:'没有这个人'}),/没有这样的角色/);
});

test('blocked still blocks after migration, grouping and merge',()=>{
 const s=normalize({...defaults(),roles:[
  {name:'阿青',aliases:['青'],voice:'voice-a',blocked:true},
  {name:'小白',aliases:[],voice:'voice-b',blocked:false}
 ]});
 const line={role:'青',emotion:'',text:'你好'};
 assert.equal(policy(s,line).allowed,false);
 assert.equal(policy(s,line).reason,'角色已屏蔽');
 const grouped=makeGroup(s.roles,s.roleGroups,[s.roles[0].id,s.roles[1].id],'主线');
 const g=normalize({...s,...grouped});
 assert.equal(policy(g,line).allowed,false);
 assert.equal(g.roles[0].group,g.roleGroups[0].id);
 const merged=mergeRoles(g.roles,g.roleGroups,[g.roles[0].id,g.roles[1].id]);
 const m=normalize({...g,roles:merged.roles,roleGroups:merged.roleGroups});
 assert.equal(m.roles.length,1);
 assert.equal(m.roles[0].blocked,true);
 assert.ok(m.roles[0].aliases.includes('小白'));
 assert.equal(policy(m,{role:'小白',emotion:'',text:'你好'}).allowed,false);
 assert.equal(auditionGate(m.roles[0]).allowed,false);
});

test('merge aliases keeps the voiced role and the same voice',()=>{
 const a=role({id:'a',name:'夏尔',aliases:['少爷'],voice:'v1'});
 const b=role({id:'b',name:'夏尔·凡多姆海恩',aliases:['夏尔少爷'],voice:''});
 const result=mergeRoles([a,b],[],['a','b']);
 assert.equal(result.keep.id,'a');
 assert.equal(result.keep.voice,'v1');
 assert.deepEqual(result.keep.aliases.sort(),['夏尔少爷','夏尔·凡多姆海恩','少爷'].sort());
 assert.equal(result.roles.length,1);
});

test('group membership, rename, ungroup and delete',()=>{
 const roles=[role({id:'a',name:'阿青'}),role({id:'b',name:'小白',voice:'v2'}),role({id:'c',name:'旁白',voice:'v3'})];
 const made=makeGroup(roles,[],['a','b'],'主线');
 assert.equal(made.roleGroups.length,1);
 assert.equal(made.roleGroups[0].name,'主线');
 assert.equal(made.roles.filter(r=>r.group===made.group.id).length,2);
 assert.equal(made.roles.find(r=>r.id==='c').group,undefined);
 const tree=layerTree(made.roles,made.roleGroups);
 assert.equal(tree[0].group.name,'主线');
 assert.equal(tree[0].styles.length,2);
 const renamed=renameGroup(made.roleGroups,made.group.id,'卡内');
 assert.equal(renamed[0].name,'卡内');
 const split=ungroup(made.roles,renamed,made.group.id);
 assert.equal(split.roleGroups.length,0);
 assert.ok(split.roles.every(r=>!r.group));
 const again=makeGroup(roles,[],['a','b'],'主线');
 const dropped=deleteGroup(again.roles,again.roleGroups,again.group.id);
 assert.equal(dropped.roles.map(r=>r.id).join(),'c');
});

test('voicePool add, pick, update and heart state',()=>{
 const pool=addFavorite([],{voice:'abc123',name:'清亮',style:'姐姐'});
 assert.equal(isFavorite(pool,'abc123'),true);
 assert.equal(voiceLabel('abc123',pool),'清亮');
 assert.throws(()=>addFavorite(pool,{voice:'abc123'}),/已经在收藏夹/);
 const next=updateFavorite(pool,'abc123',{name:'更清亮',style:'温柔'});
 assert.equal(voiceLabel('abc123',next),'更清亮');
 const picked=favoritePickHtml(next);
 assert.match(picked,/data-action="choose-favorite"/);
 assert.match(picked,/abc123/);
 assert.match(picked,/更清亮/);
 const empty=removeFavorite(next,'abc123');
 assert.equal(empty.length,0);
 assert.equal(isFavorite(empty,'abc123'),false);
 const html=voicePoolHtml([]);
 assert.match(html,/还没有音色/);
});

test('saveRole and alias-twin merge; empty name rejected',()=>{
 const a=role({id:'a',name:'阿青',aliases:[],voice:'v1'});
 const b=role({id:'b',name:'青',aliases:[],voice:''});
 assert.throws(()=>saveRole([a],[],{id:'n',name:''}),/角色名不能为空/);
 const twins=aliasTwins([a,b],{id:'a',name:'阿青',aliases:['青']});
 assert.equal(twins[0].id,'b');
 const saved=saveRole([a,b],[],{...a,aliases:['青']},{mergeIds:['b']});
 assert.equal(saved.roles.length,1);
 assert.ok(saved.roles[0].aliases.includes('青'));
});

test('list and editor HTML match the compact 角色 panel',()=>{
 const roles=[role({id:'a',name:'阿青',voice:'voice-a'}),role({id:'b',name:'小白',voice:''}),role({id:'c',name:'反派',voice:'v3',blocked:true})];
 const state={roles,roleGroups:[],voicePool:[{voice:'voice-a',name:'清亮女声',style:''}]};
 const entry=rolesEntryHtml(roles);
 assert.match(entry,/data-act="open-roles"/);
 assert.match(entry,/3 个角色/);
 assert.match(entry,/1 个待配音/);
 assert.match(entry,/1 个已禁止/);
 const list=rolesListHtml(state,{});
 assert.match(list,/音色收藏夹/);
 assert.match(list,/清亮女声/);
 assert.match(list,/待配音/);
 assert.match(list,/已禁止/);
 assert.match(roleRowHtml(roles[0],state.voicePool),/data-action="edit-role"/);
 const editor=roleEditorHtml(roles[0],state,{dirty:false});
 assert.match(editor,/角色名称/);
 assert.match(editor,/data-field="aliases"/);
 assert.match(editor,/data-field="voice"/);
 assert.match(editor,/禁止此角色生成与播放语音/);
 assert.match(editor,/从收藏夹选/);
 assert.match(editor,/试听会向 Fish 发送一句/);
 assert.match(editor,new RegExp(AUDITION_PHRASE));
 assert.match(editor,/class="ivl-savebar"/);
 assert.match(editor,/class="ivl-save-state"/);
 assert.match(editor,/class="ivl-sheet-btn"[^>]*data-action="audition"|data-action="audition"[^>]*class="ivl-sheet-btn"/);
 assert.match(editor,/class="ivl-sheet-btn"[^>]*data-action="save-role"|data-action="save-role"[^>]*class="ivl-sheet-btn"/);
 assert.match(editor,/data-action="audition"><svg[^>]*width="18"[^>]*height="18"/);
 assert.doesNotMatch(editor,/ivl-savebar[\s\S]*menu_button/);
 const sheet=rolesSheetHtml('list',state,{query:'',filter:'',selecting:false,selected:new Set()});
 assert.match(sheet,/收集当前角色/);
 assert.match(sheet,/data-action="add-role"/);
 assert.match(sheet,/角色/);
});

test('audition gate never auto-plays and blocked wins',()=>{
 const open=auditionGate(role({voice:'v1'}));
 assert.equal(open.allowed,true);
 assert.equal(open.phrase,AUDITION_PHRASE);
 assert.match(open.hint,/可能消耗语音额度/);
 assert.match(open.hint,/不会自动播放/);
 assert.equal(auditionGate(role({voice:'',name:'x'})).allowed,false);
 assert.equal(auditionGate(role({voice:'v1',blocked:true})).allowed,false);
});

test('policy still uses name, aliases and blocked after ids exist',()=>{
 const s=normalize({...defaults(),roles:[{name:'阿青',aliases:['青','ＡＱ'],voice:'voice-a',blocked:false}]});
 assert.equal(roleFor(s,'ＡＱ').voice,'voice-a');
 assert.equal(policy(s,{role:'青',emotion:'',text:'你好'}).allowed,true);
 s.roles[0].blocked=true;
 assert.equal(policy(s,{role:'青',emotion:'',text:'你好'}).allowed,false);
 validateRoles(s.roles);
});

test('cleanAliases splits comma and顿号 and drops the role name',()=>{
 assert.deepEqual(cleanAliases('青、阿青, 小青', '阿青'),['青','小青']);
});

test('savebar icons stay a fixed 44px row and sheet SVGs cannot fill a button', async()=>{
 const {readFile}=await import('node:fs/promises');
 const {fileURLToPath}=await import('node:url');
 const path=await import('node:path');
 const root=fileURLToPath(new URL('..',import.meta.url));
 const css=await readFile(path.join(root,'style.css'),'utf8');
 assert.match(css,/\.ivl-roles-sheet svg\s*\{[^}]*width:\s*18px/);
 assert.match(css,/\.ivl-roles-sheet svg\s*\{[^}]*max-width:\s*18px/);
 assert.match(css,/\.ivl-roles-sheet svg\s*\{[^}]*flex:\s*none/);
 assert.match(css,/\.ivl-savebar\s*\{[^}]*flex-wrap:\s*nowrap/);
 assert.match(css,/\.ivl-savebar > \.ivl-sheet-btn\s*\{[^}]*max-height:\s*44px/);
 assert.match(css,/\.ivl-sheet-btn svg[^{]*\{[^}]*max-width:\s*18px/);
 assert.doesNotMatch(css,/\.ivl-savebar\s*\{[^}]*(?:position:\s*(?:sticky|fixed)|linear-gradient)/);
 assert.doesNotMatch(css,/\.ivl-savebar > \.menu_button/);
});
