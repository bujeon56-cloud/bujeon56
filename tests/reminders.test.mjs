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
  const devices=groups.map(({teacherId:uid})=>({uid,id:uid,endpoint:'https://fcm.googleapis.com/test'}));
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
  const devices=[{id:'d',uid:'t',endpoint:'https://fcm.googleapis.com/test'}];
  const checked=[];
  const result=await runReminders(at('11:00'),groups,devices,{
    claim:async ({groupId})=>{checked.push(groupId);return groupId==='pending';},
    send:async()=>true
  });
  assert.deepEqual(checked,['submitted','pending']);
  assert.deepEqual(result,{accepted:1,skipped:1,failed:0});
});

import {manualRecipients,manualTTL} from '../functions/manualPush.js';

test('Sunday manual requests expire at midnight KST or after one hour',()=>{
  const start=Date.parse('2027-01-03T00:00:00+09:00');
  const end=start+86400000;
  assert.equal(manualTTL(start-1000,new Date(start-1000)),0);
  assert.equal(manualTTL(start,new Date(start)),3600);
  assert.equal(manualTTL(start,new Date(start+3600000)),0);
  assert.equal(manualTTL(end-30000,new Date(end-20000)),20);
  assert.equal(manualTTL(end-30000,new Date(end)),0);
});

test('manual push checks both departments and skips stale assignments, other years and duplicate devices',()=>{
  const groups=['a','a','b','c','d','e'].map((teacherId,i)=>({teacherId,id:String(i),departmentId:i<2?'part1':'part2',year:i===4?'2026':'2027'}));
  const targets=groups.slice(0,5).map(({id,teacherId})=>({id,teacherId:id==='3'?'old':teacherId}));
  const devices=groups.map(({teacherId:uid})=>({uid,endpoint:'https://fcm.googleapis.com/'+uid}));
  const {recipients,missing}=manualRecipients({year:'2027',targets},groups,devices);
  assert.deepEqual(recipients.map(d=>d.uid),['a','b']);
  assert.equal(missing,2);
});
