'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {load,clone,image,meta,prepare,discard,wait}=require('./rig_harness.cjs');
// These metadata/export checks explicitly dismiss the fresh detection preview.
async function openMetadataImage(api,...args){const accepted=await api.App.acceptImage(...args);if(accepted&&api.Detection.hasDraft())api.Detection.cancel();return accepted;}
const source=fs.readFileSync(path.join(__dirname,'../src/export_names.js'),'utf8');

function naming(options={}){
 const api=vm.runInNewContext(source+'\n;ExportNames',{crypto:webcrypto,Uint8Array,localStorage:null});
 let n=0;return api.create({randomToken:()=>String(++n).padStart(25,'0'),...options});
}
function snapshot({id='image-synthetic-0001',system='Synthetic System',body='A 5',pml='07',commodity='Monazite',latitude='12.34567890123',longitude='-123.45678901234',edge=12,safe=5,scenario='edge',calculated=true}={}){
 const metadata={system,body,pml,commodity,latitude,longitude,amount:'High',density:'Medium'};
 return {image:{sha256:'a'.repeat(64)},record:{id,...metadata},metadata,rig:{selected:scenario},notes:'Synthetic test only',detection:{},scenario,result:calculated?{edge:{points:Array.from({length:edge},(_,i)=>({n:i+1,x:i,y:i}))},safe:{points:Array.from({length:safe},(_,i)=>({n:i+1,x:i,y:i}))}}:null,calculationState:calculated?'calculated':'not-calculated',candidateCount:999};
}
function store(){const values=new Map();return {values,getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};}
function stem(name){return name.replace(/_(annotated\.png|candidates\.csv|layout\.json|project\.json|print\.pdf)$/,'');}
function applyContext(a,pml='4'){
 const r=clone(a.Metadata.snapshot());r.pml=pml;r.pmlProvenance='user-entered';r.commodity={name:'Monazite',code:'MON'};r.amount='High';r.density='Medium';r.overrides={system:'Synthetic System',body:'A 5',latitude:'12.34567890123',longitude:'-123.45678901234'};a.Metadata.apply(r);return r;
}

test('complete names follow searchable component order and selected layout count',()=>{
 const a=naming(),s=snapshot(),edge=a.reserve(s,'annotated');
 assert.match(edge.filename,/^Synthetic_System__A_5__PML-07__Monazite__PlannedRigs-12__N12\.3457_W123\.4568__/);
 assert.match(edge.filename,/_r01-.*_annotated\.png$/);assert.equal(edge.plannedRigCount,12);
 s.scenario='safe';s.rig.selected='safe';const safe=a.reserve(s,'layout');assert.match(safe.filename,/__PlannedRigs-5__/);assert.equal(safe.plannedRigCount,5);assert.notEqual(safe.revision,edge.revision);
});

test('incomplete and invalidated layouts remain savable without inventing zero',()=>{
 const a=naming(),s=snapshot({system:null,body:null,pml:null,commodity:null,latitude:null,longitude:null,calculated:false});
 const output=a.reserve(s,'project');assert.match(output.filename,/^System-Unrecorded__Body-Unrecorded__PML-Unrecorded__Commodity-Unrecorded__PlannedRigs-NotCalculated__Position-Unavailable__/);assert.equal(output.plannedRigCount,null);
 const zero=a.reserve(snapshot({edge:0,safe:0}),'layout');assert.match(zero.filename,/__PlannedRigs-0__/);assert.equal(zero.plannedRigCount,0);
 const invalid=snapshot();invalid.calculationState='not-calculated';assert.match(a.reserve(invalid,'layout').filename,/__PlannedRigs-NotCalculated__/);
});

test('missing and empty coordinate halves are unavailable while true zero is a valid capture position',()=>{
 const a=naming();for(const missing of [null,undefined,'','   ']){
  const lat=snapshot(),lon=snapshot();lat.metadata.latitude=lat.record.latitude=missing;lon.metadata.longitude=lon.record.longitude=missing;
  assert.match(a.reserve(lat,'layout').filename,/__Position-Unavailable__/);
  assert.match(a.reserve(lon,'layout').filename,/__Position-Unavailable__/);
 }
 assert.match(a.reserve(snapshot({latitude:'0',longitude:'0'}),'layout').filename,/__N0\.0000_E0\.0000__/);
 assert.match(a.reserve(snapshot({latitude:'-12.345678',longitude:'123.456789'}),'layout').filename,/__S12\.3457_E123\.4568__/);
});

