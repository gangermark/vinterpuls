export type TrainingSegment={kind:string;label:string;distanceKm?:number;durationMinutes?:number;pace?:string;rpe?:string;recovery?:string};
export function SegmentDetails({segments,instructions}:{segments:TrainingSegment[];instructions:string}){
 return <section className="segment-details" aria-label="Passupplägg">
  <p className="muted">{instructions}</p>
  <div className="segment-list">{segments.map((s,i)=><div className="segment-item" key={i}>
    <strong>{s.label}</strong>
    <div><span>{s.distanceKm!==undefined?`${s.distanceKm.toLocaleString('sv-SE')} km`:s.durationMinutes!==undefined?`${Number(s.durationMinutes.toFixed(1)).toLocaleString('sv-SE')} min`:''}</span>
    {s.pace&&<span>{s.pace}</span>}
    {s.rpe&&<span>RPE {s.rpe}</span>}</div>
    {s.recovery&&<small>{s.recovery}</small>}
  </div>)}</div>
 </section>;
}
