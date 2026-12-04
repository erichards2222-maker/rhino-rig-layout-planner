'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clone,image,meta,prepare,discard,wait}=require('./rig_harness.cjs');

const key=id=>'rig-recovery-v3-'+id;
const stored=(a,id='a'.repeat(64))=>JSON.parse(a.storage.get(key(id))).record;
async function pml(a,value){a.el('savedPml').value=value;await a.el('savedPml').fire('input');}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
function delayFirstReceipt(a,{fail=false}={}){
 const gate=deferred(),original=a.Rig.receipt;let started=0,completed=0;
 a.Rig.receipt=async(...args)=>{
  const order=++started;
  if(order===1){await gate.promise;if(fail){completed++;throw Error('Synthetic old receipt failure');}}
  const result=await original(...args);completed++;return result;
 };
 return {release:gate.resolve,get started(){return started;},get completed(){return completed;}};
}
function companion(){
 const records=new Map(),posts=[],state={folder:'synthetic',folderAvailable:true,scanComplete:true,discoveryComplete:true,images:[],currentPml:'7'};
 const c={records,posts,state,calls:0,onPost:null,onRead:null};
 c.network=async(url,options)=>{
  c.calls++;
  if(url==='/api/recovery'){
   const payload=JSON.parse(options.body);posts.push(payload);
   if(c.onPost)await c.onPost(payload);
   records.set(payload.id,clone(payload.project));return {ok:true,json:async()=>({saved:true})};
  }
  if(url.startsWith('/api/recovery?id=')){
   const id=decodeURIComponent(url.split('=')[1]),project=clone(records.get(id)||null);
   if(c.onRead)await c.onRead(id,project);
   return {ok:true,json:async()=>({project})};
  }
  return {ok:true,json:async()=>clone(state)};
 };
 return c;
}
async function connected(t,options={}){
 const c=companion(),a=load({...options,network:c.network});t.after(()=>a.close());await wait(()=>c.calls>=2);
 const id='a'.repeat(64);await a.App.acceptImage(image(),meta(),id);a.Detection.cancel();c.posts.length=0;return {a,c,id};
}

test('normal autosave timers retain PML9 when the earlier PML4 receipt finishes last',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);a.Metadata.setDefault('7');const delay=delayFirstReceipt(a);
 await pml(a,'4');await wait(()=>delay.started===1);
 await pml(a,'9');await wait(()=>a.storage.has(key('a'.repeat(64)))&&stored(a).pml==='9');
 delay.release();await wait(()=>delay.completed>=2);
 assert.equal(a.Metadata.snapshot().pml,'9');assert.equal(stored(a).pml,'9');
 assert.equal((await a.App.readRecovery(a.App.identity,null)).record.pml,'9');
 assert.equal(a.Metadata.currentPml,'7');assert.match(a.el('recoveryStatus').textContent,/Local recovery saved/);
});

test('an older explicit Save downloads its captured PML4 without relabeling it over a newer autosave9',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);a.Metadata.setDefault('7');await pml(a,'4');
 const delay=delayFirstReceipt(a),saving=a.App.save();await wait(()=>delay.started===1);
 await pml(a,'9');await wait(()=>stored(a).pml==='9');delay.release();
 const text=await saving,download=a.exports.at(-1);
 assert.equal(JSON.parse(text).record.pml,'4');assert.equal(JSON.parse(await download.blob.text()).record.pml,'4');
 assert.match(download.name,/PML-0?4__/);assert.equal(stored(a).pml,'9');
 assert.equal((await a.App.readRecovery(a.App.identity,null)).record.pml,'9');
 assert.equal(a.Metadata.snapshot().pml,'9');assert.equal(a.Metadata.currentPml,'7');assert.equal(a.App.dirty,true);
});

test('a newer explicit Save9 remains recovered after an earlier autosave4 finishes',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);await pml(a,'4');
 const delay=delayFirstReceipt(a),older=a.App.recover();await wait(()=>delay.started===1);
 await pml(a,'9');const text=await a.App.save();assert.equal(JSON.parse(text).record.pml,'9');
 delay.release();assert.equal(await older,false);assert.equal(stored(a).pml,'9');
 assert.equal((await a.App.readRecovery(a.App.identity,null)).record.pml,'9');assert.equal(a.App.dirty,false);
});

for(const storageDenied of [false,true])test('out-of-order receipts persist only the newest companion snapshot'+(storageDenied?' with browser storage denied':''),async t=>{
 const {a,c,id}=await connected(t,{storageDenied});await pml(a,'4');
 const delay=delayFirstReceipt(a),older=a.App.recover();await wait(()=>delay.started===1);
 await pml(a,'9');assert.equal(await a.App.recover(),true);delay.release();assert.equal(await older,false);
 assert.deepEqual(c.posts.map(x=>x.project.record.pml),['9']);assert.equal(c.records.get(id).record.pml,'9');
 assert.equal((await a.App.readRecovery(a.App.identity,id)).record.pml,'9');assert.equal(a.Metadata.currentPml,'7');
 if(!storageDenied)assert.equal(stored(a,id).pml,'9');
});

