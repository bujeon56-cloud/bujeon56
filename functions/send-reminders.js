import { isSunday, seoulDate } from '../src/utils/sundays.js';
import { processManualJobs } from './processManualJobs.js';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, getFirestore, query, runTransaction, where } from 'firebase/firestore/lite';
import webPush from 'web-push';
import { setTimeout as wait } from 'node:timers/promises';
import { reminderDelay, reminderWindow, runReminders } from './reminders.js';

async function main() {
  const env = process.env;
  const manual = env.PUSH_MODE === 'manual';
  if (manual && !isSunday(seoulDate())) return;
  const delay = manual ? 0 : reminderDelay(new Date(), env.REMINDER_SCHEDULE);
  if (delay === null) return;
  if (delay) await wait(delay);
  const window = reminderWindow(new Date(), env.REMINDER_SCHEDULE);
  if (!manual && !window) return;
  const app = initializeApp({projectId: 'bujeon56-356f9', apiKey: env.FIREBASE_WEB_API_KEY});
  try {
    webPush.setVapidDetails(env.PUSH_VAPID_SUBJECT, env.PUSH_VAPID_PUBLIC_KEY, env.PUSH_VAPID_PRIVATE_KEY);
    await signInWithEmailAndPassword(getAuth(app), env.REMINDER_EMAIL, env.REMINDER_PASSWORD);
    const db = getFirestore(app);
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
        const ref = doc(db,'reminderClaims',[data.year,data.date,data.groupId,data.device].join('_'));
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
      expired: device => deleteDoc(doc(db,'reminderDevices',device.id)),
    });
    console.log(result);
    if (result.failed) process.exitCode = 1;
  } finally {
    await deleteApp(app);
  }
}

main().catch(() => {
  console.error('알림 실행 실패. 발송 계정, Firestore 규칙 및 VAPID 설정을 확인하세요.');
  process.exitCode = 1;
});
