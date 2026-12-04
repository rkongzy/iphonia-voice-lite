export const nameKey=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function validateRoles(roles){
 const names=new Set();
 for(const r of roles){
  if(!nameKey(r.name))throw Error('角色名不能为空');
  for(const n of [r.name,...(r.aliases||[])]){
   const k=nameKey(n);
   if(names.has(k))throw Error('角色名或别名重复：'+n);
   names.add(k);
  }
 }
}