test('an explicit Save keeps its captured payload while newer companion recovery completes first',async t=>{
 const {a,c,id}=await connected(t);await pml(a,'4');
 const delay=delayFirstReceipt(a),saving=a.App.save();await wait(()=>delay.started===1);
 await pml(a,'9');await a.App.recover();delay.release();
 assert.equal(JSON.parse(await saving).record.pml,'4');assert.equal(JSON.parse(await a.exports.at(-1).blob.text()).record.pml,'4');
 assert.deepEqual(c.posts.map(x=>x.project.record.pml),['9']);assert.equal(c.records.get(id).record.pml,'9');
 assert.equal(stored(a,id).pml,'9');assert.equal((await a.App.readRecovery(a.App.identity,id)).record.pml,'9');
 assert.equal(a.Metadata.currentPml,'7');assert.equal(a.App.dirty,true);
});

test('companion requests already in flight finish before the newest write and stale queued writes are skipped',async t=>{
 const {a,c,id}=await connected(t),gate=deferred();
 c.onPost=async payload=>{if(payload.project.record.pml==='4')await gate.promise;};
 await pml(a,'4');const older=a.App.recover();await wait(()=>c.posts.length===1);
 await pml(a,'6');const middle=a.App.recover();await wait(()=>stored(a,id).pml==='6');
 await pml(a,'9');const newest=a.App.recover();await wait(()=>stored(a,id).pml==='9');
 assert.deepEqual(c.posts.map(x=>x.project.record.pml),['4']);gate.resolve();await Promise.all([older,middle,newest]);
 assert.deepEqual(c.posts.map(x=>x.project.record.pml),['4','9']);assert.equal(c.records.get(id).record.pml,'9');
 assert.equal(stored(a,id).pml,'9');assert.equal((await a.App.readRecovery(a.App.identity,id)).record.pml,'9');
 assert.match(a.el('recoveryStatus').textContent,/Local recovery saved/);
});

test('a delayed companion read cannot replace a newer local snapshot',async t=>{
 const {a,c,id}=await connected(t);await pml(a,'4');await a.App.recover();
 const gate=deferred();let reading=false;c.onRead=async()=>{reading=true;await gate.promise;};
 const reopening=a.App.readRecovery(a.App.identity,id);await wait(()=>reading);
 await pml(a,'9');await a.App.recover();gate.resolve();
 assert.equal((await reopening).record.pml,'9');assert.equal(stored(a,id).pml,'9');assert.equal(c.records.get(id).record.pml,'9');
});

test('switching and restarting retain the newest image record and saved journal association without changing Current PML',async t=>{
 const storage=new Map(),a=load({storage});t.after(()=>a.close());await prepare(a);a.Metadata.setDefault('7');
 const match={status:'Matched',reason:'Synthetic exact event',event:{id:'synthetic-event',system:'Synthetic System',body:'Synthetic Body',latitudeText:'12.123456789012340',longitudeText:'-45.123456789012340',captureTime:'2026-01-01T12:00:00Z'},candidates:[]};
 a.Metadata.journal(match);const idA=a.Metadata.snapshot().id;await pml(a,'4');
 const delay=delayFirstReceipt(a),older=a.App.recover();await wait(()=>delay.started===1);
 await pml(a,'9');await a.App.recover();
 await discard(a,a.App.acceptImage(image(),{...meta('b'),newCapture:true}));
 assert.equal(a.Metadata.snapshot().pml,'7');const idB=a.Metadata.snapshot().id;
 delay.release();assert.equal(await older,false);assert.equal(a.Metadata.snapshot().id,idB);assert.equal(a.Metadata.snapshot().pml,'7');
 await discard(a,a.App.acceptImage(image(),meta('a')));
 assert.equal(a.Metadata.snapshot().id,idA);assert.equal(a.Metadata.snapshot().pml,'9');assert.equal(a.Metadata.currentPml,'7');
 const b=load({storage});t.after(()=>b.close());
 await b.App.acceptImage(image(),{...meta(),journalMatch:{status:'No journal match',reason:'Synthetic unavailable source',event:null,candidates:[]}});
 assert.equal(b.Metadata.snapshot().id,idA);assert.equal(b.Metadata.snapshot().pml,'9');assert.equal(b.Metadata.currentPml,'7');
 assert.deepEqual(clone(b.Metadata.snapshot().journalMatch),match);assert.match(b.el('journalStatus').textContent,/Needs review/);
 assert.equal(b.Deposit.values(b.Metadata.snapshot()).latitude,'12.123456789012340');
});

