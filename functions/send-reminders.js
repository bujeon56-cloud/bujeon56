import { processManualJobs, removeExpiredDevice } from './processManualJobs.js';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, getDocs, getFirestore, limit, query, runTransaction, where } from 'firebase/firestore/lite';
import webPush from 'web-push';
import { setTimeout as wait } from 'node:timers/promises';
import { reminderDelay, reminderWindow, runReminders } from './reminders.js';

let stage = '설정 확인';
async function main() {
  const env = process.env;
  const manual = env.PUSH_MODE === 'manual';
  const delay = manual ? 0 : reminderDelay(new Date(), env.REMINDER_SCHEDULE);
  if (delay === null) return;
  if (delay) await wait(delay);
  const window = reminderWindow(new Date(), env.REMINDER_SCHEDULE);
  if (!manual && !window) return;
  const missing = ['FIREBASE_WEB_API_KEY','PUSH_VAPID_SUBJECT','PUSH_VAPID_PUBLIC_KEY','PUSH_VAPID_PRIVATE_KEY','REMINDER_EMAIL','REMINDER_PASSWORD'].filter(key=>!env[key]?.trim());
  if (missing.length) {
    console.error('::error::설정 누락 ' + missing.join(', '));
    process.exitCode=1;
    return;
  }
  const app = initializeApp({projectId: 'bujeon56-356f9', apiKey: env.FIREBASE_WEB_API_KEY});
  try {
    stage = 'VAPID 설정';
    webPush.setVapidDetails(env.PUSH_VAPID_SUBJECT.trim(), env.PUSH_VAPID_PUBLIC_KEY.trim(), env.PUSH_VAPID_PRIVATE_KEY.trim());
    stage = '발송 계정 로그인';
    await signInWithEmailAndPassword(getAuth(app), env.REMINDER_EMAIL, env.REMINDER_PASSWORD);
    const db = getFirestore(app);
    if (manual && env.CHECK_ONLY === 'true') {
      for (const name of ['manualPushJobs','reminderDevices','groups','years']) {
        stage = name + ' 조회';
        await getDocs(query(collection(db,name),limit(1)));
      }
      console.log('관리자 발송 설정과 조회 권한 확인 완료. 알림을 발송하지 않았습니다.');
      return;
    }
    stage = '발송 처리';
    if (manual) return await processManualJobs(db);
    const active = await getDocs(query(collection(db,'years'),where('isCurrent','==',true)));
    if (active.size !== 1 || active.docs[0].id !== window.year) {
      console.log('활성 연도와 오늘 날짜가 달라 발송하지 않았습니다.');
      return;
    }
    const rows = async q => (await getDocs(q)).docs.map(d => ({...d.data(),id:d.id}));
    const groups = await rows(query(collection(db,'groups'),where('year','==',window.year)));
    const devices = await rows(collection(db,'reminderDevices'));
    const result = await runReminders(window, groups, devices, {
      async claim(data) {
        if (!reminderWindow(new Date(), env.REMINDER_SCHEDULE)) return false;
        const ref = doc(db,'reminderClaims',[data.year,data.date,data.groupId].join('_'));
        // Rules check submission and attendance at commit, without exposing either document.
        try {
          return await runTransaction(db, async tx => {
            if ((await tx.get(ref)).exists()) return false;
            tx.set(ref,data);
            return true;
          });
        } catch (error) {
          if (error.code === 'permission-denied') return false;
          throw error;
        }
      },
      send: ({endpoint,keys},payload) => {
        const now = new Date();
        if (!reminderWindow(now, env.REMINDER_SCHEDULE)) return false;
        return webPush.sendNotification({endpoint,keys},payload,{TTL:59-now.getUTCSeconds(),timeout:10000});
      },
      expired: device => removeExpiredDevice(db,device),
    });
    console.log(result);
    if (result.failed) process.exitCode = 1;
  } finally {
    await deleteApp(app);
  }
}

main().catch(error => {
  const code = /^[a-z/-]{1,64}$/.test(error?.code || '') ? error.code : 'error';
  console.error(`::error::${stage} 실패 (${code})`);
  process.exitCode = 1;
});