test('decimal capture coordinates round to four places without losing decimal ties or full source precision',()=>{
 const a=naming(),s=snapshot({latitude:'12.34565',longitude:'-123.45685'});assert.match(a.reserve(s,'layout').filename,/__N12\.3457_W123\.4569__/);assert.equal(s.metadata.latitude,'12.34565');assert.equal(s.metadata.longitude,'-123.45685');
 assert.match(a.reserve(snapshot({latitude:'-0.00005',longitude:'1.23455'}),'layout').filename,/__S0\.0001_E1\.2346__/);
 assert.match(a.reserve(snapshot({latitude:'0.0000000000001',longitude:'-0.0000000000001'}),'layout').filename,/__N0\.0000_W0\.0000__/);
 assert.match(a.reserve(snapshot({latitude:'0e1000000000',longitude:'-0e-1000000000'}),'layout').filename,/__N0\.0000_W0\.0000__/);
});

test('related formats share a revision stem and repeating a format starts a nonconflicting group',()=>{
 const a=naming(),s=snapshot(),outputs=['annotated','candidates','layout','project','print'].map(type=>a.reserve(s,type));
 assert.equal(new Set(outputs.map(x=>x.stem)).size,1);assert.equal(new Set(outputs.map(x=>x.filename)).size,5);
 const repeat=a.reserve(s,'annotated');assert.notEqual(repeat.filename,outputs[0].filename);assert.notEqual(repeat.revision,outputs[0].revision);assert.equal(a.reserve(s,'project').stem,repeat.stem);
});

test('different records stay distinct at identical and rounded-identical coordinates',()=>{
 const a=naming(),first=a.reserve(snapshot({id:'image-sameprefix-alpha'}),'annotated'),second=a.reserve(snapshot({id:'image-sameprefix-beta'}),'annotated'),third=a.reserve(snapshot({id:'image-sameprefix-gamma',latitude:'12.34567999999',longitude:'-123.45678999999'}),'annotated');
 assert.equal(new Set([first,second,third].map(x=>x.filename)).size,3);assert.equal(new Set([first,second,third].map(x=>x.shortImageId)).size,3);
 for(const item of [first,second,third])assert.match(item.filename,/__N12\.3457_W123\.4568__/);
});

test('forced short-identifier collisions are disambiguated and stable after ledger reload',()=>{
 const storage=store(),options={storage,hash:()=> '123456789abcffff'},a=naming(options),one=snapshot({id:'image-collision-one'}),two=snapshot({id:'image-collision-two'}),first=a.reserve(one,'layout'),second=a.reserve(two,'layout');
 assert.notEqual(first.shortImageId,second.shortImageId);assert.notEqual(first.filename,second.filename);
 const b=naming(options);assert.equal(b.reserve(two,'layout').shortImageId,second.shortImageId);assert.equal(b.reserve(one,'layout').shortImageId,first.shortImageId);
});

test('persisted revision counters and unavailable storage both prevent repeated names',()=>{
 const storage=store(),s=snapshot(),a=naming({storage}),first=a.reserve(s,'layout'),b=naming({storage}),second=b.reserve(s,'layout');assert.notEqual(first.filename,second.filename);
 const denied=naming({storage:{getItem(){throw Error('Denied');},setItem(){throw Error('Denied');}}});assert.notEqual(denied.reserve(s,'project').filename,denied.reserve(s,'project').filename);
 for(const value of storage.values.values()){assert.equal(value.includes('Synthetic System'),false);assert.equal(value.includes('12.34567890123'),false);assert.equal(value.includes('Monazite'),false);}
});