test('a stale receipt failure does not replace a newer successful recovery status',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);await pml(a,'4');
 const delay=delayFirstReceipt(a,{fail:true}),older=a.App.recover();await wait(()=>delay.started===1);
 await pml(a,'9');await a.App.recover();delay.release();assert.equal(await older,false);
 assert.equal(stored(a).pml,'9');assert.match(a.el('recoveryStatus').textContent,/Local recovery saved/);
});

test('read-only serialization does not supersede a pending recovery and captured fields remain immutable',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);await pml(a,'4');
 const delay=delayFirstReceipt(a),saving=a.App.recover();await wait(()=>delay.started===1);
 const capture=a.App.captureProject();assert.equal(JSON.parse(await a.App.projectText(capture)).record.pml,'4');
 assert.equal(Object.isFrozen(capture.exportSnapshot.record),true);assert.equal(Object.isFrozen(capture.rig.settings),true);
 delay.release();assert.equal(await saving,true);assert.equal(stored(a).pml,'4');
});

test('restart retries newer browser recovery after a companion write failed',async t=>{
 const storage=new Map(),{a,c,id}=await connected(t,{storage});
 await pml(a,'4');await a.App.recover();
 c.onPost=async payload=>{if(payload.project.record.pml==='9')throw Error('Synthetic companion write failure');};
 await pml(a,'9');assert.equal(await a.App.recover(),false);assert.equal(stored(a,id).pml,'9');assert.equal(c.records.get(id).record.pml,'4');a.close();
 const b=load({storage,network:c.network});t.after(()=>b.close());await b.App.acceptImage(image(),meta(),id);
 assert.equal(b.Metadata.snapshot().pml,'9');assert.equal(b.Metadata.currentPml,'7');assert.equal(c.records.get(id).record.pml,'4');
 assert.ok(JSON.parse(storage.get(key(id))).recoveryOrder>c.records.get(id).recoveryOrder);
 assert.match(b.el('recoveryStatus').textContent,/Browser recovery saved; companion recovery unavailable/);
 c.onPost=null;b.Detection.cancel();assert.equal(await b.App.recover(),true);assert.equal(c.records.get(id).record.pml,'9');
 assert.equal(JSON.parse(storage.get(key(id))).recoveryOrder,c.records.get(id).recoveryOrder);
});

for(const obsoleteMarker of [false,true])test('restart accepts newer companion recovery over older browser data'+(obsoleteMarker?' despite an obsolete pending marker':''),async t=>{
 const storage=new Map(),{a,c,id}=await connected(t,{storage});await pml(a,'4');await a.App.recover();a.close();
 const newer=clone(c.records.get(id));newer.record.pml='9';newer.metadata.pml='9';newer.recoveryOrder++;c.records.set(id,newer);
 if(obsoleteMarker)storage.set(key(id)+'-pending-companion',await a.Rig.hash(new TextEncoder().encode(storage.get(key(id)))));
 const b=load({storage,network:c.network});t.after(()=>b.close());await b.App.acceptImage(image(),meta(),id);
 assert.equal(b.Metadata.snapshot().pml,'9');assert.equal(stored(b,id).pml,'9');assert.equal(b.Metadata.currentPml,'7');
});

test('an older companion acknowledgement cannot replace the newest browser recovery order',async t=>{
 const storage=new Map(),{a,c,id}=await connected(t,{storage}),gate=deferred();
 c.onPost=async payload=>{if(payload.project.record.pml==='4')await gate.promise;if(payload.project.record.pml==='9')throw Error('Synthetic newer write failure');};
 await pml(a,'4');const older=a.App.recover();await wait(()=>c.posts.length===1);
 await pml(a,'9');const newer=a.App.recover();await wait(()=>stored(a,id).pml==='9');gate.resolve();await Promise.all([older,newer]);
 assert.equal(c.records.get(id).record.pml,'4');a.close();
 const b=load({storage,network:c.network});t.after(()=>b.close());await b.App.acceptImage(image(),meta(),id);
 assert.equal(b.Metadata.snapshot().pml,'9');assert.ok(JSON.parse(storage.get(key(id))).recoveryOrder>c.records.get(id).recoveryOrder);
});

