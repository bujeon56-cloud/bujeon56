import {test} from 'node:test';
import assert from 'node:assert/strict';
import { reminderDelay, reminderWindow, runReminders } from '../functions/reminders.js';

const first = '0 2 * * 0', second = '0 4 * * 0';
const at = (time, schedule=first) => reminderWindow(new Date('2027-01-03T'+time+':00+09:00'),schedule);
test('Sunday Korean time slots exclude early, late and wrong-service executions',()=>{
  assert.equal(at('10:59'),null);
  assert.equal(at('11:00').departmentId,'part1');
  assert.equal(at('11:01'),null);
  assert.equal(at('11:59'),null);
  assert.equal(at('13:01',second),null);
  assert.equal(at('12:00'),null);
  assert.equal(at('13:00'),null);
  assert.equal(at('13:00',second).departmentId,'part2');
  assert.equal(at('14:00',second),null);
  assert.equal(reminderWindow(new Date('2027-01-04T11:00:00+09:00'),first),null);
});

test('only eligible devices from the selected department and year receive a generic reminder',async()=>{
  const groups=['a','b','c','d'].map((teacherId,i)=>({teacherId,id:'group'+i,departmentId:i===1?'part2':'part1',year:i===2?'2026':'2027'}));
  const devices=groups.map(({teacherId:uid,id})=>({uid,id,device:uid,endpoint:'https://fcm.googleapis.com/test'}));
  devices.push({uid:'a',id:'untrusted',endpoint:'https://example.com'});
  const sent=[],claims=new Set();
  const ops={
    claim:async data=>{
      if(data.device==='d'||claims.has(data.device))return false;
      claims.add(data.device);
      return true;
    },
    send:async(device,payload)=>sent.push([device.uid,JSON.parse(payload).title]),
  };
  for(const slot of [at('11:00'),at('11:00'),at('13:00',second)]) await runReminders(slot,groups,devices,ops);
  assert.deepEqual(sent,[['a','소년부 1부 출석부 안내'],['b','소년부 2부 출석부 안내']]);
});

test('early runners wait until the scheduled Sunday minute only',()=>{
  for (const [schedule,hour] of [['45 1 * * 0',11],['45 3 * * 0',13]]) {
    const start = Date.parse('2027-01-03T'+hour+':00:00+09:00');
    assert.equal(reminderDelay(new Date(start-900000),schedule),900000);
    assert.equal(reminderWindow(new Date(start-1),schedule),null);
    assert.ok(reminderWindow(new Date(start+59999),schedule));
    assert.equal(reminderWindow(new Date(start+60000),schedule),null);
    for(let day=1;day<=6;day++) assert.equal(reminderDelay(new Date(start+day*86400000),schedule),null);
  }
});

test('each assigned group is checked separately even for a shared teacher',async()=>{
  const groups=['submitted','pending'].map(id=>({id,teacherId:'t',year:'2027',departmentId:'part1'}));
  const devices=groups.map(g=>({id:g.id,device:'d',uid:'t',endpoint:'https://fcm.googleapis.com/test'}));
  const checked=[];
  const result=await runReminders(at('11:00'),groups,devices,{
    claim:async ({groupId})=>{checked.push(groupId);return groupId==='pending';},
    send:async()=>true
  });
  assert.deepEqual(checked,['submitted','pending']);
  assert.deepEqual(result,{accepted:1,skipped:1,failed:0});
});

import {manualRecipients,manualTTL} from '../functions/manualPush.js';

test('manual requests work every day and expire after one hour even across midnight',()=>{
  for(let day=3;day<=9;day++){
    const start=Date.parse('2027-01-0'+day+'T23:59:30+09:00');
    assert.equal(manualTTL(start,new Date(start-1)),0);
    assert.equal(manualTTL(start,new Date(start)),3600);
    assert.equal(manualTTL(start,new Date(start+30000)),3570);
    assert.equal(manualTTL(start,new Date(start+3600000)),0);
  }
});

test('manual push checks both departments and skips stale assignments, other years and duplicate devices',()=>{
  const groups=['a','a','b','c','d','e'].map((teacherId,i)=>({teacherId,id:String(i),departmentId:i<2?'part1':'part2',year:i===4?'2026':'2027'}));
  const targets=groups.slice(0,5).map(({id,teacherId})=>({id,teacherId:id==='3'?'old':teacherId}));
  const devices=groups.map(({teacherId:uid,id})=>({uid,id,endpoint:'https://fcm.googleapis.com/'+uid}));
  const {recipients,missing}=manualRecipients({year:'2027',targets},groups,devices);
  assert.deepEqual(recipients.map(d=>d.uid),['a','b']);
  assert.equal(missing,2);
});

import { readFile } from 'node:fs/promises';

