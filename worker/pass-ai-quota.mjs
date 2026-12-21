const MAX_ATTEMPTS=5;
const WINDOW_NAME='pass-analysis-total';

// One Durable Object per namespace. The transaction commits the reservation
// before the Worker contacts the provider. There is deliberately no refund.
export class PassAiQuota {
 constructor(state){this.storage=state.storage;}

 async fetch(request){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/reserve')
   return new Response(null,{status:404});
  const reserved=await this.storage.transaction(async tx=>{
   const used=(await tx.get('used'))??0;
   if(!Number.isSafeInteger(used)||used<0)throw Error('pass_ai_quota_invalid');
   if(used>=MAX_ATTEMPTS)return false;
   await tx.put('used',used+1);
   return true;
  });
  return new Response(null,{status:reserved?204:429});
 }
}

export async function reservePassAiAttempt(namespace){
 const quota=namespace.get(namespace.idFromName(WINDOW_NAME));
 const response=await quota.fetch('https://quota.internal/reserve',{method:'POST'});
 if(response.status===204)return true;
 if(response.status===429)return false;
 throw Error('pass_ai_quota_unavailable');
}
