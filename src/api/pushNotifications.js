import { auth, db, doc, writeBatch } from './firebase';

// The VAPID public key is distributed to browsers. Cloudflare builds may lack the GitHub Actions variable.
const defaultPublicKey = 'BOLve8zPaV9tOwwyglzsf4xa28c27PMoxnBlCAN7McUX67wv1mWE6oF0tOmvFP-ohND_u-acy5v6JWVRXtwF9c4';
const configuredKey = import.meta.env.VITE_PUSH_VAPID_PUBLIC_KEY?.trim();
const publicKey = /^[\w-]{87}$/.test(configuredKey || '') ? configuredKey : defaultPublicKey;
const ownerKey = 'attendance-reminder-owner';

async function deviceRef(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  return doc(db,'reminderDevices',id);
}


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
  if (!uid) throw new Error('로그인 상태를 확인해주세요.');
  const previous = await registration.pushManager.getSubscription();
  if (previous) await previous.unsubscribe();
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    const {endpoint,keys} = subscription.toJSON();
    const ref = await deviceRef(endpoint);
    const batch = writeBatch(db);
    batch.set(ref, { uid, endpoint, keys });
    batch.set(doc(db,'pushRegistrationStatus',ref.id), {uid});
    await batch.commit();
    localStorage.setItem(ownerKey,uid);
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush() {
  const subscription = await getPushSubscription();
  if (!subscription) return;
  const ref = await deviceRef(subscription.endpoint);
  const batch = writeBatch(db);
  batch.delete(ref);
  batch.delete(doc(db,'pushRegistrationStatus',ref.id));
  await Promise.all([batch.commit(), subscription.unsubscribe().then(() => localStorage.removeItem(ownerKey))]);
}