test('unsafe Windows characters, controls, reserved basenames and long Unicode fields produce bounded safe names',()=>{
 const a=naming(),s=snapshot({system:'CON.<>:"/\\|?*\u0001\u007f ',body:'LPT1',pml:'7'.repeat(80),commodity:'Bastnäsite '+('🛰'.repeat(100))});
 const output=a.reserve(s,'annotated');assert.ok(output.filename.length<=200);assert.doesNotMatch(output.filename,/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/);assert.doesNotMatch(output.filename,/[ .]$/);assert.match(output.filename,/_annotated\.png$/);assert.match(output.filename,/__PML-/);assert.ok(output.filename.includes(output.shortImageId));assert.ok(output.filename.includes(output.revision));
 const unpaired=/(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/;assert.doesNotMatch(output.filename,unpaired);
 const module=vm.runInNewContext(source+'\n;ExportNames',{crypto:webcrypto,Uint8Array,localStorage:null});for(const name of ['CON','con.txt','PRN','AUX','NUL','COM1','LPT9','COM¹'])assert.equal(module.sanitize(name,'missing')[0],'_');
 assert.equal(s.metadata.pml,'7'.repeat(80));assert.equal(s.metadata.commodity,'Bastnäsite '+('🛰'.repeat(100)));
});

test('long components shorten predictably while all output types retain the same stem',()=>{
 const s=snapshot({system:'Long synthetic system '.repeat(20),body:'Long body '.repeat(30),pml:'99'.repeat(40),commodity:'Methanol Monohydrate Crystals '.repeat(10)}),a=naming(),b=naming(),one=a.reserve(s,'annotated'),two=b.reserve(clone(s),'annotated');assert.equal(one.filename,two.filename);assert.match(one.filename,/~[a-f0-9]{8}/);
 for(const type of ['layout','candidates','project','print']){const output=a.reserve(s,type);assert.equal(output.stem,one.stem);assert.ok(output.filename.length<=200);}
});

test('missing-field placeholders remain literal when other descriptive components exhaust the length budget',()=>{
 const a=naming(),s=snapshot({system:'Synthetic very long system '.repeat(10),body:'Very long synthetic body '.repeat(10),pml:'8'.repeat(80),commodity:null,latitude:null,longitude:null,calculated:false}),out=a.reserve(s,'candidates');assert.ok(out.filename.length<=200);assert.match(out.filename,/__Commodity-Unrecorded__PlannedRigs-NotCalculated__Position-Unavailable__/);
});

test('uncalculated is the primary UI/footer label and valid zero remains numerical',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),meta());a.renderSelection();assert.equal(a.el('primaryCount').textContent,'Layout not calculated');assert.match(a.footerLines(a.exportSnapshot())[0],/^Layout not calculated/);assert.doesNotMatch(a.footerLines(a.exportSnapshot())[0],/0 candidate/);assert.equal(a.exportSnapshot().candidateCount,null);
 const b=load();t.after(()=>b.close());await prepare(b);b.st.result.edge.points=[];b.st.scenario='edge';b.renderSelection();assert.equal(String(b.el('primaryCount').textContent),'0');assert.match(b.footerLines(b.exportSnapshot())[0],/0 candidate centers/);assert.equal(b.exportSnapshot().candidateCount,0);
 b.resetResults();assert.equal(b.el('primaryCount').textContent,'Layout not calculated');assert.equal(b.exportSnapshot().candidateCount,null);
});

test('program project, layout and CSV share names, saved image PML and full-precision contents',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);applyContext(a);a.Metadata.setDefault('99');await a.el('toggleMargin').click();const count=a.st.result.safe.points.length;
 await a.el('saveJson').click();await a.el('saveCsv').click();await a.el('saveProject').click();assert.equal(a.exports.length,3);assert.equal(new Set(a.exports.map(x=>stem(x.name))).size,1);
 for(const item of a.exports){assert.match(item.name,/__PML-4__Monazite__/);assert.ok(item.name.includes('__PlannedRigs-'+count+'__'));assert.match(item.name,/__N12\.3457_W123\.4568__/);const text=await item.blob.text();assert.ok(text.includes('12.34567890123'));assert.ok(text.includes('-123.45678901234'));}
 const layout=JSON.parse(await a.exports.find(x=>x.name.endsWith('_layout.json')).blob.text()),project=JSON.parse(await a.exports.find(x=>x.name.endsWith('_project.json')).blob.text());assert.equal(layout.candidateCount,count);assert.equal(project.calculation.conservativeCount,count);assert.equal(a.Metadata.currentPml,'99');
});

test('revisiting an older image exports its saved PML after Current PML changes',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await openMetadataImage(a,image(),{...meta('a'),newCapture:true});const id=a.Metadata.snapshot().id;await a.App.recover();a.Metadata.setDefault('9');await discard(a,openMetadataImage(a,image(),{...meta('b'),newCapture:true}));await discard(a,openMetadataImage(a,image(),meta('a')));assert.equal(a.Metadata.snapshot().id,id);await a.el('saveJson').click();assert.match(a.exports.at(-1).name,/__PML-4__/);assert.equal(JSON.parse(await a.exports.at(-1).blob.text()).record.pml,'4');assert.equal(a.Metadata.currentPml,'9');
});

