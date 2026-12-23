import { auth, db, doc, writeBatch, getDocFromServer, runTransaction } from './firebase';

// The VAPID public key is distributed to browsers. Cloudflare builds may lack the GitHub Actions variable.
const defaultPublicKey = 'BOLve8zPaV9tOwwyglzsf4xa28c27PMoxnBlCAN7McUX67wv1mWE6oF0tOmvFP-ohND_u-acy5v6JWVRXtwF9c4';
const configuredKey = import.meta.env.VITE_PUSH_VAPID_PUBLIC_KEY?.trim();
const publicKey = /^[\w-]{87}$/.test(configuredKey || '') ? configuredKey : defaultPublicKey;
const ownerKey = 'attendance-reminder-owner';

export async function withDeadline(operation, stage, ms=12000) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error(stage+' 응답이 지연되고 있습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.')),ms);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function deviceId(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  return id;
}


export function supportsPush() {
  return window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
}

export async function getPushSubscription(groupId) {
  if (!supportsPush() || localStorage.getItem(ownerKey) !== auth.currentUser?.uid) return null;
  const registration = await withDeadline(navigator.serviceWorker.getRegistration(),'출석부 서비스 워커 조회',5000);
  if (!registration || !groupId) return null;
  const subscription = await withDeadline(registration.pushManager.getSubscription(),'알림 등록 확인',5000);
  if (!subscription) return null;
  const status = await withDeadline(getDocFromServer(doc(db,'pushRegistrationStatus',groupId)),'반 등록 상태 확인',6000);
  const data = status.data();
  return data?.uid === auth.currentUser?.uid && data?.device === await deviceId(subscription.endpoint) ? subscription : null;
}

function applicationKey() {
  const bytes = atob(publicKey.replace(/-/g,'+').replace(/_/g,'/') + '=');
  return Uint8Array.from(bytes, c => c.charCodeAt(0));
}

function subscriptionKey(subscription, name) {
  const bytes = subscription.getKey(name);
  if (!bytes) throw new Error('기기 알림 키를 읽지 못했습니다. 앱을 다시 열어 주세요.');
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

async function readyRegistration() {
  const scope = import.meta.env.BASE_URL;
  const current = await navigator.serviceWorker.getRegistration(scope);
  if (current?.active && current.scope === new URL(scope, location.origin).href) return current;
  await navigator.serviceWorker.register(scope + 'sw.js', { scope });
  return navigator.serviceWorker.ready;
}

// An explicit tap can recheck a permission changed outside the installed app.
async function requestPushPermission() {
  const initial = Notification.permission;
  if (initial === 'granted') return initial;
  let timer;
  try {
    const prompt = Notification.requestPermission();
    const changed = new Promise(resolve=>{
      timer=setInterval(()=>{
        if (Notification.permission !== initial && Notification.permission !== 'default') resolve(Notification.permission);
      },300);
    });
    return await withDeadline(Promise.race([prompt,changed]),'알림 권한 요청',15000);
  } finally {
    clearInterval(timer);
  }
}

export async function enablePush(progress = () => {}, groupId) {
  if (!supportsPush()) throw new Error('이 브라우저에서는 알림을 받을 수 없습니다.');
  progress('알림 권한 확인');
  const permission = await requestPushPermission();
  if (permission !== 'granted') {
    const error = new Error('이 출석부 사이트에 알림 권한이 부여되지 않았습니다.');
    error.code = permission === 'denied' ? 'push/denied' : 'push/dismissed';
    throw error;
  }
  const uid = auth.currentUser?.uid;
  if (!uid || !groupId) throw new Error('로그인 상태를 확인해주세요.');
  let stage = '출석부 서비스 워커 준비';
  let subscription;
  let created = false;
  try {
    progress(stage);
    const registration = await withDeadline(readyRegistration(),stage);
    stage = '기존 알림 확인';
    progress(stage);
    const key = applicationKey();
    const previous = await withDeadline(registration.pushManager.getSubscription(),'기존 알림 확인',5000);
    const oldKey = previous?.options?.applicationServerKey;
    const sameKey = oldKey && oldKey.byteLength === key.length && new Uint8Array(oldKey).every((b,i)=>b===key[i]);
    if (previous && sameKey && localStorage.getItem(ownerKey) === uid) {
      subscription = previous;
    } else {
      if (previous) {
        progress('이전 알림 해제');
        await withDeadline(previous.unsubscribe(),'이전 알림 해제');
      }
      stage = '브라우저 푸시 구독';
      progress(stage);
      subscription = await withDeadline(registration.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:key }),stage);
      created = true;
    }
    stage = '기기 알림 키 확인';
    progress(stage);
    const endpoint = subscription.endpoint;
    const keys = {auth:subscriptionKey(subscription,'auth'),p256dh:subscriptionKey(subscription,'p256dh')};
    if (keys.auth.length !== 22 || keys.p256dh.length !== 87) throw new Error('브라우저 알림 키 형식이 올바르지 않습니다.');
    const device = await withDeadline(deviceId(endpoint),stage);
    stage = 'Firebase 기기 등록';
    progress(stage);
    const batch = writeBatch(db);
    batch.set(doc(db,'reminderDevices',groupId), { uid, device, endpoint, keys });
    batch.set(doc(db,'pushRegistrationStatus',groupId), {uid,device});
    await withDeadline(batch.commit(),stage);
    stage = '이 기기에 설정 저장';
    localStorage.setItem(ownerKey,uid);
  } catch (error) {
    if (created) subscription.unsubscribe().catch(() => {});
    const code = error.name === 'FirebaseError' ? error.code : error.name;
    if (code === 'Error') throw error;
    const hint = code === 'NotAllowedError' ? '기기와 사이트의 알림 권한을 확인해 주세요.'
      : code === 'permission-denied' ? '반 계정으로 다시 로그인해 주세요.'
      : '네트워크를 확인한 뒤 다시 시도해 주세요.';
    throw new Error(`${stage} 실패 (${code}). ${hint}`);
  }
}

export async function disablePush(groupId) {
  const uid = auth.currentUser?.uid;
  if (!groupId || !uid || localStorage.getItem(ownerKey)!==uid) return;
  const registration = await withDeadline(navigator.serviceWorker.getRegistration(),'알림 확인',5000);
  const subscription = await withDeadline(registration?.pushManager.getSubscription(),'기기 확인',5000);
  if (!subscription) return;
  const device = await deviceId(subscription.endpoint);
  const status = doc(db,'pushRegistrationStatus',groupId);
  const remove = runTransaction(db,async tx=>{
    const current = (await tx.get(status)).data();
    if (current?.uid!==uid || current.device!==device) return;
    tx.delete(doc(db,'reminderDevices',groupId));
    tx.delete(status);
  });
  await withDeadline(Promise.all([remove,subscription.unsubscribe().then(()=>localStorage.removeItem(ownerKey))]),'알림 해제');
}
