'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Detection=require('../src/detection.js');
const settings=()=>Detection.defaults();
const sample=(r,g,b)=>({r,g,b,x:0,y:0,radius:2});
const raster=(width,height,color=[190,165,100])=>{const data=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++)data.set([...color,255],i*4);return data;};
function ring(mask,w,x,y,width,height){for(let xx=x;xx<x+width;xx++){mask[y*w+xx]=1;mask[(y+height-1)*w+xx]=1;}for(let yy=y;yy<y+height;yy++){mask[yy*w+x]=1;mask[yy*w+x+width-1]=1;}}
test('5x5 patch uses image colors and resists a single bright pixel',()=>{
 const image=raster(10,10,[141,70,169]);image.set([255,255,255,255],(5*10+5)*4);
 assert.deepEqual(Detection.patch(image,10,10,{x:5,y:5}),{r:141,g:70,b:169,x:5,y:5,radius:2});
 assert.equal(Detection.patch(image,10,10,{x:-4,y:20}).x,0);
});
test('real multiple color samples match different lighting; background exclusion is independent',()=>{
 const s=settings();s.colorTolerance=4;s.brightnessTolerance=8;s.depositSamples=[sample(150,40,130),sample(80,40,100)];
 const data=new Uint8ClampedArray([150,40,130,255,80,40,100,255,180,150,90,255,152,42,132,255]);
 assert.deepEqual([...Detection.classify(data,4,1,s)],[1,1,0,1]);
 s.backgroundSamples=[sample(80,40,100)];assert.deepEqual([...Detection.classify(data,4,1,s)],[1,0,0,1]);
});
test('color and brightness tolerances are independent and not a connected-region alias',()=>{
 const s=settings();s.depositSamples=[sample(100,20,100)];s.colorTolerance=3;s.brightnessTolerance=10;
 const data=new Uint8ClampedArray([150,70,150,255,100,30,100,255]);
 assert.deepEqual([...Detection.classify(data,2,1,s)],[0,0]);
 s.brightnessTolerance=60;assert.deepEqual([...Detection.classify(data,2,1,s)],[1,0]);
 s.colorTolerance=15;assert.deepEqual([...Detection.classify(data,2,1,s)],[1,1]);
});
test('tan background leaves bright purple perimeter selected',()=>{
 const data=raster(30,30),outline=new Uint8Array(900);ring(outline,30,4,4,20,20);
 for(let i=0;i<outline.length;i++)if(outline[i])data.set([220,70,225,255],i*4);
 const detected=Detection.classify(data,30,30,settings(),16,true);assert.deepEqual(detected,outline);
 const fill=Detection.fillRegion(detected,30,30,10*30+10);assert.equal(fill[10*30+10],1);assert.equal(fill[0],0);assert.equal(fill.reduce((a,b)=>a+b),396);
});
test('only a bounded small gap is proposed and substantial gaps remain unresolved',()=>{
 const w=32,mask=new Uint8Array(w*w);ring(mask,w,3,3,24,24);mask[3*w+12]=0;mask[3*w+13]=0;
 assert.throws(()=>Detection.fillRegion(mask,w,w,10*w+10),/leaks/);
 const repair=Detection.repairGaps(mask,w,w,2);assert.equal(repair.added.reduce((a,b)=>a+b),2);assert.equal(mask[3*w+12],0);
 assert.equal(Detection.fillRegion(repair.mask,w,w,10*w+10)[10*w+10],1);
 for(let x=10;x<16;x++)mask[3*w+x]=0;
 const large=Detection.repairGaps(mask,w,w,3);assert.throws(()=>Detection.fillRegion(large.mask,w,w,10*w+10),/leaks/);
 assert.throws(()=>Detection.repairGaps(mask,w,w,4),/limited/);
});
test('fill keeps distinct regions and an interior hole separate',()=>{
 const w=50,mask=new Uint8Array(w*w);ring(mask,w,2,2,24,40);ring(mask,w,32,5,12,12);ring(mask,w,8,10,9,10);
 const fill=Detection.fillRegion(mask,w,w,5*w+5);
 assert.equal(fill[6*w+35],0);assert.equal(fill[14*w+12],0);assert.equal(fill[20*w+5],1);
 const other=Detection.fillRegion(mask,w,w,6*w+35);assert.equal(other[6*w+35],1);assert.equal(other[5*w+5],0);
});
test('concave outline never becomes a convex hull or circular fit',()=>{
 const w=30,mask=new Uint8Array(w*w);
 // Clockwise L-shaped perimeter: the missing upper-right quadrant stays outside.
 for(let x=3;x<=22;x++)mask[22*w+x]=1;for(let y=3;y<=22;y++)mask[y*w+3]=1;
 for(let x=3;x<=10;x++)mask[3*w+x]=1;for(let y=3;y<=14;y++)mask[y*w+10]=1;
 for(let x=10;x<=22;x++)mask[14*w+x]=1;for(let y=14;y<=22;y++)mask[y*w+22]=1;
 const fill=Detection.fillRegion(mask,w,w,10*w+6);assert.equal(fill[10*w+6],1);assert.equal(fill[18*w+18],1);assert.equal(fill[10*w+18],0);
});
test('paint interpolates the entire stroke and removes only brush-covered pixels',()=>{
 const mask=new Uint8Array(50*30);Detection.paint(mask,50,30,{x:5,y:15},{x:45,y:15},3,1);
 for(let x=5;x<45;x++)assert.equal(mask[15*50+x],1);
 Detection.paint(mask,50,30,{x:25,y:15},{x:25,y:15},3,0);assert.equal(mask[15*50+25],0);assert.equal(mask[15*50+8],1);assert.equal(mask[0],0);
});
test('boundary tracing follows a concavity and selects only the largest outer loop',()=>{
 const w=30,mask=new Uint8Array(w*w);for(let y=2;y<22;y++)for(let x=2;x<9;x++)mask[y*w+x]=1;for(let y=16;y<22;y++)for(let x=2;x<22;x++)mask[y*w+x]=1;for(let y=5;y<9;y++)for(let x=24;x<28;x++)mask[y*w+x]=1;
 const points=Detection.traceLargest(mask,w,w);assert.ok(points.some(p=>p.x===9&&p.y===16));assert.ok(points.every(p=>p.x<=22));
});
test('saved sampling and overlay settings validate with explicit bounds',()=>{
 const s=settings();s.depositSamples=[sample(160,40,170)];Detection.apply(s);assert.deepEqual(Detection.snapshot(),s);
 for(const change of [{gapRepair:4},{colorTolerance:NaN},{overlayVisible:'yes'},{backgroundSamples:[{...sample(1,2,3),unknown:1}]}])assert.throws(()=>Detection.validate({...s,...change}));
 Detection.reset();assert.deepEqual(Detection.snapshot(),settings());
});

