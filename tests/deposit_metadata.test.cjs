'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clone,image,meta,prepare,discard,wait}=require('./rig_harness.cjs');
// These metadata/export checks explicitly dismiss the fresh detection preview.
async function openMetadataImage(api,...args){const accepted=await api.App.acceptImage(...args);if(accepted&&api.Detection.hasDraft())api.Detection.cancel();return accepted;}
const match=(body='Synthetic Body A')=>({status:'Matched',reason:'Synthetic exact event',method:'synthetic',event:{id:'synthetic-event',system:'Synthetic System',body,captureTime:'2026-01-01T12:00:00Z',latitude:12.12345678901234,latitudeText:'12.123456789012340',longitude:-45.12345678901234,longitudeText:'-45.123456789012340',source:{journalFile:'Journal.synthetic.log',line:2,lineSha256:'f'.repeat(64)}},candidates:[]});
test('saved capture association survives unavailable journals and conflicting proposals',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),{...meta(),journalMatch:match()});const original=clone(a.Metadata.snapshot().journalMatch);
 a.Metadata.journal({status:'No journal match',reason:'Source not available on this machine',event:null,candidates:[]});assert.deepEqual(clone(a.Metadata.snapshot().journalMatch),original);assert.equal(a.Deposit.values(a.Metadata.snapshot()).system,'Synthetic System');assert.match(a.el('journalStatus').textContent,/Needs review/);
 const other=match('Other synthetic body');other.event.id='different-event';a.Metadata.journal(other);assert.deepEqual(clone(a.Metadata.snapshot().journalMatch),original);assert.equal(a.Metadata.snapshot().journalReview.event.id,'different-event');a.Metadata.journal(match());assert.equal(a.Metadata.snapshot().journalReview,null);
});
test('filesystem timestamp remains exact and distinct from journal capture time in portable records',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),{...meta(),source_file_name:'synthetic.png',filesystemTimeNs:'1790000000123456789',journalMatch:match()});const project=JSON.parse(await a.App.projectText());assert.equal(project.record.imageSource.filesystemTimeNs,'1790000000123456789');assert.equal(project.metadata.imageSource.filesystemTimeNs,'1790000000123456789');assert.equal(project.metadata.captureTime,'2026-01-01T12:00:00Z');assert.equal(a.exportSnapshot().metadata.imageSource.fileName,'synthetic.png');
});
test('denied browser storage does not block companion recovery and unavailable recovery fails safely',async t=>{
 const original=load();t.after(()=>original.close());await openMetadataImage(original,image(),meta());const project=JSON.parse(await original.App.projectText());let unavailable=false;
 const network=async url=>{if(url.startsWith('/api/recovery?')){if(unavailable)throw Error('Synthetic unavailable recovery');return{ok:true,json:async()=>({project})};}return{ok:true,json:async()=>({folder:'synthetic',images:[],folderAvailable:true})};};
 const a=load({network,storageDenied:true});t.after(()=>a.close());const restored=await a.App.readRecovery(project.image,'a'.repeat(64));assert.equal(restored.record.id,project.record.id);unavailable=true;await assert.rejects(a.App.readRecovery(project.image,'a'.repeat(64)),/current work retained/i);assert.equal(a.App.identity,null);
});
test('delayed qualified capture uses original PML snapshot while manual clear blocks later assignment',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta(),newCapture:false},'synthetic-queue-image');a.Metadata.setDefault('7');a.Metadata.journal(match(),{value:'4'},true);assert.equal(a.Metadata.snapshot().pml,'4');assert.equal(a.Metadata.currentPml,'7');
 a.el('savedPml').value='';await a.el('savedPml').fire('input');a.Metadata.journal(match(),{value:'4'},true);assert.equal(a.Metadata.snapshot().pml,null);assert.equal(a.Metadata.snapshot().pmlProvenance,'user-entered');
});
async function replace(a,hash,extra={}) {return discard(a,openMetadataImage(a,image(),{...meta(hash),newCapture:true,...extra}));}

