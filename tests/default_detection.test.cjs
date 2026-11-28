'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clone,meta,wait}=require('./rig_harness.cjs');

// Synthetic hollow purple perimeter: accepting only colored pixels would leave
// the center empty. No private screenshot or identifying metadata is used.
function outlineImage(){
 const w=120,h=100,pixels=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const rim=x>=10&&x<=104&&[10,84].includes(y)||y>=10&&y<=84&&[10,104].includes(x);
  pixels.set(rim?[220,70,225,255]:[190,165,100,255],(y*w+x)*4);
 }
 return {naturalWidth:w,naturalHeight:h,__pixels:pixels};
}
const journal=()=>({status:'Matched',reason:'Synthetic exact capture',event:{id:'synthetic-outline-event',system:'Synthetic System',body:'Synthetic Body',latitudeText:'12.123456789012340',longitudeText:'-45.123456789012340',captureTime:'2026-01-01T12:00:00Z'},candidates:[]});
async function acceptOutline(a){
 await a.el('imageCanvas').click(30,30);assert.equal(a.el('applyDetection').disabled,false);
 await a.el('applyDetection').click();assert.equal(a.Detection.hasDraft(),false);assert.equal(a.st.baseMask[30*120+30],1);
}
async function calibrated(a,{calculate=false,extra={}}={}){
 await a.App.acceptImage(outlineImage(),{...meta(),...extra});await acceptOutline(a);
 a.Rig.setSettings({...clone(a.Rig.defaults),referenceMeters:20,spacingMeters:30,marginMeters:20,fine:false});
 await a.el('calibrate').click();await a.el('imageCanvas').click(30,30);await a.el('imageCanvas').click(50,30);
 assert.equal(a.el('plan').disabled,false);
 if(calculate){a.makePlan();await wait(()=>!!a.st.result);}
}
async function blocked(a){
 const result=a.st.result;assert.equal(a.el('plan').disabled,true);
 a.makePlan();assert.equal(a.el('cancelRig').disabled,true,'Rejected calculation must not start a search');
 await new Promise(resolve=>setTimeout(resolve,40));assert.equal(a.st.result,result,'Rejected calculation must not publish a new result');
}
async function replace(a,hash,extra={}){
 let settled=false;const change=a.App.acceptImage(outlineImage(),{...meta(hash),...extra});
 change.then(()=>{settled=true;},()=>{settled=true;});await wait(()=>settled||a.el('unsavedDialog').open);
 if(a.el('unsavedDialog').open)await a.el('discardAndContinue').click();return change;
}
async function savedAnalysis(a){
 a.Metadata.setDefault('4');await calibrated(a,{extra:{newCapture:true,journalMatch:journal()}});
 a.Editor.addCircle({x:60,y:50},6);a.el('analysisNotes').value='Synthetic retained analysis';await a.el('analysisNotes').fire('input');
 a.el('commodity').value='HE3';await a.el('commodity').fire('change');await a.el('amountHigh').click();await a.el('densityMedium').click();
 a.makePlan();await wait(()=>!!a.st.result);await a.el('toggleMargin').click();
 return JSON.parse(await a.App.projectText());
}

test('fresh images preview the outline without accepting its colored rim or a filled region',async t=>{
 const a=load();t.after(()=>a.close());const source=outlineImage();await a.App.acceptImage(source,meta());
 assert.equal(a.st.img,source);assert.equal(a.Detection.hasDraft(),true);assert.equal(a.st.mode,'detection-region');
 assert.equal(a.st.baseMask,null);assert.equal(a.st.mask,null);assert.equal(a.st.result,null);assert.equal(a.el('applyDetection').disabled,true);
 assert.equal(a.Detection.accept(),false);await blocked(a);
 await a.el('imageCanvas').click(30,30);
 assert.equal(a.Detection.hasDraft(),true);assert.equal(a.el('applyDetection').disabled,false);assert.equal(a.st.baseMask,null);assert.equal(a.st.mask,null);
 await blocked(a);await a.el('applyDetection').click();
 assert.equal(a.Detection.hasDraft(),false);assert.equal(a.st.baseMask[30*120+30],1);assert.equal(a.st.mask[50*120+60],1);assert.equal(a.st.mask[0],0);
 assert.ok(a.st.maskArea>3000,'The accepted region includes the interior, rather than only the purple rim');
 assert.equal(a.el('plan').disabled,true);assert.equal(a.st.result,null);assert.equal(a.el('primaryCount').textContent,'Layout not calculated');
});

