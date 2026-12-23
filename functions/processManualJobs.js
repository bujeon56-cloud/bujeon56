import { collection, doc, getDoc, getDocs, query, runTransaction, updateDoc, where } from 'firebase/firestore/lite';
import webPush from 'web-push';
import { manualRecipients, manualTTL } from './manualPush.js';

export async function removeExpiredDevice(db, device) {
  const ref=doc(db,'reminderDevices',device.id);
  await runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if (!current || current.endpoint !== device.endpoint || current.uid !== device.uid) return;
    tx.delete(ref);
    tx.delete(doc(db,'pushRegistrationStatus',device.id));
  });
}

export async function processManualJobs(db) {
  const rows = async q => (await getDocs(q)).docs.map(d=>({...d.data(),id:d.id}));
  const pending = await getDocs(query(collection(db,'manualPushJobs'),where('status','==','pending')));
  if (pending.empty) return;
  const years = await rows(query(collection(db,'years'),where('isCurrent','==',true)));
  if (years.length !== 1) throw new Error('Active year missing');
  const year = years[0].id;
  const groups = await rows(query(collection(db,'groups'),where('year','==',year)));
  const devices = await rows(collection(db,'reminderDevices'));
  for (const {ref} of pending.docs) {
    const job = await runTransaction(db,async tx=>{
      const data = (await tx.get(ref)).data();
      if (data?.status !== 'pending') return null;
      const valid = data.year===year && manualTTL(data.createdAt.toMillis(),new Date())>0;
      tx.update(ref,{status:valid?'sending':'expired'});
      return valid ? data : null;
    });
    if (!job) continue;
    const {recipients,missing} = manualRecipients(job,groups,devices);
    const payload = JSON.stringify({title:job.title,body:job.body});
    let accepted=0, failed=0;
    for (const device of recipients) {
      const current = (await getDoc(doc(db,'reminderDevices',device.id))).data();
      if (current?.device !== device.device || current?.uid !== device.uid) { failed++; continue; }
      const TTL=manualTTL(job.createdAt.toMillis(),new Date());
      if (!TTL) { failed++; continue; }
      try {
        await webPush.sendNotification({endpoint:device.endpoint,keys:device.keys},payload,{TTL,timeout:10000});
        accepted++;
      } catch(error) {
        failed++;
        if ([404,410].includes(error.statusCode)) {
          await removeExpiredDevice(db,device).catch(()=>{});
        }
      }
    }
    await updateDoc(ref,{status:'done',accepted,failed,missing});
    console.log({accepted,failed,missing});
  }
}