test('restart retains companion9 after browser4 was saved during an outage and later browser writes fail',async t=>{
 const storage=new Map(),{a,c,id}=await connected(t,{storage});
 c.onPost=async()=>{throw Error('Synthetic unavailable companion');};await pml(a,'4');assert.equal(await a.App.recover(),false);
 const old=JSON.parse(storage.get(key(id)));storage.set(key(id)+'-pending-companion',await a.Rig.hash(new TextEncoder().encode(storage.get(key(id)))));
 c.onPost=null;a.context.localStorage.setItem=()=>{throw Error('Synthetic write-disabled browser storage');};
 await pml(a,'9');assert.equal(await a.App.recover(),true);assert.equal(stored(a,id).pml,'4');assert.equal(c.records.get(id).record.pml,'9');
 assert.ok(c.records.get(id).recoveryOrder>old.recoveryOrder);a.close();
 const b=load({storage,network:c.network});t.after(()=>b.close());await b.App.acceptImage(image(),meta(),id);
 assert.equal(b.Metadata.snapshot().pml,'9');assert.equal(stored(b,id).pml,'9');assert.equal(c.records.get(id).record.pml,'9');assert.equal(b.Metadata.currentPml,'7');
});

test('recovery orders survive clock rollback and newer companion data outranks an older memory cache',async t=>{
 const {a,c,id}=await connected(t);await pml(a,'4');await a.App.recover();
 const newer=clone(c.records.get(id));newer.record.pml='9';newer.metadata.pml='9';newer.recoveryOrder+=5000;c.records.set(id,newer);
 a.context.Date={now:()=>1};assert.equal((await a.App.readRecovery(a.App.identity,id)).record.pml,'9');
 await pml(a,'8');await a.App.recover();assert.ok(c.records.get(id).recoveryOrder>newer.recoveryOrder);
 const first=a.App.captureProject(),second=a.App.captureProject();assert.ok(second.recoveryOrder>first.recoveryOrder);
});

test('equal positive recovery orders allow identical data with reordered keys and reject conflicting records',async t=>{
 const {a,c,id}=await connected(t);await pml(a,'4');await a.App.recover();const identity=clone(a.App.identity);
 const reordered=Object.fromEntries(Object.entries(c.records.get(id)).reverse());c.records.set(id,reordered);
 assert.equal((await a.App.readRecovery(identity,id)).record.pml,'4');
 const conflicting=clone(reordered);conflicting.record.pml='9';conflicting.metadata.pml='9';c.records.set(id,conflicting);
 await assert.rejects(a.App.readRecovery(identity,id),/same order but different contents/);
 assert.equal(a.Metadata.snapshot().pml,'4');assert.deepEqual(clone(a.App.identity),identity);
});

test('legacy recovery without order retains companion preference and is upgraded when reopened',async t=>{
 const storage=new Map(),{a,c,id}=await connected(t,{storage});await pml(a,'4');await a.App.recover();a.close();
 const browser=JSON.parse(storage.get(key(id)));delete browser.recoveryOrder;storage.set(key(id),JSON.stringify(browser));
 const remote=clone(browser);remote.record.pml='9';remote.metadata.pml='9';c.records.set(id,remote);
 const b=load({storage,network:c.network});t.after(()=>b.close());await b.App.acceptImage(image(),meta(),id);
 assert.equal(b.Metadata.snapshot().pml,'9');assert.ok(c.records.get(id).recoveryOrder>0);
});

test('recovery ordering is optional and strictly validated while portable projects and v2 migration retain their shape',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);const portable=await a.App.projectText(),p=JSON.parse(portable);
 await a.App.recover();assert.equal(await a.App.projectText(),portable);assert.equal(Object.hasOwn(p,'recoveryOrder'),false);
 assert.ok(JSON.parse(a.storage.get(key('a'.repeat(64)))).recoveryOrder>0);
 for(const order of [0,1,Date.now(),Number.MAX_SAFE_INTEGER])assert.equal(a.Rig.parse(JSON.stringify({...p,recoveryOrder:order})).recoveryOrder,order);
 for(const order of [null,false,true,'1',-1,0.5,Number.MAX_SAFE_INTEGER+1,Infinity])assert.throws(()=>a.Rig.parse(JSON.stringify({...p,recoveryOrder:order})),/Invalid recovery snapshot order/);
 const v2={...p,version:2};delete v2.record;delete v2.metadata;delete v2.detection;
 const migrated=a.Rig.parse(JSON.stringify(v2));assert.equal(migrated.version,3);assert.equal(Object.hasOwn(migrated,'recoveryOrder'),false);assert.deepEqual(clone(migrated.rig),p.rig);assert.equal(migrated.record.pml,null);
});

test('opening an explicitly selected recovery project seeds the next capture order without changing portable exports',async t=>{
 const a=load();t.after(()=>a.close());await prepare(a);const p=JSON.parse(await a.App.projectText());p.recoveryOrder=Date.now()+5000;
 const b=load();t.after(()=>b.close());b.context.Date={now:()=>1};await b.App.openText(JSON.stringify(p));
 assert.ok(b.App.captureProject().recoveryOrder>p.recoveryOrder);assert.equal(Object.hasOwn(JSON.parse(await b.App.projectText()),'recoveryOrder'),false);
});
