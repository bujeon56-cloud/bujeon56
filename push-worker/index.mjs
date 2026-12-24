import {buildPushPayload} from '@block65/webcrypto-web-push';
import {manualRecipients,manualTTL} from '../functions/manualPush.js';
import {reminderWindow,runReminders} from '../functions/reminders.js';
import {database,sender} from './db.mjs';

const site='https://bujeon56.bujeon56.workers.dev';
const origins=new Set([site,'https://bujeon56-cloud.github.io']);
function prepare(env,device,data,ttl) {
  return buildPushPayload({data,options:{ttl,urgency:'high'}},device,{
    subject:site+'/',publicKey:env.PUSH_VAPID_PUBLIC_KEY,privateKey:env.PUSH_VAPID_PRIVATE_KEY
  });
}
export async function deliver(env,device,data,ttl,transport=fetch) {
  if(ttl<=0) return false;
  const payload=await prepare(env,device,data,ttl);
  // Workerd rejects redirect: 'error' at this compatibility date. Never follow a push redirect.
  const response=await transport(device.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(8000)});
  await response.body?.cancel().catch(()=>{});
  if(!response.ok) throw Object.assign(Error('push provider'),{statusCode:response.status});
  return true;
}
async function targets(db,year) {
  return Promise.all([db.list('groups','year',year),db.list('reminderDevices')]);
}
export async function manual(db,job,send) {
  if(job.status!=='pending') return job.status;
  const ttl=()=>manualTTL(Date.parse(job.createdAt),new Date());
  const years=await db.list('years','isCurrent',true);
  if(years.length!==1 || years[0].id!==job.year || !ttl()){
    return (await db.update(job,{status:'expired'})).status;
  }
  const [groups,devices]=await targets(db,job.year);
  const {recipients,missing}=manualRecipients(job,groups,devices);
  // The updateTime precondition also protects against cancellation and a concurrent GitHub runner.
  const claimed=await db.update(job,{status:'sending'});
  let accepted=0,failed=0;
  for(let i=0;i<recipients.length;i+=5){
    await Promise.all(recipients.slice(i,i+5).map(async device=>{
      try {
        if(await send(device,{title:job.title,body:job.body},ttl())) accepted++;
        else failed++;
      } catch(error){
        failed++;
        if([404,410].includes(error.statusCode)) await db.expired(device).catch(()=>{});
      }
    }));
  }
  return (await db.update(claimed,{status:'done',accepted,failed,missing})).status;
}
export default {
  async fetch(request,env,ctx) {
    const origin=request.headers.get('Origin');
    if(!origins.has(origin)) return new Response(null,{status:403});
    const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'POST',
      'Access-Control-Allow-Headers':'Authorization','Cache-Control':'no-store'};
    const reply=status=>new Response(null,{status,headers});
    if(request.method==='OPTIONS') return reply(204);
    const id=new URL(request.url).pathname.match(/^\/jobs\/([a-zA-Z0-9]{20})$/)?.[1];
    const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
    if(!id || !token || request.method!=='POST') return reply(400);
    try {
      // Firestore rules grant job reads only to admins and senders.
      const job=await database(token).job(id);
      if(new URL(request.url).search==='?check'){
        const db=await sender(env);
        const [groups,devices]=await targets(db,job.year);
        const {recipients}=manualRecipients(job,groups,devices);
        if(!recipients.length) return reply(422);
        await prepare(env,recipients[0],{title:'check',body:'check'},60);
        return reply(204);
      }
      if(job.status!=='pending') return reply(job.status==='expired'?409:204);
      const task=sender(env).then(db=>manual(db,job,(...args)=>deliver(env,...args)));
      ctx.waitUntil(task.catch(()=>console.error('manual push processing failed')));
      const status=await task;
      return reply(status==='done'?204:409);
    } catch(error) {
      return reply([401,403,404,409].includes(error.status)?error.status:503);
    }
  },
  async scheduled(event,env) {
    const schedule=event.cron.replace(/SUN$/i,'0');
    const current=()=>reminderWindow(new Date(),schedule);
    const slot=current();
    if(!slot) return;
    const db=await sender(env);
    const [groups,devices]=await targets(db,slot.year);
    const result=await runReminders(slot,groups,devices,{
      claim:data=>current()?db.claim(data):false,
      send:(device,data)=>current()?deliver(env,device,data,Math.max(1,59-new Date().getUTCSeconds())):false,
      expired:device=>db.expired(device)
    });
    console.log(result);
  }
};
