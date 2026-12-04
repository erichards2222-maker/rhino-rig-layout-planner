/* Deposit detection and correction. All coordinates are working-image pixels. */
const Detection = (() => {
 'use strict';
 const defaults={version:1,depositSamples:[],backgroundSamples:[],colorTolerance:35,brightnessTolerance:80,gapRepair:1,brushSize:8,overlayVisible:true,overlayOpacity:19};
 const copy=x=>JSON.parse(JSON.stringify(x));
 let state=copy(defaults),preview=null,stroke=null,boundary=null,cursor=null,ignoreClick=false,exporting=false;
 function dimensions(width,height,bits){if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>2048||height>2048||bits.length!==width*height)throw Error('Invalid detection image dimensions.');}
 function validate(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(defaults,k))||Object.keys(defaults).some(k=>!Object.hasOwn(value,k))||value.version!==1)throw Error('Invalid detection settings.');
  for(const [key,min,max] of [['colorTolerance',0,180],['brightnessTolerance',0,255],['gapRepair',0,3],['brushSize',1,50],['overlayOpacity',0,100]])if(!Number.isFinite(value[key])||value[key]<min||value[key]>max)throw Error('Invalid detection setting: '+key);
  if(!Number.isInteger(value.gapRepair)||typeof value.overlayVisible!=='boolean')throw Error('Invalid detection controls.');
  for(const key of ['depositSamples','backgroundSamples']){
   if(!Array.isArray(value[key])||value[key].length>24)throw Error('Use at most 24 color patches of each type.');
   for(const s of value[key])if(!s||Object.keys(s).sort().join(',')!=='b,g,r,radius,x,y'||!['r','g','b'].every(k=>Number.isFinite(s[k])&&s[k]>=0&&s[k]<=255)||!['x','y'].every(k=>Number.isFinite(s[k])&&s[k]>=0&&s[k]<=2048)||s.radius!==2)throw Error('Invalid saved color patch.');
  }
  return true;
 }
 function patch(data,width,height,p,radius=2){
  dimensions(width,height,{length:width*height});if(data.length!==width*height*4)throw Error('Incomplete image pixels.');
  const x=Math.max(0,Math.min(width-1,Math.floor(p.x))),y=Math.max(0,Math.min(height-1,Math.floor(p.y))),channels=[[],[],[]];
  for(let yy=Math.max(0,y-radius);yy<=Math.min(height-1,y+radius);yy++)for(let xx=Math.max(0,x-radius);xx<=Math.min(width-1,x+radius);xx++)for(let c=0;c<3;c++)channels[c].push(data[(yy*width+xx)*4+c]);
  const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];return {r:median(channels[0]),g:median(channels[1]),b:median(channels[2]),x,y,radius:2};
 }
 function colorMatches(r,g,b,s,colorTolerance,brightnessTolerance){
  const v=(r+g+b)/3,sv=(s.r+s.g+s.b)/3;
  return Math.abs(v-sv)<=brightnessTolerance&&Math.hypot(r-v-(s.r-sv),g-v-(s.g-sv),b-v-(s.b-sv))<=colorTolerance;
 }
 function classify(data,width,height,settings=defaults,threshold=16,outline=false){
  validate(settings);const bits=new Uint8Array(width*height);dimensions(width,height,bits);if(data.length!==bits.length*4)throw Error('Incomplete image pixels.');
  for(let i=0;i<bits.length;i++){
   const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
   const foreground=settings.depositSamples.length?settings.depositSamples.some(s=>colorMatches(r,g,b,s,settings.colorTolerance,settings.brightnessTolerance)):
    r>55&&b>50&&r-g>threshold&&b-g>threshold&&Math.abs(r-b)<85&&(!outline||Math.max(r,b)>=120);
   bits[i]=foreground&&!settings.backgroundSamples.some(s=>colorMatches(r,g,b,s,settings.colorTolerance,settings.brightnessTolerance))?1:0;
  }
  return bits;
 }
 // Only bridge a short straight gap with an existing continuation at BOTH ends.
 // Added pixels are returned separately and never accepted without a preview.
 function repairGaps(bits,width,height,maxGap=1){
  dimensions(width,height,bits);if(!Number.isInteger(maxGap)||maxGap<0||maxGap>3)throw Error('Gap repair is limited to 0–3 pixels.');
  const repaired=bits.slice(),added=new Uint8Array(bits.length);if(!maxGap)return {mask:repaired,added};
  const at=(x,y)=>x>=0&&x<width&&y>=0&&y<height&&bits[y*width+x];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(at(x,y))for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
   if(!at(x-dx,y-dy)||at(x+dx,y+dy))continue;
   for(let gap=1;gap<=maxGap;gap++){
    const xx=x+(gap+1)*dx,yy=y+(gap+1)*dy;if(xx<0||xx>=width||yy<0||yy>=height)break;
    if(at(xx,yy)){if(at(xx+dx,yy+dy))for(let k=1;k<=gap;k++){const i=(y+k*dy)*width+x+k*dx;repaired[i]=1;added[i]=1;}break;}
   }
  }
  return {mask:repaired,added};
 }
 function component(bits,width,height,start,wanted=1){
  dimensions(width,height,bits);if(!Number.isInteger(start)||start<0||start>=bits.length||bits[start]!==wanted)return null;
  const mask=new Uint8Array(bits.length),queue=new Int32Array(bits.length);let head=0,tail=1,touchesEdge=false;queue[0]=start;mask[start]=1;
  while(head<tail){const i=queue[head++],x=i%width,y=Math.floor(i/width);if(!x||!y||x===width-1||y===height-1)touchesEdge=true;
   for(const n of [x?i-1:-1,x+1<width?i+1:-1,y?i-width:-1,y+1<height?i+width:-1])if(n>=0&&!mask[n]&&bits[n]===wanted){mask[n]=1;queue[tail++]=n;}
  }
  return {mask,area:tail,touchesEdge};
 }
 function fillRegion(barrier,width,height,start){
  const region=component(barrier,width,height,start,0);if(!region)throw Error('Click inside the enclosed region, away from the purple line.');
  if(region.touchesEdge)throw Error('This region leaks to the image edge. Draw a closed boundary, or cancel and paint the usable area manually.');
  const filled=region.mask.slice();
  // Include only the immediate perimeter face. Other enclosed islands remain separate.
  for(let i=0;i<filled.length;i++)if(region.mask[i]){const x=i%width,y=Math.floor(i/width);for(const n of [x?i-1:-1,x+1<width?i+1:-1,y?i-width:-1,y+1<height?i+width:-1])if(n>=0&&barrier[n])filled[n]=1;}
  return filled;
 }
 function paint(mask,width,height,a,b,radius,value){
  dimensions(width,height,mask);if(!Number.isFinite(radius)||radius<1||radius>50||![0,1].includes(value))throw Error('Invalid paint brush.');
  const length=Math.hypot(b.x-a.x,b.y-a.y),steps=Math.max(1,Math.ceil(length/Math.max(.5,radius/2)));
  for(let step=0;step<=steps;step++){const x=a.x+(b.x-a.x)*step/steps,y=a.y+(b.y-a.y)*step/steps;
   for(let yy=Math.max(0,Math.floor(y-radius));yy<=Math.min(height-1,Math.ceil(y+radius));yy++)for(let xx=Math.max(0,Math.floor(x-radius));xx<=Math.min(width-1,Math.ceil(x+radius));xx++)if(Math.hypot(xx+.5-x,yy+.5-y)<=radius)mask[yy*width+xx]=value;
  }
  return mask;
 }
 function traceLargest(mask,width,height){
  dimensions(width,height,mask);const edges=new Map();let edgeCount=0;
  function edge(x,y,xx,yy){const key=y*(width+1)+x,end=yy*(width+1)+xx;if(!edges.has(key))edges.set(key,[]);edges.get(key).push(end);if(++edgeCount>100000)throw Error('Boundary is too detailed for vertex editing. Use paint correction or draw a simpler boundary.');}
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(mask[y*width+x]){if(!y||!mask[(y-1)*width+x])edge(x,y,x+1,y);if(x===width-1||!mask[y*width+x+1])edge(x+1,y,x+1,y+1);if(y===height-1||!mask[(y+1)*width+x])edge(x+1,y+1,x,y+1);if(!x||!mask[y*width+x-1])edge(x,y+1,x,y);}
  let largest=[],largestArea=0;
  while(edges.size){const start=edges.keys().next().value;let key=start,points=[],steps=0;
   do{points.push({x:key%(width+1),y:Math.floor(key/(width+1))});const choices=edges.get(key);if(!choices?.length)throw Error('Boundary meets itself. Use paint correction or trace a simple polygon.');const end=choices.pop();if(!choices.length)edges.delete(key);key=end;if(++steps>100000)throw Error('Boundary tracing limit reached.');}while(key!==start);
   let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.y-b.x*a.y;}if(area>largestArea){largestArea=area;largest=points;}
  }
  if(largest.length<3)throw Error('No filled boundary to edit. Detect and accept a region, or draw a boundary first.');return largest;
 }
 function snapshot(){return copy(state);}
 function controls(){
  if(typeof st==='undefined')return;
  for(const id of ['detectOutline','detectSamples','sampleDeposit','sampleBackground','clearSamples','paintAdd','paintRemove'])if($(id))$(id).disabled=!st.img||locked;
  if($('editBoundary'))$('editBoundary').disabled=!st.baseMask||locked;
  if($('applyDetection'))$('applyDetection').disabled=!preview?.mask||!!boundary?.drag||!!stroke||locked;
  if($('cancelDetection'))$('cancelDetection').disabled=!(hasDraft()||['sample-deposit','sample-background','paint-add','paint-remove'].includes(st.mode));
 }
 function sync(){
  if(typeof document==='undefined')return;
  for(const key of ['colorTolerance','brightnessTolerance','gapRepair','brushSize','overlayOpacity'])if($(key))$(key).value=state[key];
  if($('overlayVisible'))$('overlayVisible').checked=state.overlayVisible;
  if($('sampleSummary'))$('sampleSummary').textContent=state.depositSamples.length+' deposit patches · '+state.backgroundSamples.length+' background patches. Samples use the median of a 5 × 5 pixel patch.';
  if(typeof st!=='undefined'){st.overlayVisible=state.overlayVisible;st.overlayOpacity=state.overlayOpacity/100;}
  controls();
 }
 function apply(value){validate(value);state=copy(value);preview=null;stroke=null;boundary=null;cursor=null;sync();}
 function reset(){apply(defaults);}
 function hasDraft(){return !!(preview||stroke||boundary);}
 function pixels(){return st.base.getContext('2d',{willReadFrequently:true}).getImageData(0,0,st.w,st.h).data;}
 function notice(text){if($('detectionPreviewStatus'))$('detectionPreviewStatus').textContent=text;}
 function cancel(){
  const active=hasDraft()||['paint-add','paint-remove','sample-deposit','sample-background','detection-region','boundary-vertices'].includes(st.mode),before=stroke?.before;stroke=null;preview=null;boundary=null;if(before)Editor.restore(before);if(active)st.mode='idle';notice(st.mask?'Accepted boundary retained. No detection preview pending.':'No accepted boundary. Detect an outline and select its interior, or draw a boundary.');draw();updateButtons();
 }
 function run(mode){
  if(!st.base||locked)return;cancel();Editor.cancel();const raw=classify(pixels(),st.w,st.h,state,Number($('threshold').value),mode==='outline');
  const repair=mode==='outline'?repairGaps(raw,st.w,st.h,state.gapRepair):{mask:raw,added:new Uint8Array(raw.length)};
  preview={kind:mode,raw,barrier:repair.mask,added:repair.added,mask:null};st.mode='detection-region';
  notice(mode==='outline'?'Preview: purple perimeter; amber pixels are proposed small-gap repairs. Click inside the intended enclosed region. Then inspect the green preview and click Accept preview. Nothing is accepted yet.':'Preview: sampled-color pixels. Click the intended connected region, then Accept preview.');status('Detection preview pending. Select the deposit interior, inspect the fill, then Accept preview.','warn');draw();updateButtons();
 }
 function accept(){
  if(!preview?.mask){status('Select a filled preview region before applying.','warn');return false;}
  Editor.checkpoint();st.baseMask=preview.mask.slice();st.legacyMask=false;st.poly=boundary?copy(boundary.vertices):[];preview=null;boundary=null;st.mode='idle';Editor.rebuild();notice('ACCEPTED: filled boundary. Exclusions retained.');status('Boundary accepted. Inspect and calibrate this image before calculating.');return true;
 }
 function startMode(mode){if(!st.img||locked)return;cancel();Editor.cancel();st.mode=mode;status(mode==='sample-deposit'?'Click a deposit-color patch. Add samples under different lighting.':'Click a background-color patch to exclude it from detection.');controls();}
 function sample(p,background=false){
  const key=background?'backgroundSamples':'depositSamples';if(state[key].length>=24)throw Error('Use at most 24 patches of each type. Clear samples to begin again.');
  Editor.checkpoint();state[key].push(patch(pixels(),st.w,st.h,p));sync();rigChanged();status('Color patch recorded. Choose Detect sampled color or Detect outline and fill to preview it.');draw();updateButtons();
 }
 function beginPaint(value){if(!st.img||locked)return;cancel();Editor.cancel();st.mode=value?'paint-add':'paint-remove';status('Drag to '+(value?'add':'remove')+' pixels. Undo reverses a complete stroke; exclusions remain protected.');controls();}
 function polygonMask(points){const mask=new Uint8Array(st.w*st.h);const minx=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x)))),maxx=Math.min(st.w-1,Math.ceil(Math.max(...points.map(p=>p.x)))),miny=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y)))),maxy=Math.min(st.h-1,Math.ceil(Math.max(...points.map(p=>p.y))));if((maxx-minx+1)*(maxy-miny+1)*points.length>50000000)throw Error('Boundary is too detailed for vertex editing at this resolution. Use paint correction or draw a simpler boundary.');for(let y=miny;y<=maxy;y++)for(let x=minx;x<=maxx;x++)if(Editor.contains(points,{x:x+.5,y:y+.5}))mask[y*st.w+x]=1;return mask;}
 function simplifyClosed(points){
  let far=1;for(let i=2;i<points.length;i++)if(Math.hypot(points[i].x-points[0].x,points[i].y-points[0].y)>Math.hypot(points[far].x-points[0].x,points[far].y-points[0].y))far=i;
  return Editor.simplify(points.slice(0,far+1),1).slice(0,-1).concat(Editor.simplify([...points.slice(far),points[0]],1).slice(0,-1));
 }
 function beginBoundary(){
  if(!st.baseMask||locked){status('Detect or draw a filled boundary first.','warn');return;}cancel();Editor.cancel();
  try{
   let vertices=st.poly.length?copy(st.poly):simplifyClosed(traceLargest(st.baseMask,st.w,st.h));
   if(vertices.length>512)throw Error('This boundary has over 512 vertices. Use paint correction or draw a simpler boundary.');Editor.validatePolygon(vertices);
   const original=polygonMask(vertices),base=st.baseMask.slice(),holes=new Uint8Array(base.length);for(let i=0;i<base.length;i++)holes[i]=original[i]&&!base[i]?1:0;
   boundary={vertices,original,base,holes,drag:null};preview={kind:'boundary',mask:base.slice(),added:new Uint8Array(base.length)};st.mode='boundary-vertices';
   notice('Drag boundary handles, then Apply or Cancel. Largest outer region selected; other regions, existing holes and exclusions stay intact. Raster tracing is simplified by at most 1 pixel.');draw();updateButtons();
  }catch(e){status(e.message,'warn');}
 }
 function updateBoundary(){
  Editor.validatePolygon(boundary.vertices);const next=polygonMask(boundary.vertices);for(let i=0;i<next.length;i++)next[i]=boundary.base[i]&&!boundary.original[i]||next[i]&&!boundary.holes[i]?1:0;preview.mask=next;
 }
 function click(e){
  if(!st.img||locked)return;if(ignoreClick){ignoreClick=false;return;}const p=getXY(e);try{
   if(st.mode==='sample-deposit'||st.mode==='sample-background')sample(p,st.mode==='sample-background');
   else if(st.mode==='detection-region'&&preview){preview.mask=null;const index=Math.floor(p.y)*st.w+Math.floor(p.x);preview.mask=preview.kind==='outline'?fillRegion(preview.barrier,st.w,st.h,index):component(preview.barrier,st.w,st.h,index)?.mask||null;if(!preview.mask)throw Error('That pixel is not in the sampled-color region. Select a colored region or adjust the samples.');notice('PREVIEW ONLY: green fill selected. Inspect it, then Accept preview; existing exclusions will be retained.');draw();}
  }catch(error){notice(error.message);status(error.message,'warn');draw();}
 }
 function down(e){
  if(!st.img||locked||e.button!==undefined&&e.button!==0)return;const p=getXY(e);
  if(['paint-add','paint-remove'].includes(st.mode)){
   stroke={before:Editor.capture(),last:p,value:st.mode==='paint-add'?1:0,pointer:e.pointerId};st.baseMask=st.baseMask?.slice()||new Uint8Array(st.w*st.h);st.poly=[];st.legacyMask=false;
   paint(st.baseMask,st.w,st.h,p,p,state.brushSize,stroke.value);Editor.rebuild();canvas.setPointerCapture?.(e.pointerId);e.preventDefault();
  }else if(st.mode==='boundary-vertices'&&boundary){
   const radius=Math.max(3,9*st.w/canvas.getBoundingClientRect().width),index=boundary.vertices.findIndex(v=>Math.hypot(p.x-v.x,p.y-v.y)<=radius);
   if(index>=0){boundary.drag={index,before:copy(boundary.vertices),pointer:e.pointerId};canvas.setPointerCapture?.(e.pointerId);e.preventDefault();}
  }
 }
 function move(e){
  if(!st.img)return;const p=getXY(e);cursor=p;
  if(stroke){paint(st.baseMask,st.w,st.h,stroke.last,p,state.brushSize,stroke.value);stroke.last=p;Editor.rebuild();}
  else if(boundary?.drag){boundary.vertices[boundary.drag.index]={x:Math.max(0,Math.min(st.w,p.x)),y:Math.max(0,Math.min(st.h,p.y))};try{updateBoundary();notice('Boundary edit preview. Apply accepts; Cancel retains the original.');}catch{notice('Boundary crosses itself. Correct the handle or release to restore this drag.');}draw();}
  else if(st.mode==='cal'||['paint-add','paint-remove'].includes(st.mode))draw();
 }
 function up(e){
  if(stroke){const before=stroke.before;stroke=null;Editor.checkpoint(before);ignoreClick=true;canvas.releasePointerCapture?.(e.pointerId);rigChanged();updateButtons();}
  else if(boundary?.drag){try{updateBoundary();}catch(error){boundary.vertices=boundary.drag.before;updateBoundary();status(error.message+' This drag was reverted.','warn');}boundary.drag=null;ignoreClick=true;canvas.releasePointerCapture?.(e.pointerId);draw();}
 }
 function maskOverlay(mask,rgba){if(!mask)return;const layer=document.createElement('canvas');layer.width=st.w;layer.height=st.h;const c=layer.getContext('2d'),im=c.createImageData(st.w,st.h);for(let i=0;i<mask.length;i++)if(mask[i])im.data.set(rgba,i*4);c.putImageData(im,0,0);ctx.drawImage(layer,0,0);}
 function overlay(){
  controls();
  if(!st.base)return;
  if(preview){if(preview.barrier)maskOverlay(preview.barrier,[225,91,255,190]);maskOverlay(preview.added,[255,183,50,230]);maskOverlay(preview.mask,[60,245,174,95]);}
  if(boundary){ctx.strokeStyle='#ffe090';ctx.fillStyle='#ffe090';ctx.lineWidth=2;ctx.beginPath();boundary.vertices.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.stroke();for(const p of boundary.vertices){ctx.beginPath();ctx.arc(p.x,p.y,Math.max(2,st.w/400),0,Math.PI*2);ctx.fill();}}
  if(!exporting&&cursor&&['paint-add','paint-remove'].includes(st.mode)){ctx.strokeStyle=st.mode==='paint-add'?'#a0ffba':'#ff9c99';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cursor.x,cursor.y,state.brushSize,0,Math.PI*2);ctx.stroke();}
  if(cursor&&st.mode==='cal'){
   ctx.strokeStyle='#fff4b0';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cursor.x-12,cursor.y);ctx.lineTo(cursor.x+12,cursor.y);ctx.moveTo(cursor.x,cursor.y-12);ctx.lineTo(cursor.x,cursor.y+12);ctx.stroke();
   const loupe=$('calibrationLoupe');if(loupe){loupe.hidden=false;loupe.width=160;loupe.height=160;const c=loupe.getContext('2d');c.imageSmoothingEnabled=false;c.clearRect(0,0,160,160);c.drawImage(st.base,cursor.x-20,cursor.y-20,40,40,0,0,160,160);c.strokeStyle='#ffe586';c.lineWidth=1;c.beginPath();c.moveTo(0,80);c.lineTo(160,80);c.moveTo(80,0);c.lineTo(80,160);c.stroke();}
  }else if($('calibrationLoupe'))$('calibrationLoupe').hidden=true;
 }
 function install(){
  const bind=(id,event,fn)=>{if($(id))$(id).addEventListener(event,fn);};
  for(const [id,fn] of Object.entries({detectOutline:()=>run('outline'),detectSamples:()=>run('samples'),sampleDeposit:()=>startMode('sample-deposit'),sampleBackground:()=>startMode('sample-background'),clearSamples:()=>{Editor.checkpoint();state.depositSamples=[];state.backgroundSamples=[];cancel();sync();rigChanged();},applyDetection:accept,cancelDetection:cancel,paintAdd:()=>beginPaint(1),paintRemove:()=>beginPaint(0),editBoundary:beginBoundary}))bind(id,'click',fn);
  for(const key of ['colorTolerance','brightnessTolerance','gapRepair','brushSize','overlayOpacity','overlayVisible'])bind(key,'change',()=>{
   const next=snapshot();next[key]=key==='overlayVisible'?$(key).checked:Number($(key).value);try{validate(next);Editor.checkpoint();const mode=preview?.kind;state=next;sync();rigChanged();if(mode==='outline'||mode==='samples')run(mode);else draw();updateButtons();}catch(e){sync();status(e.message,'warn');}
  });
  canvas.addEventListener('click',click);canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);
  canvas.addEventListener('keydown',e=>{
   const undo=(e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase());
   if((e.key==='Escape'||undo||e.key==='Backspace')&&hasDraft()){e.preventDefault();e.stopImmediatePropagation?.();cancel();}
   else if(e.key==='Enter'&&preview?.mask){e.preventDefault();e.stopImmediatePropagation?.();accept();}
  },true);
  // Existing actions look up Editor methods when invoked; cancel only transient
  // detection work before handing control to those established editor actions.
  for(const name of ['begin','cancel','undo','redo','resetBoundary','resetAnalysis']){
   const original=Editor[name];Editor[name]=(...args)=>{if(hasDraft()){cancel();if(['undo','redo'].includes(name))return;}const result=original(...args);if(name==='resetAnalysis')reset();return result;};
  }
  const oldDetect=detectPurple;detectPurple=(...args)=>{if(hasDraft())cancel();Editor.cancel();return oldDetect(...args);};
  rigDetectionPending=hasDraft;rigReplacementPreview=()=>!!preview;
  const oldButtons=updateButtons;updateButtons=()=>{oldButtons();controls();};
  const prior=rigImageInstalled;rigImageInstalled=()=>{prior();reset();};rigEditorCapture=snapshot;rigEditorRestore=value=>apply(value||defaults);rigDrawOverlay=overlay;sync();
 }
 if(typeof document!=='undefined'&&typeof st!=='undefined')install();
 function cleanCanvas(fn){exporting=true;try{draw();return fn();}finally{exporting=false;draw();}}
 return {defaults:()=>copy(defaults),validate,snapshot,apply,reset,hasDraft,cancel,run,accept,beginPaint,beginBoundary,patch,classify,colorMatches,repairGaps,component,fillRegion,paint,traceLargest,cleanCanvas};
})();
if(typeof module!=='undefined')module.exports=Detection;
