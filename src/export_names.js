// Names are reserved synchronously from the same captured record as the output.
// The small ledger contains identifiers/revision counters, never deposit metadata.
const ExportNames = (() => {
 const BUDGET=200,KEY='rhino-export-names-v1';
 const TYPES={annotated:'png',candidates:'csv',layout:'json',project:'json',print:'pdf'};
 function hash(value){let a=2166136261,b=2246822519;for(const c of String(value)){const n=c.codePointAt(0);a=Math.imul(a^n,16777619);b=Math.imul(b^n,3266489917);}return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');}
 function sanitize(value,fallback){let s=String(value??'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/g,'_').replace(/\s+/gu,'_').replace(/_+/g,'_').replace(/^[ .]+|[ .]+$/g,'');if(!s||/^[._]+$/.test(s))s=fallback;if(/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))s='_'+s;return s;}
 function shorten(s,n){if(s.length<=n)return s;let prefix=s.slice(0,Math.max(1,n-9));if(/[\uD800-\uDBFF]$/.test(prefix))prefix=prefix.slice(0,-1);return prefix+'~'+hash(s).slice(0,8);}
 function coordinates(m){
  const valid=(v,max)=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=max;
  if(!valid(m.latitude,90)||!valid(m.longitude,180))return 'Position-Unavailable';
  // Round decimal text itself, including ties, instead of its binary float approximation.
  function part(v,pos,neg){const raw=String(v).trim(),match=/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(raw);if(!match)return (Number(v)<0?neg:pos)+Math.abs(Number(v)).toFixed(4);const direction=match[1]==='-'?neg:pos,digits=(match[2]||'')+(match[3]||'');if(!/[1-9]/.test(digits))return direction+'0.0000';const point=(match[2]||'').length+Number(match[4]||0),cut=point+4;let units=cut<=0?'0':digits.slice(0,cut).padEnd(cut,'0');let rounded=BigInt(units||'0');if(cut>=0&&Number(digits[cut]||0)>=5)rounded++;const result=rounded.toString().padStart(5,'0');return direction+result.slice(0,-4)+'.'+result.slice(-4);}
  return part(m.latitude,'N','S')+'_'+part(m.longitude,'E','W');
 }
 function count(snapshot){const s=snapshot.result?.[snapshot.scenario];return snapshot.calculationState==='calculated'&&s&&Array.isArray(s.points)?s.points.length:null;}
 function nonce(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return BigInt('0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')).toString(36).padStart(25,'0');}
 function create(options={}){
  let storage=options.storage;if(storage===undefined)try{storage=localStorage;}catch{storage=null;}
  const digest=options.hash||hash,token=options.randomToken||nonce,ledger=new Map(),groups=new Map(),owners=new Map();
  try{const saved=JSON.parse(storage?.getItem(KEY)||'[]');if(Array.isArray(saved))for(const item of saved.slice(-512))if(item&&typeof item.id==='string'&&/^[a-z0-9-]{8,40}$/.test(item.shortId)&&Number.isSafeInteger(item.revision)&&item.revision>=0&&!owners.has(item.shortId)){ledger.set(item.id,item);owners.set(item.shortId,item.id);}}catch{}
  function entry(id){if(ledger.has(id))return ledger.get(id);const base=digest(id).slice(0,12);let shortId=base,i=0;while(owners.has(shortId)&&owners.get(shortId)!==id)shortId=base+'-'+(++i).toString(36);const value={id,shortId,revision:0};ledger.set(id,value);owners.set(shortId,id);return value;}
  function reserve(snapshot,type){
   if(!TYPES[type])throw Error('Unsupported export type.');
   const id=snapshot?.record?.id;if(!id)throw Error('This image has no record identifier.');
   const item=entry(id),signature=JSON.stringify([snapshot.image,snapshot.record,snapshot.rig,snapshot.notes,snapshot.detection,snapshot.scenario,snapshot.result]);
   let group=groups.get(id);
   if(!group||group.signature!==signature||group.types.has(type)){item.revision++;group={signature,types:new Set(),revision:'r'+String(item.revision).padStart(2,'0')+'-'+token()};groups.set(id,group);}
   group.types.add(type);
   try{storage?.setItem(KEY,JSON.stringify([...ledger.values()].slice(-512)));}catch{}
   const m=snapshot.metadata||{},pml=m.pml===null||m.pml===undefined||String(m.pml).trim()===''?'Unrecorded':sanitize(m.pml,'Unrecorded'),n=count(snapshot);
   const components=[sanitize(m.system,'System-Unrecorded'),sanitize(m.body,'Body-Unrecorded'),'PML-'+pml,sanitize(m.commodity,'Commodity-Unrecorded'),'PlannedRigs-'+(n===null?'NotCalculated':n),coordinates(m)];
   const original=components.slice(),suffix='__'+item.shortId+'_'+group.revision,extension='_'+type+'.'+TYPES[type];
   // Reserve space for the longest output type so related formats share a stem.
   const tailBudget=suffix.length+'_candidates.csv'.length;
   const missing=['System-Unrecorded','Body-Unrecorded','PML-Unrecorded','Commodity-Unrecorded'];
   while(components.join('__').length+tailBudget>BUDGET){const eligible=[0,1,2,3].filter(i=>original[i]!==missing[i]&&components[i].length>(i===2?13:12));if(!eligible.length)throw Error('Export name exceeds the supported length.');const i=eligible.reduce((a,b)=>components[a].length>=components[b].length?a:b);components[i]=shorten(original[i],components[i].length-1);}
   const stem=components.join('__')+suffix;
   return Object.freeze({filename:stem+extension,stem,revision:group.revision,shortImageId:item.shortId,plannedRigCount:n});
  }
  return {reserve};
 }
 return {...create(),create,sanitize,coordinates,count,budget:BUDGET};
})();