test('perimeter and exterior clicks cannot accept a fresh outline preview',async t=>{
 const a=load();t.after(()=>a.close());await a.App.acceptImage(outlineImage(),meta());
 for(const [x,y] of [[20,10],[0,0]]){
  await a.el('imageCanvas').click(x,y);assert.equal(a.Detection.hasDraft(),true);assert.equal(a.el('applyDetection').disabled,true);
  assert.equal(a.Detection.accept(),false);assert.equal(a.st.baseMask,null);assert.equal(a.st.mask,null);
 }
 await acceptOutline(a);assert.equal(a.st.baseMask[50*120+60],1);
});

test('canceling a fresh selected preview leaves no accepted geometry and can restart detection',async t=>{
 const a=load();t.after(()=>a.close());await a.App.acceptImage(outlineImage(),meta());const identity=clone(a.App.identity),record=clone(a.Metadata.snapshot());
 await a.el('imageCanvas').click(30,30);await a.el('cancelDetection').click();
 assert.equal(a.Detection.hasDraft(),false);assert.equal(a.st.mask,null);assert.equal(a.st.baseMask,null);assert.equal(a.st.result,null);
 assert.deepEqual(clone(a.App.identity),identity);assert.deepEqual(clone(a.Metadata.snapshot()),record);await blocked(a);
 assert.equal(a.exportSnapshot().candidateCount,null);assert.equal(a.Detection.accept(),false);
 await a.el('detectOutline').click();await acceptOutline(a);assert.equal(a.st.baseMask[50*120+60],1);
});

test('replacement preview cannot calculate from the old accepted mask and cancellation preserves the analysis',async t=>{
 const a=load();t.after(()=>a.close());const project=await savedAnalysis(a),result=clone(a.st.result),mask=a.st.mask.slice();
 await a.el('detectOutline').click();assert.equal(a.Detection.hasDraft(),true);await blocked(a);
 await a.el('imageCanvas').click(30,30);assert.deepEqual(a.st.mask,mask);await blocked(a);
 await assert.rejects(a.App.projectText(),/Finish or cancel/);assert.throws(()=>a.exportSnapshot(),/Finish or cancel/);
 await a.el('cancelDetection').click();
 assert.equal(a.Detection.hasDraft(),false);assert.deepEqual(clone(a.Rig.snapshot()),project.rig);assert.deepEqual(clone(a.Metadata.snapshot()),project.record);
 assert.equal(a.el('analysisNotes').value,project.notes);assert.deepEqual(clone(a.st.result),result);assert.equal(a.el('plan').disabled,false);
});

test('outline, sampled-color and boundary-edit drafts all disable Calculate and reject direct calls',async t=>{
 const a=load();t.after(()=>a.close());await calibrated(a);
 for(const begin of [()=>a.Detection.run('outline'),()=>a.Detection.run('samples'),()=>a.Detection.beginBoundary()]){
  begin();assert.equal(a.Detection.hasDraft(),true);await blocked(a);a.Detection.cancel();assert.equal(a.el('plan').disabled,false);
 }
 a.makePlan();await wait(()=>!!a.st.result);
});

test('an active paint stroke blocks calculation and cancel restores the accepted geometry',async t=>{
 const a=load();t.after(()=>a.close());await calibrated(a);const before=clone(a.Rig.snapshot());
 a.Detection.beginPaint(0);await a.el('imageCanvas').fire('pointerdown',{clientX:30,clientY:30,pointerId:3,button:0});
 assert.equal(a.Detection.hasDraft(),true);await blocked(a);a.Detection.cancel();
 assert.deepEqual(clone(a.Rig.snapshot()),before);assert.equal(a.Detection.hasDraft(),false);assert.equal(a.el('plan').disabled,false);
});

test('unfinished deposit outlines, exclusions and calibration cannot calculate until canceled or completed',async t=>{
 const a=load();t.after(()=>a.close());await calibrated(a);const before=clone(a.Rig.snapshot());
 for(const mode of ['poly','exclude-poly','freehand','cal']){
  a.Editor.begin(mode);await blocked(a);
  if(mode==='freehand')await a.el('imageCanvas').fire('pointerdown',{clientX:20,clientY:20,pointerId:4,button:0});
  else await a.el('imageCanvas').click(20,20);
  await blocked(a);a.Editor.cancel();assert.deepEqual(clone(a.Rig.snapshot()),before);assert.equal(a.el('plan').disabled,false);
 }
 a.makePlan();await wait(()=>!!a.st.result);
});

test('an active exclusion drag blocks calculation before and after movement and cancellation restores the analysis',async t=>{
 const a=load();t.after(()=>a.close());const project=await savedAnalysis(a),result=clone(a.st.result);
 await a.el('editExclusions').click();await a.el('imageCanvas').fire('pointerdown',{clientX:60,clientY:50,pointerId:7,button:0});
 await blocked(a);await a.el('imageCanvas').fire('pointermove',{clientX:70,clientY:55,pointerId:7});
 assert.equal(a.st.exclusions[0].x,70);assert.equal(a.st.exclusions[0].y,55);await blocked(a);
 await a.el('imageCanvas').fire('pointercancel',{pointerId:7});
 assert.deepEqual(clone(a.Rig.snapshot()),project.rig);assert.deepEqual(clone(a.Metadata.snapshot()),project.record);
 assert.deepEqual(clone(a.st.result),result);assert.equal(a.st.mask[50*120+60],0);assert.equal(a.el('plan').disabled,false);
});

