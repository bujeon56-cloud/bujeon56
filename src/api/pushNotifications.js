import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db, doc, setDoc, deleteDoc } from './firebase';

const publicKey = import.meta.env.VITE_PUSH_VAPID_PUBLIC_KEY;
export const remindersEnabled = /^[\w-]{87}$/.test(publicKey || '');
const ownerKey = 'attendance-reminder-owner';

async function deviceRef(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  return doc(db,'reminderDevices',id);
}

const functions = getFunctions(app);
const call = async (name, data) => (await httpsCallable(functions, name)(data)).data;

export function supportsPush() {
  return window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
}

export async function getPushSubscription() {
  if (!supportsPush() || localStorage.getItem(ownerKey) !== auth.currentUser?.uid) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription() ?? null;
}

export async function enablePush() {
  if (!supportsPush()) throw new Error('이 브라우저에서는 알림을 받을 수 없습니다.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('기기의 알림 권한을 허용해 주세요.');
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw new Error('앱을 다시 연 뒤 알림을 등록해 주세요.');
  const uid = auth.currentUser?.uid;
  if (!uid || !remindersEnabled) throw new Error('알림 설정을 확인해주세요.');
  const previous = await registration.pushManager.getSubscription();
  if (previous) await previous.unsubscribe();
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    const {endpoint,keys} = subscription.toJSON();
    await setDoc(await deviceRef(endpoint), { uid, endpoint, keys });
    localStorage.setItem(ownerKey,uid);
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush() {
  const subscription = await getPushSubscription();
  if (!subscription) return;
  await subscription.unsubscribe();
  localStorage.removeItem(ownerKey);
  await deleteDoc(await deviceRef(subscription.endpoint)).catch(() => {});
}

export const sendTeacherPush = data => call('sendTeacherPush', data);
