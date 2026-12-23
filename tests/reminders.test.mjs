import {test} from 'node:test';
import assert from 'node:assert/strict';
import { reminderWindow, runReminders } from '../functions/reminders.js';

const first = '0 2 * * 0', second = '0 4 * * 0';
const at = (time, schedule=first) => reminderWindow(new Date('2027-01-03T'+time+':00+09:00'),schedule);
test('Sunday Korean time slots exclude early, late and wrong-service executions',()=>{
  assert.equal(at('10:59'),null);
  assert.equal(at('11:00').departmentId,'part1');
  assert.equal(at('11:59').date,'2027-01-03');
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
  for(const slot of [at('11:00'),at('11:05'),at('13:00',second)]) await runReminders(slot,groups,devices,ops);
  assert.deepEqual(sent,[['a','소년부 1부 출석부 안내'],['b','소년부 2부 출석부 안내']]);
});