test('opening a preview cancels an already scheduled calculation before it can publish old-mask candidates',async t=>{
 const a=load();t.after(()=>a.close());await calibrated(a);a.makePlan();
 await a.el('detectOutline').click();assert.equal(a.Detection.hasDraft(),true);
 await new Promise(resolve=>setTimeout(resolve,60));assert.equal(a.st.result,null);assert.equal(a.el('plan').disabled,true);
 a.Detection.cancel();a.makePlan();await wait(()=>!!a.st.result);
});

test('a canceled search finalizer cannot disable the newer search after preview cancellation',async t=>{
 const a=load();t.after(()=>a.close());await calibrated(a);const tasks=[],setTimer=a.context.setTimeout;
 a.context.setTimeout=(fn,ms)=>{if(ms===15){tasks.push(fn);return 1000000+tasks.length;}return setTimer(fn,ms);};
 try{
  a.makePlan();await a.el('detectOutline').click();a.Detection.cancel();a.makePlan();assert.equal(tasks.length,2);
  assert.equal(a.el('cancelRig').disabled,false);await tasks[0]();
  assert.equal(a.el('cancelRig').disabled,false,'The canceled search must leave the newer search cancellable');assert.equal(a.st.result,null);
  await tasks[1]();assert.ok(a.st.result);assert.equal(a.el('cancelRig').disabled,true);
 }finally{a.context.setTimeout=setTimer;}
});

test('reconnecting an accepted project preserves its mask, calibration, exclusions and metadata without a new preview',async t=>{
 const a=load();t.after(()=>a.close());const project=await savedAnalysis(a),b=load();t.after(()=>b.close());b.Metadata.setDefault('7');
 await b.App.openText(JSON.stringify(project));await b.App.acceptImage(outlineImage(),meta());await wait(()=>!!b.st.result);
 assert.equal(b.Detection.hasDraft(),false);assert.equal(b.st.mode,'idle');assert.deepEqual(clone(b.Rig.snapshot()),project.rig);
 assert.deepEqual(clone(b.Metadata.snapshot()),project.record);assert.deepEqual(clone(b.Metadata.snapshot().journalMatch),journal());
 assert.equal(b.Metadata.currentPml,'7');assert.equal(b.el('analysisNotes').value,project.notes);assert.equal(b.st.mask[50*120+60],0);assert.equal(b.st.baseMask[50*120+60],1);
});

test('reopening recovery preserves accepted analysis and saved journal association without restarting detection',async t=>{
 const storage=new Map(),a=load({storage});t.after(()=>a.close());const project=await savedAnalysis(a);await a.App.recover();a.Metadata.setDefault('7');a.close();
 const b=load({storage});t.after(()=>b.close());await b.App.acceptImage(outlineImage(),meta());await wait(()=>!!b.st.result);
 assert.equal(b.Detection.hasDraft(),false);assert.deepEqual(clone(b.Rig.snapshot()),project.rig);assert.deepEqual(clone(b.Metadata.snapshot()),project.record);
 assert.deepEqual(clone(b.Detection.snapshot()),project.detection);assert.equal(b.Metadata.currentPml,'7');assert.equal(b.el('analysisNotes').value,project.notes);
});

test('unaccepted fresh-image previews retain their image record and capture PML when switching images',async t=>{
 const a=load();t.after(()=>a.close());a.Metadata.setDefault('4');await a.App.acceptImage(outlineImage(),{...meta(),newCapture:true,journalMatch:journal()});
 const first=clone(a.Metadata.snapshot());assert.equal(first.pml,'4');assert.equal(a.Detection.hasDraft(),true);assert.equal(a.st.mask,null);
 a.Metadata.setDefault('7');await replace(a,'b',{newCapture:true});const second=clone(a.Metadata.snapshot());
 assert.equal(second.pml,'7');assert.notEqual(second.id,first.id);assert.equal(a.st.mask,null);
 await replace(a,'a');assert.equal(a.Metadata.snapshot().id,first.id);assert.equal(a.Metadata.snapshot().pml,'4');assert.equal(a.Metadata.currentPml,'7');
 assert.deepEqual(clone(a.Metadata.snapshot().journalMatch),first.journalMatch);assert.equal(a.st.mask,null);assert.equal(a.st.baseMask,null);
});
