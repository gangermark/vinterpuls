/**
 * Restricted Passanalys 1.1 FIT capability probe, not a production FIT decoder.
 * Validates a bounded Garmin ZIP, decodes one FIT file in memory and reports
 * ONLY aggregate message/metric coverage. No coordinates, raw data, names,
 * timestamps, activity IDs, tokens or FIT bytes are returned or persisted.
 *
 * Not suitable yet for calculating actual work intervals, HR drift or pace.
 */
const MAX_ZIP=8*1024*1024;
const MAX_FIT=16*1024*1024;
const maxEntries=16;
const dataField=0x40;
const compressedTime=0x80;
const hasDeveloperFields=0x20;
const number=v=>Number.isSafeInteger(v)&&v>=0;
function invalid(reason){throw new Error('fit_probe_'+reason)}
const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
function checked(bytes,offset,length){if(!number(offset)||!number(length)||offset+length>bytes.length)invalid('bounds')}
function u16(d,offset){return d.getUint16(offset,true)}
function u32(d,offset){return d.getUint32(offset,true)}

export async function extractFitFromZip(buffer){
 const zip=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
 if(zip.length<22||zip.length>MAX_ZIP)invalid('zip_size');
 const dv=view(zip);
 let eocd=-1;
 for(let p=zip.length-22;p>=Math.max(0,zip.length-65557);p--){
  if(u32(dv,p)===0x06054b50){eocd=p;break}
 }
 if(eocd<0)invalid('zip_directory');
 checked(zip,eocd,22);
 const commentLen=u16(dv,eocd+20);
 if(eocd+22+commentLen!==zip.length)invalid('zip_comment');
 if(u16(dv,eocd+4)!==0||u16(dv,eocd+6)!==0)invalid('zip_multidisk');
 const entries=u16(dv,eocd+10);
 if(entries<1||entries>maxEntries||u16(dv,eocd+8)!==entries)invalid('zip_entries');
 const centralStart=u32(dv,eocd+16);
 const centralSize=u32(dv,eocd+12);
 if(centralStart+centralSize>eocd)invalid('zip_central');
 let position=centralStart;
 let selected=null;
 const decoder=new TextDecoder('utf-8',{fatal:true});
 for(let i=0;i<entries;i++){
  checked(zip,position,46);
  if(u32(dv,position)!==0x02014b50)invalid('zip_central_signature');
  const flags=u16(dv,position+8);
  const method=u16(dv,position+10);
  const packed=u32(dv,position+20);
  const unpacked=u32(dv,position+24);
  const nameLength=u16(dv,position+28),extraLength=u16(dv,position+30),commentLength=u16(dv,position+32);
  const diskStart=u16(dv,position+34);
  const localStart=u32(dv,position+42);
  checked(zip,position+46,nameLength+extraLength+commentLength);
  const name=decoder.decode(zip.subarray(position+46,position+46+nameLength));
  position+=46+nameLength+extraLength+commentLength;
  if(!name.toLowerCase().endsWith('.fit'))continue;
  if(selected||name.includes('/')||name.includes('\\')||name.includes('..')||name.length>150||diskStart!==0)invalid('zip_fit_entry');
  if(flags&1||!(method===0||method===8)||unpacked<12||unpacked>MAX_FIT||packed>MAX_ZIP)invalid('zip_method');
  selected={method,packed,unpacked,localStart,flags};
 }
 if(position!==centralStart+centralSize||!selected)invalid('zip_fit_missing');
 checked(zip,selected.localStart,30);
 if(u32(dv,selected.localStart)!==0x04034b50)invalid('zip_local_signature');
 const localFlags=u16(dv,selected.localStart+6);
 const localMethod=u16(dv,selected.localStart+8);
 if(localMethod!==selected.method||(localFlags&1)!==(selected.flags&1))invalid('zip_local_mismatch');
 const localName=u16(dv,selected.localStart+26);
 const localExtra=u16(dv,selected.localStart+28);
 const start=selected.localStart+30+localName+localExtra;
 checked(zip,start,selected.packed);
 const compressed=zip.subarray(start,start+selected.packed);
 if(selected.method===0){
  if(compressed.length!==selected.unpacked)invalid('zip_stored_size');
  return compressed;
 }
 const source=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 const reader=source.getReader();
 const chunks=[];let total=0;
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   total+=value.byteLength;
   if(total>MAX_FIT||total>selected.unpacked)invalid('zip_bomb');
   chunks.push(value);
  }
 }finally{reader.releaseLock()}
 if(total!==selected.unpacked)invalid('zip_unpacked_size');
 const fit=new Uint8Array(total);let at=0;
 for(const chunk of chunks){fit.set(chunk,at);at+=chunk.byteLength}
 return fit;
}

/** FIT protocol scan: definition-aware message counts and field coverage ONLY. */
// Garmin FIT Profile: lap.wkt_step_index links to workout_step.message_index.
const lapRoles=new Map([[1,'rest'],[2,'warmup'],[3,'cooldown'],[4,'rest'],[5,'work']]);
const stepIndex=value=>value!==null&&(value&0x7000)===0?value&0x0fff:null;

