import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{manual} from './index.mjs';
import {database} from './db.mjs';

function fixture(){
  const device={id:'a',uid:'t',endpoint:'https://fcm.googleapis.com/a'};
  const db={
    list:async name=>({
      years:[{id:'2027'}],groups:[{id:'a',year:'2027',departmentId:'part2',teacherId:'t'}],
      reminderDevices:[device]
    })[name],
    update:async(job,data)=>{
      assert.equal(db.current.version,job.version);
      return db.current={...job,...data,version:job.version+1};
    }
  };
  db.current={status:'pending',year:'2027',version:1,createdAt:new Date().toISOString(),
    targets:[{id:'a',teacherId:'t'},{id:'b',teacherId:'u'}],title:'Title',body:'Body'};
  return db;
}
test('only one concurrent caller claims the saved request',async()=>{
  const db=fixture();
  let count=0;
  const send=async(d,data,ttl)=>{
    assert.equal(d.id,'a');
    assert.equal(data.title,'Title');
    assert.ok(ttl>0);
    count++;
    return true;
  };
  const results=await Promise.allSettled([manual(db,db.current,send),manual(db,db.current,send)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(await manual(db,db.current,send),'done');
  assert.equal(count,1);
  assert.equal(db.current.accepted,1);
  assert.equal(db.current.missing,1);
});
test('stale requests never send',async()=>{
  for(const changes of [{year:'2026'},{createdAt:new Date(0).toISOString()}]){
    const db=fixture();
    assert.equal(await manual(db,{...db.current,...changes},assert.fail),'expired');
  }
});
test('invalid subscription is removed and failure counted',async()=>{
  const db=fixture();
  let expired;
  db.expired=async d=>{expired=d.id};
  await manual(db,db.current,async()=>{throw {statusCode:410}});
  assert.equal(expired,'a');
  assert.equal(db.current.failed,1);
});
test('no access without allowed origin and authorization',async()=>{
  for(const origin of ['https://invalid.example','https://bujeon56.bujeon56.workers.dev']){
    const response=await worker.fetch(new Request('https://test.example/jobs/'+'a'.repeat(20),{method:'POST',headers:{origin}}));
    assert.ok([400,403].includes(response.status));
  }
});
test('status writes include version preconditions and only changed fields',async t=>{
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const [w]=JSON.parse(options.body).writes;
    assert.deepEqual(w.currentDocument,{updateTime:'before'});
    assert.deepEqual(w.updateMask.fieldPaths,['status','accepted']);
    assert.deepEqual(w.update.fields.accepted,{integerValue:'1'});
    return Response.json({writeResults:[{updateTime:'after'}]});
  });
  const result=await database('fake').update({version:'before',namePath:'job'},{status:'done',accepted:1});
  assert.equal(result.version,'after');
});

import {deliver} from './index.mjs';
async function probe(){
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const key=await crypto.subtle.exportKey('jwk',pair.privateKey);
  const publicKey=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const env={PUSH_VAPID_PUBLIC_KEY:publicKey,PUSH_VAPID_PRIVATE_KEY:key.d};
  const device={endpoint:'https://fcm.googleapis.com/test',keys:{p256dh:publicKey,auth:'AAAAAAAAAAAAAAAAAAAAAA'}};
  const results=[];
  for(const status of [201,302,410]){
    try{
      const sent=await deliver(env,device,{title:'test',body:'check'},60,async(url,init)=>{
        const req=new Request(url,init);
        if(req.redirect!=='manual'||req.method!=='POST'||!req.headers.has('authorization')) throw Error('incorrect request');
        return new Response(null,{status});
      });
      results.push(sent);
    }catch(e){results.push(e.statusCode||e.message)}
  }
  return results;
}

test('worker sends a signed POST and rejects redirects and expired endpoints',async()=>{
  assert.deepEqual(await probe(),[true,302,410]);
});
