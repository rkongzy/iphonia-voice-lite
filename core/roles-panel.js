import {escapeHTML as esc} from '../upstream/protocol.js';
import {
 AUDITION_PHRASE,addFavorite,aliasTwins,auditionGate,cleanAliases,deleteGroup,deleteRoles,
 filterChips,filterRoles,isFavorite,makeGroup,matchFavorite,mergeRoles,
 normalizeRole,removeFavorite,renameGroup,roleSummary,saveRole,toggleGroupOpen,
 ungroup,updateFavorite,voiceLabel
} from './roles.js';
import {layerTree as treeOf} from './layers.js';

const icon={
 search:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 next:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 back:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 add:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
 chevron:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 10l4 5 4-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 layers:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4l9 5-9 5L3 9l9-5zm0 11l8.2-4.5L21 14l-9 5-9-5 1.8-1.5L12 15z" fill="currentColor"/></svg>',
 heart:(on=false)=>`<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-8.2C1 9.2 2.2 6 5.6 6c2 0 3.2 1.1 4.1 2.3C10.7 7.1 11.9 6 13.9 6c3.4 0 4.6 3.2 2.8 5.8C19 15.6 12 20 12 20z" fill="${on?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
 play:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor"/></svg>',
 edit:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 16.8V20h3.2L18.6 8.6l-3.2-3.2L4 16.8zM16.7 4.1l3.2 3.2 1.1-1.1a2 2 0 000-2.8L19 3a2 2 0 00-2.8 0l-1.5 1.1z" fill="currentColor"/></svg>',
 trash:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 6V5a2 2 0 012-2h4a2 2 0 012 2v1h5v2H3V6h5zm1 4h2v8H9v-8zm4 0h2v8h-2v-8zM7 8h10l-.7 12.1A2 2 0 0114.3 22H9.7a2 2 0 01-2-1.9L7 8z" fill="currentColor"/></svg>',
 wave:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 close:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
};

function hue(seed){let h=0;for(const ch of String(seed||''))h=(h*31+ch.charCodeAt(0))>>>0;return h%360;}
export function avatarHtml(name, {size=44,blocked=false,voiced=false}={}){
 const ch=[...(String(name||'?').trim()||'?')][0];
 const cls=['ivl-avatar',voiced?'':'ivl-avatar-none',blocked?'ivl-avatar-blocked':''].filter(Boolean).join(' ');
 return `<span class="${cls}" style="--s:${size}px;--ivl-av:hsl(${hue(name)} 42% 46%)">${esc(ch)}</span>`;
}

function swipeRow(id,inner,actions,{className='',label=''}={}){
 const acts=actions.map(a=>`<button type="button" class="ivl-sw-act${a.danger?' ivl-sw-danger':''}" data-sw-act="${esc(a.key)}" aria-label="${esc(a.label)}">${icon[a.icon]||''}<span>${esc(a.label)}</span></button>`).join('');
 return `<div class="ivl-sw-row${className?' '+className:''}" data-sw-id="${esc(id)}" ${label?`aria-label="${esc(label)}"`:''}><div class="ivl-sw-actions">${acts}</div><div class="ivl-sw-main"><button type="button" class="ivl-sw-more" data-sw-more aria-label="操作" title="操作">⋯</button>${inner}</div></div>`;
}

export function rolesEntryHtml(roles){
 return `<button type="button" class="ivl-list-row" data-act="open-roles"><span class="ivl-list-row-text"><strong>角色</strong><small>${esc(roleSummary(roles))}</small></span>${icon.next}</button>`;
}

export function roleRowHtml(role,pool=[], {selecting=false,selected=false}={}){
 const voiced=!!role.voice,blocked=role.blocked===true;
 const sub=blocked?'<small class="ivl-role-blocked">已禁止</small>':voiced?`<small class="ivl-role-voice">${esc(voiceLabel(role.voice,pool))}</small>`:'<small class="ivl-unset">待配音</small>';
 const actions=[...(voiced&&!blocked?[{key:'audition',label:'试听',icon:'play'}]:[]),{key:'edit',label:'改',icon:'edit'},{key:'delete',label:'删除',icon:'trash',danger:true}];
 const row=`<button type="button" class="ivl-list-row ivl-role-row${blocked?' ivl-role-row-blocked':''}" data-action="edit-role" data-id="${esc(role.id)}">${avatarHtml(role.name,{blocked,voiced})}<span class="ivl-role-row-text"><strong>${esc(role.name||'未命名')}</strong>${sub}</span></button>`;
 if(selecting)return `<label class="ivl-pick-row${selected?' ivl-picked':''}"><input type="checkbox" data-pick="${esc(role.id)}" ${selected?'checked':''}><span class="ivl-pick-box" aria-hidden="true"></span>${row}</label>`;
 return swipeRow(role.id,row,actions,{label:role.name});
}

const GROUP_ACTIONS=[{key:'rename',label:'改名',icon:'edit'},{key:'ungroup',label:'解散',icon:'layers'},{key:'delete',label:'删除',icon:'trash',danger:true}];

export function groupRowHtml(group,members,{selecting=false}={}){
 const pending=members.filter(r=>!r.voice).length;
 const meta=`${members.length} 个角色${pending?` · ${pending} 个待配音`:''}`;
 const inner=`<button type="button" class="ivl-list-row ivl-style-group-row" data-action="toggle-group" data-id="${esc(group.id)}" aria-expanded="${group.open!==false}"><span class="ivl-style-group-chevron">${icon.chevron}</span><span class="ivl-style-group-art">${icon.layers}</span><span class="ivl-role-row-text"><strong data-group-name>${esc(group.name)}</strong><small>${esc(meta)}</small></span></button>`;
 if(selecting)return `<div class="ivl-group-block">${inner}</div>`;
 return swipeRow('g:'+group.id,inner,GROUP_ACTIONS,{className:'ivl-style-group',label:group.name});
}

export function listToolsHtml(roles,{query='',filter=''}={}){
 const chips=filterChips(roles,filter);
 const search=roles.length>8||query?`<div class="ivl-field ivl-role-search"><input class="ivl-search" type="search" data-role-search value="${esc(query)}" placeholder="搜索名字、别名、音色" aria-label="搜索角色" autocomplete="off"></div>`:'';
 const filters=(roles.length>3||filter)&&chips.length?`<div class="ivl-grid-choices ivl-role-filters" role="group" aria-label="筛选">${chips.map(([key,label,n])=>`<button type="button" data-action="role-filter" data-key="${esc(key)}" aria-pressed="${filter===key}">${esc(label)} · ${n}</button>`).join('')}</div>`:'';
 return search+filters;
}

export function listRowsHtml(roles,groups,pool,{query='',filter='',selecting=false,selected=new Set()}={}){
 const word=String(query||'').trim();
 if(word||filter){
  const shown=filterRoles(roles,{query,filter,pool});
  return shown.map(r=>roleRowHtml(r,pool,{selecting,selected:selected.has(r.id)})).join('')||'<p class="ivl-hint ivl-role-none">没有这样的角色</p>';
 }
 const tree=treeOf(roles,groups);
 if(!tree.length)return '';
 return tree.map(e=>{
  if(e.style)return roleRowHtml(e.style,pool,{selecting,selected:selected.has(e.style.id)});
  const body=e.styles.map(r=>roleRowHtml(r,pool,{selecting,selected:selected.has(r.id)})).join('');
  return groupRowHtml(e.group,e.styles,{selecting})+`<div class="ivl-style-group-body" data-group-body="${esc(e.group.id)}"${e.group.open===false?' data-closed':''}><div class="ivl-style-group-inner">${body}</div></div>`;
 }).join('');
}

export function rolesListHtml(state,{query='',filter='',selecting=false,selected=new Set()}={}){
 const roles=state.roles||[],pool=state.voicePool||[];
 const rows=listRowsHtml(roles,state.roleGroups||[],pool,{query,filter,selecting,selected});
 const poolN=pool.length;
 return `<div class="ivl-rp-group"><button type="button" class="ivl-list-row" data-action="voice-pool"><span class="ivl-list-row-text"><strong>音色收藏夹</strong><small>${poolN?`${poolN} 个音色 · 角色页填音色时可以直接选`:'还是空的：点 ♡ 收藏当前 ID，或在收藏夹里手动添加'}</small></span>${icon.next}</button></div>`
  +listToolsHtml(roles,{query,filter})
  +(roles.length?`<div class="ivl-rp-group ivl-style-list ivl-role-list" data-role-list>${rows}</div>`:`<div class="ivl-rp-actions"><button type="button" class="ivl-sheet-btn" data-action="add-role">${icon.add}新增角色</button></div>`);
}

export function roleEditorHtml(role,state,{dirty=false}={}){
 const groups=state.roleGroups||[],pool=state.voicePool||[];
 const voiced=!!role.voice,blocked=role.blocked===true;
 const fav=voiced&&isFavorite(pool,role.voice);
 return `<div class="ivl-role-editor" data-role-editor>
  <div class="ivl-id-head">
   ${avatarHtml(role.name||'新',{size:56,blocked,voiced})}
   <div class="ivl-id-head-text">
    <strong data-id-name>${esc(role.name||'新角色')}</strong>
    <small data-id-voice>${blocked?'已禁止':voiced?esc(voiceLabel(role.voice,pool)):'待配音'}</small>
   </div>
  </div>
  <div class="ivl-rp-group ivl-rp-pad">
   <label class="ivl-field"><span>角色名称</span><input data-field="name" value="${esc(role.name||'')}" placeholder="与台词里的说话者一致" autocomplete="off"></label>
   <label class="ivl-field"><span>别名</span><input data-field="aliases" value="${esc((role.aliases||[]).join('、'))}" placeholder="正文里的其他叫法，用逗号隔开" autocomplete="off"></label>
   <p class="ivl-hint">正文里有时写全名、有时只写名或姓：把其他叫法填在这里，都用这个角色的音色。</p>
   ${groups.length?`<label class="ivl-field"><span>分组</span><select data-field="group"><option value="" ${role.group?'':'selected'}>不分组</option>${groups.map(g=>`<option value="${esc(g.id)}" ${role.group===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label>`:''}
  </div>
  <div class="ivl-rp-title">声音</div>
  <div class="ivl-rp-group ivl-rp-pad">
   <div class="ivl-voice-row"><span class="ivl-disc">${icon.wave}</span><div>${voiced?`<strong>${esc(voiceLabel(role.voice,pool))}</strong><small class="ivl-mono">${esc(role.voice)}</small>`:'<strong class="ivl-unset">还没有选择音色</strong><small>粘贴音色 ID，或从收藏夹选择</small>'}</div></div>
   <label class="ivl-field"><span>音色 ID</span><input data-field="voice" value="${esc(role.voice||'')}" placeholder="粘贴 Fish 音色 ID" autocomplete="off" spellcheck="false"></label>
   <div class="ivl-fav-actions">
    ${pool.length?`<button type="button" class="ivl-chip-button" data-action="pick-favorite">${icon.heart(true)}从收藏夹选</button>`:''}
    ${voiced?(fav?'<small class="ivl-hint">这个音色已收藏</small>':`<button type="button" class="ivl-text-button" data-action="pool-add">${icon.heart(false)}收藏这个音色</button>`):''}
   </div>
   <p class="ivl-hint">本版不探测 Fish 音色列表。把 ID 粘贴到上面，或从收藏夹里选一个已保存的 ID。</p>
   <label class="ivl-setting-row"><span class="ivl-row-text"><span class="ivl-row-title">禁止此角色生成与播放语音</span></span><span class="ivl-switch"><input type="checkbox" data-field="blocked" ${blocked?'checked':''}><span class="ivl-switch-track" aria-hidden="true"></span></span></label>
  </div>
  <div class="ivl-savebar"><span class="ivl-save-state" data-save-state>${dirty?'未保存':'草稿'}</span>
   <button type="button" class="ivl-sheet-btn" data-action="audition">${icon.play}试听</button>
   <button type="button" class="ivl-sheet-btn" data-action="save-role">保存</button>
  </div>
  <p class="ivl-hint">试听会向 Fish 发送一句「${esc(AUDITION_PHRASE)}」，可能消耗语音额度；不会自动播放。</p>
  ${role.id?`<div class="ivl-rp-actions"><button type="button" class="ivl-text-button ivl-danger-text" data-action="delete-role">${icon.trash}删除角色配音</button></div>`:''}
 </div>`;
}

export function voicePoolHtml(pool,{query=''}={}){
 const word=String(query||'').trim().toLowerCase();
 const rows=(pool||[]).filter(f=>!word||matchFavorite(f,word));
 const search=`<div class="ivl-field"${pool.length?'':' hidden'} data-pool-search-wrap><input class="ivl-search" type="search" data-pool-search value="${esc(query)}" placeholder="搜索音色、备注或 ID" aria-label="搜索音色收藏夹"></div>`;
 if(!pool.length)return search+'<p class="ivl-hint">还没有音色。在角色页点 ♡ 收藏，或点「添加音色」填音色 ID。</p>';
 if(!rows.length)return search+'<p class="ivl-hint">没有匹配的音色。</p>';
 return search+`<div class="ivl-rp-group ivl-style-list" data-pool-list>${rows.map(f=>`<button type="button" class="ivl-list-row" data-action="edit-favorite" data-voice="${esc(f.voice)}"><span class="ivl-disc">${icon.heart(true)}</span><span class="ivl-list-row-text"><strong>${esc(f.name)}</strong><small>${esc(f.style||'没有备注')}</small><small class="ivl-mono">${esc(f.voice)}</small></span></button>`).join('')}</div>`;
}

export function favoriteFormHtml(entry,{fresh=true,manual=false}={}){
 return `<div class="ivl-fav-form">
  ${manual?`<label class="ivl-field"><span>音色 ID</span><input data-field="fav-voice" value="${esc(entry.voice||'')}" placeholder="粘贴音色 ID" autocomplete="off" spellcheck="false"></label>`:`<div class="ivl-field"><span>音色 ID</span><small class="ivl-mono ivl-fav-id">${esc(entry.voice)}</small></div>`}
  <label class="ivl-field"><span>名字</span><input data-field="fav-name" value="${esc(entry.name||'')}" maxlength="60" placeholder="自己认得出的名字"></label>
  <label class="ivl-field"><span>备注</span><input data-field="fav-style" value="${esc(entry.style||'')}" maxlength="120" placeholder="例如：温柔、清亮、适合姐姐角色"></label>
  <div class="ivl-rp-actions">${fresh?'':`<button type="button" class="ivl-sheet-btn" data-action="fav-remove">取消收藏</button>`}<button type="button" class="ivl-sheet-btn" data-action="fav-save">${fresh?'收藏':'保存'}</button></div>
 </div>`;
}

export function favoritePickHtml(pool,{query=''}={}){
 const word=String(query||'').trim().toLowerCase();
 const rows=(pool||[]).filter(f=>!word||matchFavorite(f,word));
 const search=pool.length?`<div class="ivl-field"><input class="ivl-search" type="search" data-fav-pick-search value="${esc(query)}" placeholder="搜索收藏的音色、备注或 ID" aria-label="搜索收藏的音色"></div>`:'';
 if(!pool.length)return '<p class="ivl-hint">收藏夹还是空的。先收藏一个音色 ID。</p>';
 if(!rows.length)return search+'<p class="ivl-hint">没有匹配的音色。</p>';
 return search+`<div class="ivl-rp-group">${rows.map(f=>`<button type="button" class="ivl-list-row" data-action="choose-favorite" data-voice="${esc(f.voice)}"><span class="ivl-disc">${icon.heart(true)}</span><span class="ivl-list-row-text"><strong>${esc(f.name)}</strong>${f.style?`<small>${esc(f.style)}</small>`:''}<small class="ivl-mono">${esc(f.voice)}</small></span></button>`).join('')}</div>`;
}

function sheetChrome({title,eyebrow,onBack='back',add='',extra=''}){
 return `<header class="ivl-rp-head">
  <button type="button" class="ivl-rp-icon" data-action="${onBack}" aria-label="返回">${icon.back}</button>
  <div class="ivl-rp-heading"><span class="ivl-eyebrow">${esc(eyebrow||'')}</span><h2>${esc(title)}</h2></div>
  <div class="ivl-rp-head-actions">${extra}${add?`<button type="button" class="ivl-rp-icon" data-action="${add}" aria-label="添加">${icon.add}</button>`:''}</div>
 </header>`;
}

export function rolesSheetHtml(view,state,ui){
 if(view==='editor')return `<div class="ivl-roles-sheet" role="dialog" aria-modal="true" aria-labelledby="ivl-rp-title">${sheetChrome({title:ui.role?.id?'角色配音':'新增角色',eyebrow:'Voice Route',onBack:'back-list'})}<div class="ivl-rp-body" id="ivl-rp-title">${roleEditorHtml(ui.role,state,{dirty:ui.dirty})}</div></div>`;
 if(view==='pool')return `<div class="ivl-roles-sheet" role="dialog" aria-modal="true" aria-labelledby="ivl-rp-title">${sheetChrome({title:'音色收藏夹',eyebrow:'Voice Pool',onBack:ui.fromEditor?'back-editor':'back-list',add:'pool-new'})}<div class="ivl-rp-body" id="ivl-rp-title">${voicePoolHtml(state.voicePool||[],{query:ui.poolQuery||''})}</div></div>`;
 if(view==='fav-form')return `<div class="ivl-roles-sheet" role="dialog" aria-modal="true" aria-labelledby="ivl-rp-title">${sheetChrome({title:ui.formTitle||'添加音色',eyebrow:'Favorite',onBack:'back-pool'})}<div class="ivl-rp-body" id="ivl-rp-title">${favoriteFormHtml(ui.entry,ui)}</div></div>`;
 if(view==='fav-pick')return `<div class="ivl-roles-sheet" role="dialog" aria-modal="true" aria-labelledby="ivl-rp-title">${sheetChrome({title:'从收藏夹选',eyebrow:'Favorites',onBack:'back-editor'})}<div class="ivl-rp-body" id="ivl-rp-title">${favoritePickHtml(state.voicePool||[],{query:ui.favQuery||''})}</div></div>`;
 const extra=ui.selecting
  ?'<button type="button" class="ivl-chip-button" data-action="select-done">完成</button>'
  :'<button type="button" class="ivl-chip-button" data-action="select-start">多选</button><button type="button" class="ivl-chip-button" data-action="discover">收集当前角色</button>';
 const bar=ui.selecting?`<div class="ivl-sw-bar" data-bulk-bar><span class="ivl-sw-count">已选 <i data-sel-count>${ui.selected?.size||0}</i></span><span class="ivl-sw-bar-gap"></span><button type="button" data-action="bulk-group">建组</button><button type="button" data-action="bulk-merge">合并成别名</button><button type="button" class="ivl-sw-danger" data-action="bulk-delete">删除</button></div>`:'';
 return `<div class="ivl-roles-sheet" role="dialog" aria-modal="true" aria-labelledby="ivl-rp-title">${sheetChrome({title:'角色',eyebrow:`Character · ${String((state.roles||[]).length).padStart(2,'0')}`,onBack:'close',add:'add-role',extra})}<div class="ivl-rp-body" id="ivl-rp-title">${rolesListHtml(state,ui)}</div>${bar}<p class="ivl-hint ivl-rp-gesture">点一行进入编辑。左滑或点 ⋯：试听、改、删除。多选：建组、合并成别名、删除。点组名展开或收起。</p></div>`;
}

function bindSwipe(list, {onAction,onTap}){
 if(!list)return {dispose(){},done(){}};
 let open=null,start=null;
 const close=()=>{if(!open)return;open.classList.remove('ivl-sw-open');open.style.setProperty('--sw-p','0');open=null;};
 const pointerDown=e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  const row=e.target.closest('.ivl-sw-row');
  if(!row||e.target.closest('[data-sw-act],[data-sw-more]'))return;
  const x=e.clientX,y=e.clientY;
  start={row,x,y,px:Number(row.style.getPropertyValue('--sw-p'))||0,moved:false,axis:''};
 };
 const pointerMove=e=>{
  if(!start)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(!start.axis&&Math.hypot(dx,dy)>8)start.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';
  if(start.axis!=='x')return;
  e.preventDefault();
  start.moved=true;
  if(open&&open!==start.row)close();
  const width=start.row.querySelector('.ivl-sw-actions')?.offsetWidth||200;
  const next=Math.min(0,Math.max(-width,start.px+dx));
  start.row.style.setProperty('--sw-p',String(next));
  start.row.style.setProperty('--sw-w',width+'px');
 };
 const pointerUp=e=>{
  if(!start)return;
  const row=start.row,moved=start.moved,axis=start.axis;
  const width=row.querySelector('.ivl-sw-actions')?.offsetWidth||200;
  const px=Number(row.style.getPropertyValue('--sw-p'))||0;
  start=null;
  if(axis==='x'&&moved){
   if(px<-width*0.35){row.classList.add('ivl-sw-open');row.style.setProperty('--sw-p',String(-width));open=row;}
   else{row.classList.remove('ivl-sw-open');row.style.setProperty('--sw-p','0');if(open===row)open=null;}
   return;
  }
  if(!moved){
   const act=e.target.closest('[data-sw-act]');
   if(act){onAction?.(act.dataset.swAct,row.dataset.swId);close();return;}
   if(e.target.closest('[data-sw-more]')){
    if(open===row){close();return;}
    close();
    const w=row.querySelector('.ivl-sw-actions')?.offsetWidth||200;
    row.style.setProperty('--sw-w',w+'px');
    row.style.setProperty('--sw-p',String(-w));
    row.classList.add('ivl-sw-open');
    open=row;
    return;
   }
   const id=row.dataset.swId;
   if(id)onTap?.(id,e);
  }
 };
 list.addEventListener('pointerdown',pointerDown);
 list.addEventListener('pointermove',pointerMove,{passive:false});
 list.addEventListener('pointerup',pointerUp);
 list.addEventListener('pointercancel',()=>{start=null;});
 return {dispose(){list.removeEventListener('pointerdown',pointerDown);list.removeEventListener('pointermove',pointerMove);list.removeEventListener('pointerup',pointerUp);close();},done:close};
}

export function createRolesPanel(options){
 const opt=options,drafts=new Map();
 let shell=null,view='list',current=null,query='',filter='',selecting=false,selected=new Set();
 let poolQuery='',favQuery='',form=null,fromEditor=false,dirty=false,listScroll=0,swipe=null,historyDepth=0,locked=false;

 const state=()=>opt.getState();
 const notify=(msg,err)=>opt.notify?.(msg,{error:!!err});
 const confirm=async(title,body)=>!!await opt.confirm?.(title,body);
 const persist=patch=>opt.persist(patch);

 function lockScroll(on){
  if(on&&!locked){locked=true;opt.host?.ownerDocument?.documentElement?.classList.add('ivl-roles-open');}
  if(!on&&locked){locked=false;opt.host?.ownerDocument?.documentElement?.classList.remove('ivl-roles-open');}
 }
 function pushHist(){
  try{opt.history?.pushState({ivlRoles:true,n:++historyDepth},'');}catch{}
 }
 function goView(next){view=next;render();}

 function paintList(){
  const list=shell?.querySelector('[data-role-list]');
  if(list)list.innerHTML=listRowsHtml(state().roles,state().roleGroups||[],state().voicePool||[],{query,filter,selecting,selected});
  const count=shell?.querySelector('[data-sel-count]');
  if(count)count.textContent=String(selected.size);
  bindList();
 }

 function bindList(){
  swipe?.dispose();
  swipe=bindSwipe(shell?.querySelector('[data-role-list]'),{
   onTap:(id,e)=>{
    if(selecting)return;
    if(id.startsWith('g:'))toggle(id.slice(2));
    else edit(id);
   },
   onAction:async(key,id)=>{
    try{
     if(id.startsWith('g:'))return groupAction(key,id.slice(2));
     const role=state().roles.find(r=>r.id===id);
     if(!role)return;
     if(key==='edit')edit(id);
     else if(key==='audition')await playAudition(role);
     else if(key==='delete'&&await confirm(`删除角色「${role.name}」？`,'其他角色的音色和预设会保留。')){
      persist(deleteRoles(state().roles,state().roleGroups, [id]));
      drafts.delete(id);render();
     }
    }catch(error){notify(error.message,true);}
   }
  });
 }

 async function groupAction(key,id){
  const groups=state().roleGroups||[];
  const group=groups.find(g=>g.id===id);
  if(!group)return;
  const members=state().roles.filter(r=>r.group===id);
  if(key==='rename'){
   const name=opt.prompt?.('组名',group.name);
   if(name==null)return;
   persist({roleGroups:renameGroup(groups,id,name)});
   render();return;
  }
  if(key==='ungroup'){persist(ungroup(state().roles,groups,id));render();return;}
  if(key==='delete'&&await confirm(`删除组「${group.name}」？`,`里面的 ${members.length} 个角色和他们的音色设置会一起删掉。只想拆开组，用「解散」。`)){
   persist(deleteGroup(state().roles,groups,id));
   render();
  }
 }
 function toggle(id){persist({roleGroups:toggleGroupOpen(state().roleGroups||[],id)});paintList();}

 function edit(id){
  if(view==='list')listScroll=shell?.querySelector('.ivl-rp-body')?.scrollTop||0;
  const saved=state().roles.find(r=>r.id===id);
  if(!saved){notify('角色已不存在',true);return;}
  current=drafts.get(id)||structuredClone(saved);
  drafts.set(id,current);
  dirty=false;
  goView('editor');
 }
 function create(name=''){
  current=drafts.get('new')||normalizeRole({name:'',aliases:[],voice:'',blocked:false});
  if(name)current.name=name;
  drafts.set('new',current);
  dirty=true;
  goView('editor');
 }

 async function playAudition(role){
  const gate=auditionGate(role);
  if(!gate.allowed){notify(gate.reason,true);return;}
  if(!await confirm('试听这个音色？',gate.hint+' 仍要继续？'))return;
  await opt.audition?.(role,gate.phrase);
 }

 function render(){
  const host=opt.host;if(!host)return;
  swipe?.dispose();swipe=null;
  const ui={query,filter,selecting,selected,role:current,dirty,poolQuery,favQuery,fromEditor,entry:form?.entry,fresh:form?.fresh,manual:form?.manual,formTitle:form?.title};
  const html=rolesSheetHtml(view,state(),ui);
  if(!shell){shell=host.ownerDocument.createElement('div');shell.className='ivl-roles-host';host.append(shell);}
  shell.innerHTML=html;
  const body=shell.querySelector('.ivl-rp-body');
  if(view==='list'&&body)body.scrollTop=listScroll;
  if(view==='list')bindList();
  lockScroll(true);
 }

 function onClick(e){
  const b=e.target.closest('[data-action],[data-act],[data-pick]');
  // pick labels handled by change
  const action=b?.dataset.action||b?.dataset.act;
  if(!action)return;
  e.preventDefault();
  handle(action,b).catch(error=>notify(error.message,true));
 }

 async function handle(action,el){
  switch(action){
   case 'close':close();break;
   case 'back':
   case 'back-list':
    if(view==='editor'||view==='pool'||view==='fav-pick'||view==='fav-form'){current=view==='editor'?current:current;view='list';render();const body=shell.querySelector('.ivl-rp-body');if(body)body.scrollTop=listScroll;break;}
    close();break;
   case 'back-editor':view='editor';form=null;render();break;
   case 'back-pool':view='pool';form=null;render();break;
   case 'add-role':create();break;
   case 'discover':{
    const added=await opt.discover?.()||[];
    notify(added.length?`已加入 ${added.length} 个角色，未选择音色、未生成语音`:'没有发现新的角色');
    render();break;
   }
   case 'role-filter':
    filter=filter===el.dataset.key?'':el.dataset.key;
    swipe?.done();
    for(const btn of shell.querySelectorAll('[data-action=role-filter]'))btn.setAttribute('aria-pressed',String(btn.dataset.key===filter));
    paintList();break;
   case 'edit-role':if(!selecting)edit(el.dataset.id);break;
   case 'toggle-group':if(!selecting)toggle(el.dataset.id);break;
   case 'select-start':selecting=true;selected=new Set();render();break;
   case 'select-done':selecting=false;selected=new Set();render();break;
   case 'bulk-group':{
    if(!selected.size){notify('先选要进组的角色',true);return;}
    persist(makeGroup(state().roles,state().roleGroups, [...selected]));
    selecting=false;selected=new Set();render();notify('已建组');break;
   }
   case 'bulk-merge':{
    if(selected.size<2){notify('至少选两个角色才能合并',true);return;}
    const ids=[...selected],all=state().roles,roles=ids.map(id=>all.find(r=>r.id===id)).filter(Boolean);
    const keep=roles.find(r=>r.voice)||roles[0],others=roles.filter(r=>r!==keep);
    if(!await confirm(`合并成「${keep.name}」？`,`${others.map(r=>r.name).join('、')} 会变成这个角色的别名，以后都用同一个音色。`))return;
    const result=mergeRoles(state().roles,state().roleGroups,ids);
    persist({roles:result.roles,roleGroups:result.roleGroups});
    for(const r of others)drafts.delete(r.id);
    drafts.delete(keep.id);
    selecting=false;selected=new Set();render();
    notify(`已合并成「${keep.name}」`);break;
   }
   case 'bulk-delete':{
    if(!selected.size){notify('先选要删除的角色',true);return;}
    if(!await confirm(`删除这 ${selected.size} 个角色？`,'他们的音色设置会一起删掉，其他角色保留。'))return;
    persist(deleteRoles(state().roles,state().roleGroups,[...selected]));
    for(const id of selected)drafts.delete(id);
    selecting=false;selected=new Set();render();break;
   }
   case 'save-role':{
    const aliases=cleanAliases(current.aliases,current.name);
    const twins=aliasTwins(state().roles,{...current,aliases});
    const mergeIds=[];
    if(twins.length&&await confirm(`把「${twins.map(x=>x.name).join('」「')}」合并进来？`,`${twins.length>1?'这些名字':'这个名字'}现在是单独的角色。合并后删掉${twins.length>1?'它们':'它'}，以后都用「${current.name.trim()}」的音色。`))mergeIds.push(...twins.map(x=>x.id));
    const previous=current.id||'new',wasNew=!state().roles.some(r=>r.id===current.id);
    const packed=saveRole(state().roles,state().roleGroups,current,{mergeIds});
    persist(packed);
    for(const id of mergeIds)drafts.delete(id);
    drafts.delete(previous);
    current=packed.role;
    drafts.set(current.id,current);
    dirty=false;
    render();
    const mark=shell.querySelector('[data-save-state]');if(mark)mark.textContent='已保存';
    notify('角色配音已保存');break;
   }
   case 'delete-role':
    if(current?.id&&await confirm('删除角色配音？','其他角色的音色和预设会保留。')){
     persist(deleteRoles(state().roles,state().roleGroups,[current.id]));
     drafts.delete(current.id);current=null;view='list';render();
    }
    break;
   case 'audition':await playAudition(current);break;
   case 'voice-pool':fromEditor=view==='editor';poolQuery='';goView('pool');break;
   case 'pick-favorite':favQuery='';goView('fav-pick');break;
   case 'pool-add':
    form={entry:{voice:current.voice,name:(current.name||'')+' 的音色',style:''},fresh:true,manual:false,title:'收藏音色'};
    goView('fav-form');break;
   case 'pool-new':
    form={entry:{voice:'',name:'',style:''},fresh:true,manual:true,title:'添加音色'};
    goView('fav-form');break;
   case 'edit-favorite':{
    const entry=(state().voicePool||[]).find(f=>f.voice===el.dataset.voice);
    if(!entry)return;
    form={entry:{...entry},fresh:false,manual:false,title:'收藏的音色'};
    goView('fav-form');break;
   }
   case 'choose-favorite':{
    const f=(state().voicePool||[]).find(x=>x.voice===el.dataset.voice);
    if(!f||!current)return;
    current.voice=f.voice;dirty=true;drafts.set(current.id||'new',current);
    view='editor';render();break;
   }
   case 'fav-save':{
    const box=shell;
    const voice=form.manual?(box.querySelector('[data-field=fav-voice]')?.value||''):form.entry.voice;
    const name=box.querySelector('[data-field=fav-name]')?.value||'';
    const style=box.querySelector('[data-field=fav-style]')?.value||'';
    let pool=state().voicePool||[];
    if(form.fresh)pool=addFavorite(pool,{voice,name,style});
    else pool=updateFavorite(pool,form.entry.voice,{name,style});
    persist({voicePool:pool});
    notify(form.fresh?'已收藏':'已保存');
    view=fromEditor?'editor':'pool';form=null;render();break;
   }
   case 'fav-remove':{
    persist({voicePool:removeFavorite(state().voicePool,form.entry.voice)});
    notify('已取消收藏');
    view=fromEditor?'editor':'pool';form=null;render();break;
   }
  }
 }

 function onInput(e){
  const el=e.target;
  if(el.matches('[data-role-search]')){query=el.value;swipe?.done();paintList();return;}
  if(el.matches('[data-pool-search]')){poolQuery=el.value;const body=shell.querySelector('.ivl-rp-body');if(body)body.innerHTML=voicePoolHtml(state().voicePool||[],{query:poolQuery});return;}
  if(el.matches('[data-fav-pick-search]')){favQuery=el.value;const body=shell.querySelector('.ivl-rp-body');if(body)body.innerHTML=favoritePickHtml(state().voicePool||[],{query:favQuery});return;}
  if(!current||!el.matches('[data-field]'))return;
  if(el.dataset.field==='blocked')current.blocked=el.checked;
  else if(el.dataset.field==='aliases')current.aliases=cleanAliases(el.value,current.name);
  else if(el.dataset.field==='group'){if(el.value)current.group=el.value;else delete current.group;}
  else current[el.dataset.field]=el.value;
  dirty=true;
  const mark=shell.querySelector('[data-save-state]');if(mark)mark.textContent='未保存';
  if(el.dataset.field==='name'){const n=shell.querySelector('[data-id-name]');if(n)n.textContent=el.value||'新角色';}
  if(el.dataset.field==='voice'){const n=shell.querySelector('[data-id-voice]');if(n)n.textContent=el.value?voiceLabel(el.value,state().voicePool||[]):'待配音';}
 }

 function onChange(e){
  const pick=e.target.closest('[data-pick]');
  if(pick){if(pick.checked)selected.add(pick.dataset.pick);else selected.delete(pick.dataset.pick);paintList();return;}
  onInput(e);
 }

 function onKey(e){if(e.key==='Escape'){if(view!=='list'){view='list';render();}else close();}}

 const onPop=()=>{if(!shell)return;if(view!=='list'){view='list';form=null;current=current;try{opt.history?.pushState({ivlRoles:true,n:1},'');}catch{}render();return;}close({fromHistory:true});};

 function open(opts={}){
  const first=!shell;
  if(first)pushHist();
  if(view==='list'){query=query||'';}
  if(first){view='list';query='';filter='';selecting=false;selected=new Set();current=null;form=null;}
  render();
  if(opts.createName!=null)create(opts.createName);
  else if(opts.editId)edit(opts.editId);
  if(first){
   opt.doc?.addEventListener('keydown',onKey);
   opt.doc?.defaultView?.addEventListener('popstate',onPop);
   shell?.addEventListener('click',onClick);
   shell?.addEventListener('input',onInput);
   shell?.addEventListener('change',onChange);
  }
 }

 function close({fromHistory=false}={}){
  swipe?.dispose();swipe=null;
  shell?.removeEventListener('click',onClick);
  shell?.removeEventListener('input',onInput);
  shell?.removeEventListener('change',onChange);
  opt.doc?.removeEventListener('keydown',onKey);
  opt.doc?.defaultView?.removeEventListener('popstate',onPop);
  shell?.remove();shell=null;view='list';current=null;lockScroll(false);
  if(!fromHistory&&historyDepth){
   historyDepth=0;
   try{if(opt.history?.state?.ivlRoles)opt.history.back();}catch{}
  }
 }

 return {
  open,close,
  isOpen:()=>!!shell,
  refresh(){if(shell&&view==='list')render();},
  dispose(){close({fromHistory:true});drafts.clear();},
  // test hooks
  get view(){return view;},
  get current(){return current;}
 };
}
