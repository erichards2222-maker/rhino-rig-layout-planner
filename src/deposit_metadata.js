'use strict';
// Exact SMART Field Command Picker v0.3.2 labels/codes. Credit: Pseudo6626 /
// pseudonymous_cypher, https://www.pseudo-sci.com/smart. No command submission.
const Deposit = (() => {
 const commodities = [['Alexandrite','ALX'],['Bastnäsite','BAS'],['Bauxite','BAU'],['Benitoite','BEN'],['Bertrandite','BER'],['Bromellite','BRO'],['Cobalt','COB'],['Coltan','COL'],['Copper','COP'],['Cryolite','CRY'],['Deuterium','DEU'],['Diamond','DIA'],['Gallite','GAL'],['Gold','GLD'],['Goslarite','GOS'],['Grandidierite','GRD'],['Haematite','HAE'],['Helium','HEL'],['Helium-3','HE3'],['Hydrogen Peroxide','HPE'],['Indite','IND'],['Iridium','IRI'],['Jadeite','JAD'],['Lepidolite','LEP'],['Liquid Oxygen','LOX'],['Lithium','LIT'],['Lithium Hydroxide','LHY'],['Low Temperature Diamonds','LTD'],['Magnesite','MAG'],['Methane Clathrate','MCL'],['Methanol Monohydrate Crystals','MMC'],['Moissanite','MOI'],['Monazite','MON'],['Musgravite','MUS'],['Olivine','OLI'],['Osmium','OSM'],['Painite','PAI'],['Palladium','PAL'],['Periclase Dunite','PDU'],['Platinum','PLA'],['Praseodymium','PRA'],['Pyrophyllite','PYR'],['Quartz Pyroxenite','QPX'],['Rhodplumsite','RHO'],['Ruby','RUB'],['Rutile','RUT'],['Samarium','SAM'],['Sapphire','SAP'],['Serendibite','SER'],['Silver','SIL'],['Taaffeite','TAA'],['Tantalum','TAN'],['Thorium','THR'],['Thortveitite','THO'],['Titanium','TIT'],['Tritium','TRI'],['Uraninite','URA'],['Uranium','URN'],['Void Opals','VOP'],['Water','WAT']];
 const clone=o=>JSON.parse(JSON.stringify(o));
 const text=(v,max=300)=>{if(v===null)return null;if(typeof v!=='string'||v.length>max||/[\u0000-\u001f]/.test(v))throw Error('Invalid deposit text.');return v.trim()||null;};
 const uuid=()=> 'image-'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 function empty(id=uuid()) {return {id,pml:null,pmlProvenance:null,pmlCapturePending:false,commodity:null,amount:null,density:null,journalMatch:{status:'No journal match',reason:'No capture event associated',event:null,candidates:[]},journalReview:null,imageSource:{fileName:null,filesystemTimeNs:null,timeRole:'Source file modified time; not capture time'},overrides:{}};}
 function validate(record){
  if(!record||typeof record!=='object'||typeof record.id!=='string'||!/^image-[A-Za-z0-9-]{4,100}$/.test(record.id))throw Error('Invalid image record identity.');
  const r=clone(record);if(typeof r.pmlCapturePending!=='boolean')throw Error('Invalid PML capture state.');text(r.pml,80);if(![null,'user-entered'].includes(r.pmlProvenance)||r.pml!==null&&r.pmlProvenance!=='user-entered')throw Error('Invalid PML provenance.');
  if(r.commodity!==null&&!commodities.some(([name,code])=>r.commodity?.name===name&&r.commodity?.code===code))throw Error('Unknown SMART commodity.');
  for(const key of ['amount','density'])if(![null,'Low','Medium','High'].includes(r[key]))throw Error('Invalid observed '+key+'.');
  const j=r.journalMatch;if(!j||!['Matched','Needs review','No journal match'].includes(j.status)||typeof j.reason!=='string'||j.reason.length>2000||JSON.stringify(j).length>32000)throw Error('Invalid journal association.');
  if(r.journalReview!==null&&(!r.journalReview||typeof r.journalReview!=='object'||JSON.stringify(r.journalReview).length>32000||typeof r.journalReview.reason!=='string'))throw Error('Invalid journal review record.');
  if(j.event!==null){if(!j.event||typeof j.event!=='object')throw Error('Invalid capture event.');for(const key of ['system','body','captureTime'])if(j.event[key]!==undefined)text(j.event[key]);for(const key of ['latitude','longitude'])for(const field of [key,key+'Text']){const value=j.event[field];if(value!==undefined&&value!==null&&((typeof value!=='string'&&typeof value!=='number')||!Number.isFinite(Number(value))||Math.abs(Number(value))>(key==='latitude'?90:180)))throw Error('Invalid journal coordinate.');}}
  if(!r.imageSource||typeof r.imageSource!=='object')throw Error('Missing image source record.');text(r.imageSource.fileName,1024);if(r.imageSource.filesystemTimeNs!==null&&!/^\d{1,24}$/.test(r.imageSource.filesystemTimeNs))throw Error('Invalid filesystem timestamp.');
  if(!r.overrides||typeof r.overrides!=='object'||Array.isArray(r.overrides))throw Error('Invalid capture corrections.');
  for(const [key,value] of Object.entries(r.overrides)) {if(!['system','body','latitude','longitude','captureTime'].includes(key))throw Error('Unknown capture correction.');text(value);if(value!==null&&['latitude','longitude'].includes(key)&&(!Number.isFinite(Number(value))||Math.abs(Number(value))>(key==='latitude'?90:180)))throw Error('Invalid capture coordinate.');if(key==='captureTime'&&value!==null&&(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value))))throw Error('Capture time requires an ISO timestamp with timezone.');}
  return r;
 }
 function fromCapture(meta,pml){const r=empty();r.imageSource.fileName=meta.source_file_name||null;r.imageSource.filesystemTimeNs=meta.filesystemTimeNs||null;r.pmlCapturePending=!!meta.captureQueueId;if(meta.newCapture){r.pml=text(meta.pmlSnapshot?meta.pmlSnapshot.value:pml,80);r.pmlProvenance=r.pml===null?null:'user-entered';}if(meta.journalMatch)r.journalMatch=clone(meta.journalMatch);return validate(r);}
 function values(r){
  const event=r.journalMatch.status==='Matched'?r.journalMatch.event:null, v={};
  for(const key of ['system','body','latitude','longitude','captureTime'])v[key]=Object.hasOwn(r.overrides,key)?r.overrides[key]:event?.[key+'Text']??event?.[key]??null;
  return {...v,pml:r.pml,commodity:r.commodity?.name??null,commodityCode:r.commodity?.code??null,amount:r.amount,density:r.density};
 }
 function structured(r){const v=values(r),missingReasons={};for(const [key,value] of Object.entries(v))if(value===null)missingReasons[key]=['system','body','latitude','longitude','captureTime'].includes(key)?'Capture value unavailable or explicitly cleared':'Not recorded';return {...v,recordId:r.id,imageSource:clone(r.imageSource),missingReasons,provenance:{pml:r.pmlProvenance,journalMatch:clone(r.journalMatch),journalReview:clone(r.journalReview),manualOverrides:clone(r.overrides),coordinateRole:'Capture position; not deposit center, PML center or rig coordinates'}};}
 function visible(value,location=false){return value===null||value===undefined||value===''?(location?'Unavailable':'Not recorded'):String(value);}
 function lines(r){const v=values(r);return [
  'System: '+visible(v.system,true)+' — Body: '+visible(v.body,true),
  'PML: '+visible(v.pml)+' — Commodity: '+visible(v.commodity),
  'Capture latitude: '+visible(v.latitude,true)+' — Longitude: '+visible(v.longitude,true),
  'Amount: '+visible(v.amount)+' — Density: '+visible(v.density),
  'Capture time: '+visible(v.captureTime,true)+(v.captureTime?' (timezone in ISO timestamp)':''),
  'Capture position: '+r.journalMatch.status+(r.journalReview?' · saved association retained; current source needs review':'')+(Object.keys(r.overrides).length?' · manually corrected':'')
 ];}
 return {commodities,empty,validate,fromCapture,values,structured,visible,lines,clone,text};
})();

