import {readConnection} from './garminConnection';

/** Fetch a single Garmin activity's RPE. Never expose the Garmin API secret in the client. */
export async function fetchGarminRpe(id:string):Promise<number|null>{
 if(!/^[1-9]\d{0,24}$/.test(id))throw Error('Ogiltigt Garmin-ID.');
 const connection=readConnection();
 if(!connection)throw Error('Koppla Garmin under Idag för att hämta RPE.');
 let response:Response;
 try{
  response=await fetch(connection.url+'/rpe/activity?activityId='+encodeURIComponent(id),{
   method:'GET',headers:{Authorization:'Bearer '+connection.code},
   cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000),
  });
 }catch{throw Error('Kunde inte nå Garmin. Kontrollera anslutningen och försök igen.');}
 if(response.status===401)throw Error('Anslutningskoden behöver kontrolleras under Garmin-inställningar.');
 if(response.status===429)throw Error('Garmin ber oss vänta. Försök igen senare.');
 if(!response.ok)throw Error('Kunde inte hämta RPE från Garmin just nu.');
 let data:{perceivedExertion?:unknown};
 try{data=await response.json()}catch{throw Error('Garmin skickade ett ogiltigt RPE-svar.')}
 const value=data.perceivedExertion;
 if(value===null)return null;
 if(typeof value==='number'&&Number.isFinite(value)&&value>=1&&value<=10)return value;
 throw Error('Garmin skickade ett ogiltigt RPE-svar.');
}
