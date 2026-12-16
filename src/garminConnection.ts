const storageKey='vinterpuls-garmin-connection';
export function readConnection():{url:string;code:string}|null{
 try{
  const c=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(typeof c?.url!=='string'||typeof c?.code!=='string'||c.code.length<16)return null;
  const u=new URL(c.url);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
  return {url:u.origin,code:c.code};
 }catch{return null}
}
