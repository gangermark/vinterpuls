/** Garmin stores subjective workout RPE as 10–100; expose the human 1–10 scale. */
export function parseGarminRpe(detail){
 const raw=detail?.summaryDTO?.directWorkoutRpe??detail?.directWorkoutRpe;
 if(typeof raw!=='number'||!Number.isFinite(raw)||raw<10||raw>100)return null;
 return Number((raw/10).toFixed(1));
}
/** Query only previously stored Garmin IDs; RPE is an optional additional field. */
export async function collectRpe(db,getDetails,{fromDate,untilDate,limit=4,recheckHours=24,now=new Date()}){
 if(!db||typeof getDetails!=='function')throw Error('missing_database');
 const count=Math.max(1,Math.min(10,Math.floor(Number(limit)||4)));
 const checkedBefore=new Date(now.getTime()-recheckHours*3600000).toISOString();
 const rows=await db.prepare(`SELECT garmin_id FROM activities
  WHERE activity_date>=? AND activity_date<=?
  AND (rpe_checked_at IS NULL OR rpe_checked_at<?)
  ORDER BY (rpe_checked_at IS NULL) DESC, activity_date DESC, garmin_id DESC LIMIT ?`)
  .bind(fromDate,untilDate,checkedBefore,count).all();
 const output={checked:0,found:0,missing:0,failed:0};
 for(const row of rows.results??[]){
  const id=String(row.garmin_id);
  if(!/^[1-9]\\d{0,24}$/.test(id)){output.failed++;continue}
  try{
   const detail=await getDetails(id);
   const rpe=parseGarminRpe(detail);
   // Never erase a previous value when Garmin's detail response omits it.
   await db.prepare('UPDATE activities SET rpe=COALESCE(?,rpe),rpe_checked_at=? WHERE garmin_id=?')
    .bind(rpe,now.toISOString(),id).run();
   output.checked++;
   if(rpe===null)output.missing++;else output.found++;
  }catch(error){
   if(error?.message==='garmin_rate')throw error;
   output.failed++;
  }
 }
 return output;
}