test('A/B receive PML4, C receives7; revisiting and correcting A leaves other images/default independent',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta('a'),newCapture:true});const idA=a.Metadata.snapshot().id;
 await replace(a,'b');assert.equal(a.Metadata.snapshot().pml,'4');a.Metadata.setDefault('7');await replace(a,'c');assert.equal(a.Metadata.snapshot().pml,'7');
 await replace(a,'a');assert.equal(a.Metadata.snapshot().id,idA);assert.equal(a.Metadata.snapshot().pml,'4');assert.equal(a.Metadata.currentPml,'7');
 a.el('savedPml').value='9';await a.el('savedPml').fire('input');await replace(a,'b');assert.equal(a.Metadata.snapshot().pml,'4');await replace(a,'c');assert.equal(a.Metadata.snapshot().pml,'7');assert.equal(a.Metadata.currentPml,'7');await replace(a,'a');assert.equal(a.Metadata.snapshot().pml,'9');
});
test('new deposits inherit only PML; previous selections require explicit reuse',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta(),newCapture:true});a.el('commodity').value='HE3';await a.el('commodity').fire('change');await a.el('amountHigh').click();await a.el('densityLow').click();
 await replace(a,'b');let r=a.Metadata.snapshot();assert.equal(r.pml,'4');assert.equal(r.commodity,null);assert.equal(r.amount,null);assert.equal(r.density,null);
 await a.el('reuseSelections').click();r=a.Metadata.snapshot();assert.equal(r.commodity.name,'Helium-3');assert.equal(r.amount,'High');assert.equal(r.density,'Low');await a.el('amountNone').click();assert.equal(a.Metadata.snapshot().amount,null);assert.equal(a.Metadata.snapshot().density,'Low');
});
test('exact SMART mapping has60 unique names/codes and preserves distinctive commodities',t=>{
 const a=load();t.after(()=>a.close());assert.equal(a.Deposit.commodities.length,60);assert.equal(new Set(a.Deposit.commodities.map(x=>x[0])).size,60);assert.equal(new Set(a.Deposit.commodities.map(x=>x[1])).size,60);
 for(const [name,code] of [['Helium','HEL'],['Helium-3','HE3'],['Diamond','DIA'],['Low Temperature Diamonds','LTD'],['Bastnäsite','BAS'],['Platinum','PLA']])assert.ok(a.Deposit.commodities.some(x=>x[0]===name&&x[1]===code));
});
test('body change flags continuing PML and delayed journal never changes image PML',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta(),newCapture:true,journalMatch:match()});a.Metadata.setDefault('7');a.Metadata.journal(match('Synthetic Body B'));assert.equal(a.Metadata.snapshot().pml,'4');assert.equal(a.Metadata.currentPml,'7');assert.match(a.el('pmlContextWarning').textContent,/Body changed/);
});
test('historical imports and explicit null snapshot never acquire current PML',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('7');await openMetadataImage(a,image(),meta());assert.equal(a.Metadata.snapshot().pml,null);await replace(a,'b',{pmlSnapshot:{value:null}});assert.equal(a.Metadata.snapshot().pml,null);
});
test('current PML and per-image recovery survive browser restart with independent metadata',async t=>{
 const storage=new Map(),a=load({storage});t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta(),newCapture:true,journalMatch:match()});a.el('analysisNotes').value='Synthetic retained note';await a.el('analysisNotes').fire('input');await a.App.recover();a.Metadata.setDefault('7');
 const b=load({storage});t.after(()=>b.close());assert.equal(b.Metadata.currentPml,'7');await openMetadataImage(b,image(),meta());assert.equal(b.Metadata.snapshot().pml,'4');assert.equal(b.el('analysisNotes').value,'Synthetic retained note');assert.equal(b.Deposit.values(b.Metadata.snapshot()).latitude,'12.123456789012340');
});
test('manual correction preserves original journal association and coordinate precision',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),{...meta(),journalMatch:match()});const original=clone(a.Metadata.snapshot().journalMatch);a.el('capture-latitude').value='0.000000000001230';await a.el('applyCaptureCorrection').click();let r=a.Metadata.snapshot();assert.deepEqual(clone(r.journalMatch),original);assert.equal(a.Deposit.values(r).latitude,'0.000000000001230');a.Metadata.journal(match('Synthetic Body B'));assert.equal(a.Deposit.values(a.Metadata.snapshot()).latitude,'0.000000000001230');await a.el('restoreJournalValues').click();assert.equal(a.Deposit.values(a.Metadata.snapshot()).latitude,'12.123456789012340');
});
test('PNG footer, CSV, layout snapshot and reopened project carry same required fields/scenario/count',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);a.Metadata.accept({newCapture:true,journalMatch:match(),pmlSnapshot:{value:'4'}});a.el('commodity').value='PLA';await a.el('commodity').fire('change');await a.el('amountHigh').click();await a.el('densityMedium').click();await a.el('toggleMargin').click();
 const snap=clone(a.exportSnapshot()),project=JSON.parse(await a.App.projectText()),csv=a.candidateCsv(),labels=a.exportCanvas().getContext().ops.filter(x=>x[0]==='fillText').map(x=>x[1]).join('\n');
 assert.deepEqual(project.record,snap.record);assert.equal(project.rig.selected,snap.scenario);assert.equal(project.calculation.conservativeCount,snap.candidateCount);
 for(const value of ['Synthetic System','Synthetic Body A','12.123456789012340','-45.123456789012340','Platinum','High','Medium','2026-01-01T12:00:00Z']){assert.ok(labels.includes(value),value);assert.ok(csv.includes(value),value);}
 const b=load();t.after(()=>b.close());await b.App.openText(JSON.stringify(project));await openMetadataImage(b,image(),meta());await wait(()=>!!b.st.result);assert.deepEqual(clone(b.Metadata.snapshot()),project.record);assert.equal(b.st.scenario,snap.scenario);assert.equal(b.st.result.safe.points.length,snap.candidateCount);
});
test('metadata-only exports retain explicit missing fields without inventing zero or Low',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),meta());const s=a.exportSnapshot();assert.equal(s.result,null);assert.equal(s.metadata.pml,null);assert.equal(s.metadata.latitude,null);assert.equal(s.metadata.amount,null);assert.equal(s.metadata.missingReasons.pml,'Not recorded');assert.match(a.candidateCsv(),/metadata-only/);assert.equal(a.candidateCsv().trim().split('\r\n').length,2);const labels=a.footerLines(s).join('\n');assert.match(labels,/Amount: Not recorded/);assert.match(labels,/latitude: Unavailable/);
});
test('long labels and unbroken tokens wrap within measured footer width and preserve photograph scale',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),meta());const r=a.Metadata.snapshot();r.overrides.system='A'.repeat(300);r.overrides.body=('Long synthetic body name ').repeat(10);a.Metadata.apply(r);const c={measureText:s=>({width:s.length*9})},lines=a.wrapFooter(c,a.footerLines(a.exportSnapshot()),200);assert.ok(lines.every(x=>x.length*9<=200));const output=a.exportCanvas();assert.ok(output.height>a.st.h+112);const draw=output.getContext().ops.find(x=>x[0]==='drawImage');assert.equal(draw.length,4);assert.equal(draw[2],0);assert.equal(draw[3],0);
});
test('v2 migration preserves geometry and fingerprint without todays PML/location',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);const p=JSON.parse(await a.App.projectText());p.version=2;delete p.record;delete p.detection;const raw=JSON.stringify(p);a.Metadata.setDefault('7');const migrated=a.Rig.parse(raw);assert.equal(migrated.version,3);assert.deepEqual(clone(migrated.rig),p.rig);assert.deepEqual(clone(migrated.image),p.image);assert.equal(migrated.record.pml,null);assert.equal(a.Deposit.values(migrated.record).system,null);assert.equal(JSON.parse(raw).version,2);
});
test('BMP and PNG use same new working transform, old BMP projects preserve pinned grid',async t=>{
 const a=load();t.after(()=>a.close());const img={naturalWidth:2560,naturalHeight:1440},base={sourceWidth:2560,sourceHeight:1440};assert.deepEqual(clone(a.App.working(img,{...base,detected_format:'bmp'})),{width:2048,height:1152});assert.deepEqual(clone(a.App.working(img,{...base,detected_format:'png'})),{width:2048,height:1152});
});

