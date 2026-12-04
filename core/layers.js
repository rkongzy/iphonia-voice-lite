// Grouped lists (角色), after ST-iPhonie core/layers.js. A row carries its group id; groups are a list of their own.

const cleanGroup=(g,fallback)=>({id:String(g.id),name:String(g.name??'').trim().slice(0,40)||fallback,open:g.open!==false});

/** A grouped list made tidy: each group's rows together where its first one is, empty groups dropped. [rows, groups]. */
export function tidyGroups(rows,list,fallback='新建组'){
 const groups=new Map();
 for(const g of Array.isArray(list)?list:[]){
  if(!g||typeof g!=='object'||!g.id||groups.has(String(g.id)))continue;
  groups.set(String(g.id),cleanGroup(g,fallback));
 }
 const out=[],placed=new Set();
 for(const s of rows)if(s.group&&!groups.has(s.group))delete s.group;
 for(const s of rows){
  if(placed.has(s))continue;
  if(!s.group){out.push(s);placed.add(s);continue;}
  for(const m of rows)if(m.group===s.group&&!placed.has(m)){out.push(m);placed.add(m);}
 }
 const used=new Set(out.map(s=>s.group).filter(Boolean));
 return [out,[...groups.values()].filter(g=>used.has(g.id))];
}

/** A grouped list as it shows: [{style} | {group, styles}] in order. */
export function layerTree(rows,list){
 const groups=new Map((list||[]).map(g=>[g.id,g])),out=[],open=new Map();
 for(const style of rows){
  const group=style.group&&groups.get(style.group);
  if(!group){out.push({style});continue;}
  if(!open.has(group.id)){const entry={group,styles:[]};open.set(group.id,entry);out.push(entry);}
  open.get(group.id).styles.push(style);
 }
 return out;
}

/** Reorder rows to match tree ([{style:id}|{group,styles:[id]}]) and mark groups. [rows, groups]. Mutates rows. */
export function arrangeRows(rows,tree,fallback='新建组'){
 const byId=new Map(rows.map(s=>[s.id,s])),order=[],groups=[],seen=new Set();
 const take=(id,group)=>{
  const s=byId.get(String(id));
  if(!s||seen.has(s.id))return false;
  seen.add(s.id);
  if(group)s.group=group;else delete s.group;
  order.push(s);
  return true;
 };
 for(const entry of tree){
  if(entry?.group&&typeof entry.group==='object'){
   const g=cleanGroup({...entry.group,id:entry.group.id||newGroupId()},fallback);
   let any=false;
   for(const id of Array.isArray(entry.styles)?entry.styles:[])any=take(id,g.id)||any;
   if(any&&!groups.some(x=>x.id===g.id))groups.push(g);
  }else take(entry?.style);
 }
 for(const s of rows)if(!seen.has(s.id)){delete s.group;order.push(s);}
 return [order,groups];
}

function newGroupId(){return globalThis.crypto?.randomUUID?.()||('g-'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));}

export function freshGroupName(groups){
 const taken=new Set((groups||[]).map(g=>g.name));
 for(let n=1;;n++){const name=n===1?'新建组':`新建组 ${n}`;if(!taken.has(name))return name;}
}