const Metadata = (() => {
 let record=Deposit.empty(),currentPml=null,defaultTouched=false,previous=null,bodyContext=null;
 let onChange=()=>{},onDefault=()=>{};
 try{currentPml=Deposit.text(JSON.parse(localStorage.getItem('rig-current-pml-v1')||'null'),80);}catch{}
 function snapshot(){return Deposit.clone(record);}
 function apply(value){const next=Deposit.validate(value);if(next.id!==record.id&&(record.commodity||record.amount||record.density))previous={commodity:record.commodity,amount:record.amount,density:record.density};record=next;render();}
 function setDefault(value,fromCompanion=false){if(fromCompanion&&defaultTouched)return;currentPml=Deposit.text(value,80);if(!fromCompanion)defaultTouched=true;try{localStorage.setItem('rig-current-pml-v1',JSON.stringify(currentPml));}catch{}$('currentPml').value=currentPml||'';if(!fromCompanion)onDefault(currentPml);render();}
 function noteBody(body){if(body&&bodyContext&&body!==bodyContext&&currentPml)$('pmlContextWarning').textContent='Body changed. Check Current PML before the next capture; it is still '+currentPml+'.';if(body)bodyContext=body;}
 function accept(meta){if(record.commodity||record.amount||record.density)previous={commodity:record.commodity,amount:record.amount,density:record.density};record=Deposit.fromCapture(meta,currentPml);noteBody(Deposit.values(record).body);render();}
 function journal(match,pmlSnapshot=null,newCapture=false){
  if(!match)return;const before=JSON.stringify(record),saved=record.journalMatch;
  if(saved.status==='Matched'&&(match.status!=='Matched'||match.event?.id!==saved.event?.id)){
   record.journalReview=Deposit.clone(match);record.journalReview.reason='Saved capture retained. '+(match.status==='Matched'?'A different event was proposed; review the association.':match.reason);
  }else{
   record.journalMatch=Deposit.clone(match);record.journalReview=null;
   if(newCapture&&match.status==='Matched'&&pmlSnapshot?.value!==null&&pmlSnapshot?.value!==undefined&&record.pmlProvenance===null&&record.pmlCapturePending){record.pml=Deposit.text(pmlSnapshot.value,80);record.pmlProvenance='user-entered';record.pmlCapturePending=false;}
  }
  noteBody(Deposit.values(record).body);if(before!==JSON.stringify(record)){render();onChange();}
 }
 function render(){
  const v=Deposit.values(record);$('currentPml').value=currentPml||'';$('savedPml').value=record.pml||'';
  $('captureContext').textContent='System: '+Deposit.visible(v.system,true)+' · Body: '+Deposit.visible(v.body,true);
  $('journalStatus').textContent=(record.journalReview?'Needs review — '+record.journalReview.reason:record.journalMatch.status+' — '+record.journalMatch.reason)+(Object.keys(record.overrides).length?' · Manual corrections retained':'');
  for(const key of ['system','body','latitude','longitude','captureTime'])$('capture-'+key).value=v[key]??'';
  $('commoditySelection').textContent=record.commodity?record.commodity.name+' ('+record.commodity.code+')':'Commodity: Not recorded';
  $('commodity').value=record.commodity?.code||'';
  for(const key of ['amount','density'])for(const value of ['None','Low','Medium','High']){const button=$(key+value),selected=(record[key]||'None')===value;button.setAttribute?.('aria-pressed',String(selected));button.className=selected?'selected':'secondary';}
  const missing=['system','body','pml','latitude','longitude','commodity','amount','density'].filter(k=>v[k]===null);$('missingMetadata').textContent=missing.length?'Missing: '+missing.join(', ')+'. You can save an explicitly incomplete record.':'All required deposit fields recorded.';
  $('metadataPreview').replaceChildren();for(const line of Deposit.lines(record)){const p=document.createElement('p');p.textContent=line;$('metadataPreview').appendChild(p);}
 }
 function choices(filter=''){const select=$('commodity');select.replaceChildren();for(const [name,code] of [['Not recorded',''],...Deposit.commodities.filter(([name,code])=>(name+' '+code).toLowerCase().includes(filter.toLowerCase()))]){const option=document.createElement('option');option.value=code;option.textContent=name;select.appendChild(option);}select.value=record.commodity?.code||'';}
 function changed(){render();onChange();}
 $('currentPml').addEventListener('input',()=>{try{setDefault($('currentPml').value);$('pmlContextWarning').textContent='';}catch(e){status(e.message,'warn');}});
 $('savedPml').addEventListener('input',()=>{record.pml=Deposit.text($('savedPml').value,80);record.pmlProvenance='user-entered';record.pmlCapturePending=false;changed();});
 $('commoditySearch').addEventListener('input',()=>choices($('commoditySearch').value));
 $('commodity').addEventListener('change',()=>{const pair=Deposit.commodities.find(([,code])=>code===$('commodity').value);record.commodity=pair?{name:pair[0],code:pair[1]}:null;changed();});
 for(const key of ['amount','density'])for(const value of ['None','Low','Medium','High'])$(key+value).addEventListener('click',()=>{record[key]=value==='None'?null:value;changed();});
 $('reuseSelections').addEventListener('click',()=>{if(previous){Object.assign(record,Deposit.clone(previous));changed();}else status('No previous recorded selections to reuse.');});
 $('applyCaptureCorrection').addEventListener('click',()=>{try{const candidate=snapshot(),v=Deposit.values(record);for(const key of ['system','body','latitude','longitude','captureTime']){const value=Deposit.text($('capture-'+key).value);if(String(v[key]??'')!==String(value??''))candidate.overrides[key]=value;}apply(candidate);onChange();}catch(e){status(e.message,'warn');}});
 $('restoreJournalValues').addEventListener('click',()=>{record.overrides={};changed();});
 choices();render();
 return {snapshot,apply,accept,journal,setDefault,noteBody,render,get currentPml(){return currentPml;},bind(change,saveDefault){onChange=change;onDefault=saveDefault;}};
})();