test('explicit v2 restore never receives today PML from a newly arrived copied screenshot',async t=>{
 const original=load();t.after(()=>original.close());await prepare(original);const p=JSON.parse(await original.App.projectText());p.version=2;delete p.record;delete p.detection;delete p.metadata;
 const restored=load();t.after(()=>restored.close());restored.Metadata.setDefault('7');await restored.App.openText(JSON.stringify(p));
 await openMetadataImage(restored,image(),{...meta(),newCapture:true,pmlSnapshot:{value:'7'},journalMatch:match()},'d'.repeat(64));
 assert.equal(restored.Metadata.snapshot().pml,null);assert.equal(restored.Metadata.snapshot().pmlCapturePending,false);assert.equal(restored.Metadata.currentPml,'7');
 assert.equal(restored.Deposit.values(restored.Metadata.snapshot()).system,'Synthetic System');
});

test('project serialization freezes metadata and detection before awaiting receipt hashing',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);const beforeRecord=clone(a.Metadata.snapshot()),beforeDetection=clone(a.Detection.snapshot()),beforeRig=clone(a.Rig.snapshot());
 const receipt=a.Rig.receipt;let release;a.Rig.receipt=async(...args)=>{await new Promise(resolve=>{release=resolve;});return receipt(...args);};
 a.el('analysisNotes').value='Snapshot note';const serialization=a.App.projectText();await wait(()=>!!release);
 await a.el('amountHigh').click();a.Detection.apply({...a.Detection.snapshot(),colorTolerance:80});a.el('analysisNotes').value='Later note';await a.el('analysisNotes').fire('input');
 release();const p=JSON.parse(await serialization);a.Rig.receipt=receipt;
 assert.deepEqual(p.record,beforeRecord);assert.deepEqual(p.detection,beforeDetection);assert.deepEqual(p.rig,beforeRig);assert.equal(p.notes,'Snapshot note');assert.equal(a.Metadata.snapshot().amount,'High');assert.equal(a.Detection.snapshot().colorTolerance,80);
});