async function pushClient(failure) {
  const source=(await readFile('src/api/pushNotifications.js','utf8'))
    .replace(/^import .*$/m,'').replaceAll('export ','')
    .replaceAll('import.meta.env','env');
  const writes=[], storage=new Map();
  let subscription=null, registered=false;
  const manager={
    getSubscription:async()=>subscription,
    subscribe:async options=>{
      if(failure==='stalled') return new Promise(()=>{});
      assert.equal(options.applicationServerKey.byteLength,65);
      assert.equal(options.applicationServerKey[0],4);
      if(failure==='browser') throw new DOMException('blocked','NotAllowedError');
      subscription={options,endpoint:'https://fcm.googleapis.com/test',
        getKey:name=>new Uint8Array(name==='auth'?16:65).fill(255).buffer,
        unsubscribe:async()=>{subscription=null;return true;}};
      return subscription;
    }
  };
  const worker={active:true,scope:'https://example.org/',pushManager:manager};
  const serviceWorker={getRegistration:async()=>registered?worker:null,
    register:async()=>{registered=true;},ready:Promise.resolve(worker)};
  const mocks={env:{BASE_URL:'/'},location:{origin:'https://example.org'},
    setTimeout:(fn,ms)=>setTimeout(fn,failure==='stalled'?10:ms),
    window:{isSecureContext:true,PushManager:{},Notification:{}},Notification:{permission:'granted'},
    navigator:{serviceWorker},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    getDocFromServer:async()=>({data:()=>writes.at(-1)?.data}),auth:{currentUser:{uid:'teacher'}},db:{},doc:(_,collection,id)=>({collection,id}),
    writeBatch:()=>({set:(ref,data)=>writes.push({ref,data}),commit:async()=>{
      if(failure==='db')throw Object.assign(new Error(),{name:'FirebaseError',code:'permission-denied'});
    }})};
  if (failure==='permission-pending') {
    mocks.Notification.permission='default';
    mocks.Notification.requestPermission=()=>{
      setTimeout(()=>{mocks.Notification.permission='granted';},10);
      return new Promise(()=>{});
    };
  }
  if (failure==='permission-restored' || failure==='permission-denied') {
    mocks.Notification.permission='denied';
    mocks.Notification.requestPermission=async()=>{
      if (failure==='permission-restored') mocks.Notification.permission='granted';
      return mocks.Notification.permission;
    };
  }
  const api=new Function(...Object.keys(mocks),source+';return {enablePush,getPushSubscription};')(...Object.values(mocks));
  return {...api,writes,current:()=>subscription,enablePush:progress=>api.enablePush(progress,'groupA'),getPushSubscription:()=>api.getPushSubscription('groupA')};
}

test('push enrollment waits for worker, normalizes keys and reuses an owned subscription',async()=>{
  const api=await pushClient();
  await api.enablePush();
  const [device,status]=api.writes;
  assert.equal(device.ref.id,status.ref.id);
  assert.match(device.data.keys.auth,/^[A-Za-z0-9_-]{22}$/);
  assert.match(device.data.keys.p256dh,/^[A-Za-z0-9_-]{87}$/);
  const first=await api.getPushSubscription();
  assert.ok(first);
  await api.enablePush();
  assert.equal(api.current(),first);
});

test('push enrollment reports distinct browser and database errors without leaving a failed subscription',async()=>{
  for(const [failure,code] of [['browser',/NotAllowedError/],['db',/permission-denied/]]) {
    const api=await pushClient(failure);
    await assert.rejects(api.enablePush(),code);
    assert.equal(api.current(),null);
  }
});

test('a stalled browser subscription releases the toggle with a stage-specific timeout',async()=>{
  const api=await pushClient('stalled');
  await assert.rejects(api.enablePush(),/브라우저 푸시 구독 응답/);
  assert.equal(api.writes.length,0);
});

test('installed app continues if Android permission changes without resolving the prompt',async()=>{
  const api=await pushClient('permission-pending');
  const stages=[];
  await api.enablePush(stage=>stages.push(stage));
  assert.equal(stages.at(-1),'Firebase 기기 등록');
  assert.equal(api.writes.length,2);
});

test('explicit retry rechecks a previously denied permission and respects continued denial',async()=>{
  const restored=await pushClient('permission-restored');
  await restored.enablePush();
  assert.ok(await restored.getPushSubscription());
  const denied=await pushClient('permission-denied');
  await assert.rejects(denied.enablePush(),{code:'push/denied'});
  assert.equal(denied.writes.length,0);
  assert.equal(denied.current(),null);
});

test('remote push diagnostics store only time and display result',async()=>{
  const source=await readFile('public/push-worker.js','utf8');
  for(const result of ['accepted','failed','invalid']){
    let handler, pending, record, calls=0;
    const registration={scope:'https://example.org/app/',async showNotification(title,options){
      calls++;
      if(result==='failed') throw new DOMException('blocked','NotAllowedError');
      if(options.icon) throw Error('icon unavailable');
    }};
    new Function('self','caches',source)({
      registration,addEventListener(name,fn){if(name==='push') handler=fn;}
    },{async open(){return {async put(key,res){
      assert.equal(key,registration.scope+'last-push');
      record=await res.json();
    }}}});
    const start=Date.now();
    handler({data:{json:()=>result==='invalid'?{}:{title:'private',body:'content'}},waitUntil(p){pending=p;}});
    if(result==='failed') await assert.rejects(pending,{name:'NotAllowedError'});
    else await pending;
    assert.equal(calls,{accepted:2,failed:1,invalid:0}[result]);
    assert.ok(record.receivedAt>=start && record.receivedAt<=Date.now());
    assert.deepEqual(record,{receivedAt:record.receivedAt,result});
  }
});
