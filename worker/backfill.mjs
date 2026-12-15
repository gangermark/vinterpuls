const DAY=86400000;
const iso=date=>new Date(date).toISOString().slice(0,10);
export function splitDateRange(start,end,days=28){
 const from=Date.parse(start+'T12:00:00Z'),to=Date.parse(end+'T12:00:00Z');
 if(!Number.isFinite(from)||!Number.isFinite(to)||from>to||iso(from)!==start||iso(to)!==end)throw Error('Ogiltigt datumintervall');
 const spans=[];
 for(let cursor=from;cursor<=to;cursor+=(days+1)*DAY){
  spans.push({startDate:iso(cursor),endDate:iso(Math.min(to,cursor+days*DAY))});
 }
 return spans;
}
export async function backfill({from,to,url,token,upstream=fetch,onResult=()=>{},delay=()=>Promise.resolve()}){
 if(typeof token!=='string'||token.length<16)throw Error('Anslutningskod saknas');
 const endpoint=new URL(url);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname!=='/')throw Error('Ange Workers HTTPS-origin');
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
 if(to>today)throw Error('Slutdatum ligger i framtiden');
 let total=0,newCount=0;
 for(const range of splitDateRange(from,to)){
  const requestUrl=new URL(endpoint.origin+'/sync');
  requestUrl.searchParams.set('startDate',range.startDate);
  requestUrl.searchParams.set('endDate',range.endDate);
  const response=await upstream(requestUrl.toString(),{method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('Import avbruten vid '+range.startDate+' (HTTP '+response.status+'). Försök igen senare, redan sparade pass finns kvar.');
  const result=await response.json();
  if(result.truncated)throw Error('Garmin returnerade för många aktiviteter. Gör om intervallet i kortare delar.');
  total+=result.processed??0;newCount+=result.newCount??0;
  onResult({...range,...result});
  await delay(1200);
 }
 return {processed:total,newCount};
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const [from,to]=process.argv.slice(2);
 const url=process.env.VINTERPULS_WORKER_URL;
 const token=process.env.VINTERPULS_ACCESS_TOKEN;
 if(!from||!to||!url||!token){console.error('Använd: VINTERPULS_WORKER_URL=... VINTERPULS_ACCESS_TOKEN=... node worker/backfill.mjs ÅÅÅÅ-MM-DD ÅÅÅÅ-MM-DD');process.exit(1)}
 backfill({from,to,url,token,delay:ms=>new Promise(r=>setTimeout(r,ms)),onResult:r=>console.log(r.startDate+' → '+r.endDate+': '+r.processed+' aktiviteter, '+r.newCount+' nya')}).then(r=>console.log('Klart:',r)).catch(e=>{console.error(e.message);process.exit(1)});
}