test('pending PNG keeps its frozen footer, filename and selected count through metadata edits',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);applyContext(a);const before=clone(a.exportSnapshot()),canvases=[],create=a.context.document.createElement;let release;
 a.context.document.createElement=tag=>{const e=create(tag);if(tag==='canvas')canvases.push(e);return e;};a.context.cleanPng=async blob=>{await new Promise(resolve=>{release=resolve;});return blob;};await a.el('savePng').click();await wait(()=>!!release);
 a.el('savedPml').value='9';await a.el('savedPml').fire('input');a.el('capture-system').value='Later Synthetic System';await a.el('applyCaptureCorrection').click();await a.el('toggleMargin').click();a.Metadata.setDefault('88');await discard(a,openMetadataImage(a,image(),meta('b')));assert.equal(a.App.identity.sha256,'b'.repeat(64));release();await wait(()=>a.exports.length===1);
 assert.match(a.exports[0].name,/^Synthetic_System__A_5__PML-4__Monazite__/);assert.ok(a.exports[0].name.includes('__PlannedRigs-'+before.candidateCount+'__'));const labels=canvases.flatMap(c=>c.getContext().ops).filter(x=>x[0]==='fillText').map(x=>x[1]).join('\n');assert.ok(labels.includes('PML: 4'));assert.ok(labels.includes('12.34567890123'));assert.equal(labels.includes('Later Synthetic System'),false);assert.equal(a.Metadata.currentPml,'88');
});

test('pending explicit project save retains captured metadata and filename through later edits',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);applyContext(a);const receipt=a.Rig.receipt;let release;a.Rig.receipt=async(...args)=>{await new Promise(resolve=>{release=resolve;});return receipt(...args);};const saving=a.App.save();await wait(()=>!!release);a.el('savedPml').value='9';await a.el('savedPml').fire('input');a.Metadata.setDefault('77');release();await saving;a.Rig.receipt=receipt;assert.match(a.exports.at(-1).name,/__PML-4__Monazite__/);assert.equal(JSON.parse(await a.exports.at(-1).blob.text()).record.pml,'4');assert.equal(a.Metadata.snapshot().pml,'9');assert.equal(a.Metadata.currentPml,'77');
});

test('print title and rendered report keep the button-captured record until afterprint',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);applyContext(a);a.context.document.title='Original planner title';await a.el('printLayout').click();const title=a.context.document.title,report=a.el('printReport').children[0];assert.match(title,/__PML-4__Monazite__/);assert.match(title,/_print(?:\.pdf)?$/);
 a.el('savedPml').value='9';await a.el('savedPml').fire('input');await a.fireWindow('beforeprint');assert.equal(a.context.document.title,title);assert.equal(a.el('printReport').children[0],report);await a.fireWindow('afterprint');assert.equal(a.context.document.title,'Original planner title');
});

test('ordinary browser print also receives an automatic title and repeated print names do not conflict',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),meta());a.context.document.title='Planner';await a.fireWindow('beforeprint');const first=a.context.document.title;assert.match(first,/__PML-Unrecorded__Commodity-Unrecorded__PlannedRigs-NotCalculated__Position-Unavailable__/);assert.match(first,/_print$/);assert.equal(a.el('printReport').children.length,1);await a.fireWindow('afterprint');assert.equal(a.context.document.title,'Planner');await a.fireWindow('beforeprint');assert.notEqual(a.context.document.title,first);await a.fireWindow('afterprint');
});

test('uncalculated export footers retain the captured reference when settings change later',async t=>{
 const a=load();t.after(()=>a.close());await openMetadataImage(a,image(),meta());a.el('referenceMeters').value='12.24';const snapshot=a.exportSnapshot();a.el('referenceMeters').value='99';assert.match(a.footerLines(snapshot).join('\n'),/provisional reference 12\.24 m/);assert.doesNotMatch(a.footerLines(snapshot).join('\n'),/reference 99/);
});


test('incomplete records remain savable beyond99exports and through short-ID collision suffixes',()=>{
 const a=naming({hash:()=> '123456789abcffff'}),s=snapshot({system:null,body:null,pml:null,commodity:null,latitude:null,longitude:null,calculated:false});
 const names=new Set();for(let i=0;i<120;i++){const out=a.reserve(s,'project');assert.ok(out.filename.length<=200);assert.match(out.filename,/Commodity-Unrecorded__PlannedRigs-NotCalculated__Position-Unavailable/);names.add(out.filename);}assert.equal(names.size,120);
 s.record.id='image-synthetic-collision';const other=a.reserve(s,'project');assert.ok(other.filename.length<=200);assert.match(other.shortImageId,/-1$/);assert.equal(names.has(other.filename),false);
});