test('late recovery response cannot alter current metadata or leave a pending image restore',async t=>{
 const incoming=load();t.after(()=>incoming.close());await openMetadataImage(incoming,image(24,24),{...meta('b'),sourceWidth:24,sourceHeight:24});incoming.el('savedPml').value='9';await incoming.el('savedPml').fire('input');const project=JSON.parse(await incoming.App.projectText());
 const id='b'.repeat(64),state={folder:'synthetic',folderAvailable:true,scanComplete:true,discoveryComplete:true,images:[],history:[],notice:''};let calls=0,release;
 const network=async(url,options)=>{calls++;if(url.startsWith('/api/image?'))return{ok:true,json:async()=>({dataUrl:'synthetic',sha256:id,format:'png',sourceWidth:24,sourceHeight:24})};
  if(url.startsWith('/api/recovery?id=')){await new Promise(resolve=>{release=resolve;});return{ok:true,json:async()=>({project})};}
  return{ok:true,json:async()=>clone(state)};
 };
 const a=load({network});t.after(()=>a.close());await wait(()=>calls>=2);await openMetadataImage(a,image(),meta('a'));const original=clone(a.Metadata.snapshot());
 state.images=[{id,name:'synthetic-b.png',mtimeNs:1000000,state:'ready',loaded:false}];a.App.installQueue(clone(state));
 const change=discard(a,a.App.loadQueued(id));await wait(()=>!!release);
 a.el('analysisNotes').value='Keep current edit';await a.el('analysisNotes').fire('input');release();
 assert.equal(await change,false);assert.equal(a.App.identity.sha256,'a'.repeat(64));assert.equal(a.App.pending,null);assert.deepEqual(clone(a.Metadata.snapshot()),original);assert.equal(a.el('analysisNotes').value,'Keep current edit');
});