export function summarizeFitMessages(buffer){
 const fit=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
 if(fit.length<14||fit.length>MAX_FIT)invalid('fit_size');
 const dv=view(fit),headerSize=fit[0];
 if(headerSize<12||headerSize>32)invalid('fit_header');
 checked(fit,0,headerSize+2);
 if(fit[8]!==46||fit[9]!==70||fit[10]!==73||fit[11]!==84)invalid('fit_magic');
 const bodySize=u32(dv,4);
 const end=headerSize+bodySize;
 if(end+2>fit.length||bodySize>MAX_FIT)invalid('fit_body_size');
 const definitions=Array(16).fill(null);
 const workoutSteps=new Map(), lapSteps=[];
 const output={
  format:'FIT',laps:0,records:0,workoutSteps:0,sessions:0,
  lapsWithStepIndex:0,lapsWithHeartRate:0,lapsWithSpeed:0,lapsWithPower:0,
  lapsWithPaceFromDistanceAndTime:0,
  lapRoles:{work:0,rest:0,warmup:0,cooldown:0,unknown:0},
  recordChannels:{heartRate:0,speed:0,cadence:0,power:0,distance:0},
  hasDetailedRecords:false,hasWorkoutLinkedLaps:false
 };
 let pos=headerSize,iteration=0;
 while(pos<end){
  if(++iteration>1000000)invalid('fit_count');
  const header=fit[pos++];
  let slot;
  if(header&compressedTime){
   slot=(header>>5)&3;
  }else{
   slot=header&15;
   if(header&dataField){
    checked(fit,pos,5);
    const architecture=fit[pos+1];
    if(architecture!==0&&architecture!==1)invalid('fit_arch');
    const bigEndian=architecture===1;
    const message=dv.getUint16(pos+2,!bigEndian);
    const numberOfFields=fit[pos+4];pos+=5;
    checked(fit,pos,numberOfFields*3);
    const fields=[];let size=0;
    for(let i=0;i<numberOfFields;i++){
     const fieldNumber=fit[pos],fieldSize=fit[pos+1];
     fields.push({number:fieldNumber,size:fieldSize,offset:size,type:fit[pos+2]});
     size+=fieldSize;pos+=3;
    }
    if(header&hasDeveloperFields){
     checked(fit,pos,1);
     const count=fit[pos++];
     checked(fit,pos,count*3);
     for(let i=0;i<count;i++){size+=fit[pos+1];pos+=3}
    }
    if(size>65536)invalid('fit_definition');
    definitions[slot]={message,size,fields,bigEndian};
    continue;
   }
  }
  const def=definitions[slot];
  if(!def)invalid('fit_undefined_message');
  // The compressed header replaces the first timestamp field in the payload.
  const compressed=Boolean(header&compressedTime);
  const timestamp=def.fields[0];
  if(compressed&&(timestamp?.number!==253||timestamp.size!==4||timestamp.type!==134))
   invalid('fit_compressed_timestamp');
  const omitted=compressed?4:0;
  const payloadSize=def.size-omitted;
  checked(fit,pos,payloadSize);
  if(pos+payloadSize>end)invalid('fit_record_truncated');
  const fieldPresent=n=>{
   const field=def.fields.find(f=>f.number===n);
   if(!field||field.size===0||field.offset<omitted)return false;
   const offset=pos+field.offset-omitted;
   const data=fit.subarray(offset,offset+field.size);
   // All-0xff is the most common invalid sentinel; this is only an
   // availability check, NOT a calibrated FIT value decoder.
   return data.some(v=>v!==0xff);
  };
  const unsigned=(number,type,size)=>{
   const field=def.fields.find(f=>f.number===number);
   if(field?.type!==type||field.size!==size||field.offset<omitted)return null;
   const offset=pos+field.offset-omitted;
   const raw=size===4?dv.getUint32(offset,!def.bigEndian)
    :size===2?dv.getUint16(offset,!def.bigEndian):fit[offset];
   return raw===2**(size*8)-1?null:raw;
  };
  if(def.message===19){
   output.laps++;
   const index=stepIndex(unsigned(71,132,2));
   if(index!==null)output.lapsWithStepIndex++;
   const intensity=unsigned(23,0,1);
   lapSteps.push({index,intensity});
   if(unsigned(19,132,2)!==null)output.lapsWithPower++;
   if(unsigned(15,2,1)>0)output.lapsWithHeartRate++;
   if(unsigned(110,134,4)>0||unsigned(13,132,2)>0)output.lapsWithSpeed++;
   if(unsigned(8,134,4)>0&&unsigned(9,134,4)>0)output.lapsWithPaceFromDistanceAndTime++;
  }else if(def.message===20){
   output.records++;
   if(fieldPresent(3))output.recordChannels.heartRate++;
   if(fieldPresent(6)||fieldPresent(73))output.recordChannels.speed++;
   if(fieldPresent(4))output.recordChannels.cadence++;
   if(fieldPresent(7))output.recordChannels.power++;
   if(fieldPresent(5))output.recordChannels.distance++;
  }else if(def.message===27){
   output.workoutSteps++;
   const index=stepIndex(unsigned(254,132,2));
   const duration=unsigned(1,0,1);
   const role=lapRoles.get(unsigned(7,0,1));
   // Repetition steps are workout controls, not measured work or recovery.
   const usable=duration!==null&&(duration<=5||(duration>=14&&duration<=16)||(duration>=19&&duration<=26)||duration===29||duration===31);
   if(index!==null)workoutSteps.set(index,workoutSteps.has(index)?null:usable?role??null:null);
  }
  else if(def.message===18)output.sessions++;
  pos+=payloadSize;
 }
 output.hasDetailedRecords=output.records>0;
 for(const {index,intensity} of lapSteps){
  const step=workoutSteps.get(index);
  const measured=lapRoles.get(intensity);
  const agrees=intensity===null||intensity===0||measured===step;
  output.lapRoles[step&&agrees?step:'unknown']++;
 }
 output.hasWorkoutLinkedLaps=lapSteps.some(({index})=>workoutSteps.has(index)&&workoutSteps.get(index)!==null);
 return output;
}
export async function summarizeGarminFitDownload(data){
 const fit=await extractFitFromZip(data);
 return summarizeFitMessages(fit);
}