const {load,image,meta}=require('./rig_harness.cjs');
test('sample edits are undoable and remain independent of existing exclusions',async()=>{
 const a=load();try{
  await a.App.acceptImage(image(),meta());await a.el('auto').click();a.Editor.addCircle({x:60,y:50},4);
  await a.el('sampleDeposit').click();await a.el('imageCanvas').click(20,20);
  assert.equal(a.Detection.snapshot().depositSamples.length,1);assert.equal(a.st.exclusions.length,1);
  a.Editor.undo();assert.equal(a.Detection.snapshot().depositSamples.length,0);assert.equal(a.st.exclusions.length,1);
  a.Editor.redo();assert.equal(a.Detection.snapshot().depositSamples.length,1);
 }finally{a.close();}
});
test('painting and Undo preserve exclusions, and a canceled stroke restores the original base',async()=>{
 const a=load();try{
  await a.App.acceptImage(image(),meta());await a.el('auto').click();a.Editor.addCircle({x:60,y:50},4);const before=a.st.baseMask.slice();
  a.Detection.beginPaint(0);await a.el('imageCanvas').fire('pointerdown',{clientX:20,clientY:20,pointerId:3,button:0});
  await a.el('imageCanvas').fire('pointermove',{clientX:50,clientY:20,pointerId:3});await a.el('imageCanvas').fire('pointerup',{clientX:50,clientY:20,pointerId:3});
  assert.equal(a.st.baseMask[20*120+35],0);assert.equal(a.st.mask[50*120+60],0);a.Editor.undo();assert.deepEqual(a.st.baseMask,before);
  a.Detection.beginPaint(0);await a.el('imageCanvas').fire('pointerdown',{clientX:10,clientY:10,pointerId:4,button:0});assert.equal(a.Detection.hasDraft(),true);a.Detection.cancel();assert.deepEqual(a.st.baseMask,before);assert.equal(a.Detection.hasDraft(),false);
 }finally{a.close();}
});
test('outline selection remains a preview until Apply and re-filling keeps exclusions',async()=>{
 const a=load();try{
  const w=120,h=100,pixels=raster(w,h),ringMask=new Uint8Array(w*h);ring(ringMask,w,10,10,95,75);for(let i=0;i<ringMask.length;i++)if(ringMask[i])pixels.set([220,70,225,255],i*4);
  await a.App.acceptImage({naturalWidth:w,naturalHeight:h,__pixels:pixels},meta());a.Editor.addCircle({x:60,y:50},6);const original=a.st.baseMask?.slice()||null;
  assert.equal(a.el('detectOutline').disabled,false);assert.equal(a.el('applyDetection').disabled,true);
  a.Detection.run('outline');assert.equal(a.el('cancelDetection').disabled,false);await a.el('imageCanvas').click(30,30);assert.equal(a.Detection.hasDraft(),true);assert.deepEqual(a.st.baseMask,original);assert.equal(a.el('applyDetection').disabled,false);
  await assert.rejects(a.App.projectText(),/Finish or cancel/);assert.equal(a.Detection.accept(),true);assert.equal(a.st.baseMask[30*w+30],1);assert.equal(a.st.mask[50*w+60],0);assert.equal(a.st.exclusions.length,1);
  a.Editor.undo();assert.deepEqual(a.st.baseMask,original);assert.equal(a.st.exclusions.length,1);
 }finally{a.close();}
});
test('boundary vertex changes need Apply; cancellation and Undo keep separate islands and holes',async()=>{
 const a=load();try{
  await a.App.acceptImage(image(),meta());const w=a.st.w,h=a.st.h,base=new Uint8Array(w*h);
  for(let y=10;y<60;y++)for(let x=10;x<60;x++)base[y*w+x]=1;
  for(let y=20;y<30;y++)for(let x=20;x<30;x++)base[y*w+x]=0;
  for(let y=70;y<80;y++)for(let x=90;x<100;x++)base[y*w+x]=1;
  a.st.baseMask=base;a.st.poly=[];a.Editor.rebuild();a.Detection.beginBoundary();assert.equal(a.Detection.hasDraft(),true);
  await a.el('imageCanvas').fire('pointerdown',{clientX:10,clientY:10,pointerId:2,button:0});await a.el('imageCanvas').fire('pointermove',{clientX:5,clientY:10,pointerId:2});await a.el('imageCanvas').fire('pointerup',{clientX:5,clientY:10,pointerId:2});
  assert.deepEqual(a.st.baseMask,base);assert.equal(a.Detection.accept(),true);assert.equal(a.st.baseMask[25*w+25],0);assert.equal(a.st.baseMask[75*w+95],1);assert.equal(a.st.baseMask[11*w+8],1);
  a.Editor.undo();assert.deepEqual(a.st.baseMask,base);
 }finally{a.close();}
});
test('detection cancellation leaves another editor mode intact and full reset clears samples',async()=>{
 const a=load();try{
  await a.App.acceptImage(image(),meta());await a.el('sampleDeposit').click();await a.el('imageCanvas').click(20,20);
  a.Editor.begin('cal');await a.el('imageCanvas').click(10,10);a.Detection.cancel();assert.equal(a.st.mode,'cal');assert.equal(a.st.cal.length,1);
  a.Editor.cancel();a.Editor.resetAnalysis();assert.equal(a.Detection.snapshot().depositSamples.length,0);assert.equal(a.Editor.canUndo(),false);
 }finally{a.close();}
});
