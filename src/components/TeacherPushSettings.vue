<template>
  <button type="button" role="switch" aria-label="이 기기에서 알림 받기"
    class="flex h-11 shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
    :title="subscribed ? '알림 끄기' : '알림 켜기'" :aria-checked="subscribed" :aria-busy="busy"
    :disabled="busy" @click="toggle">
    <span aria-hidden="true" class="push-track" :class="{ enabled: subscribed }">
      <span class="push-thumb">
        <LoaderCircle v-if="busy" class="h-4 w-4 motion-safe:animate-spin" />
        <BellRing v-else-if="subscribed" class="h-4 w-4" />
        <BellOff v-else class="h-4 w-4" />
      </span>
    </span>
  </button>
  <div v-if="stage || problem" class="fixed inset-x-3 top-16 z-50 mx-auto max-w-md rounded-xl border-2 border-blue-300 bg-white p-4 text-sm text-slate-900 shadow-lg" role="status">
    <p v-if="stage" class="font-bold">{{ stage }} 중…</p>
    <template v-else>
      <p class="font-bold text-red-700">{{ problem }}</p>
      <p v-if="android" class="mt-2">홈 화면의 출석부 아이콘을 길게 눌러 앱 정보에서 알림을 허용해 주세요. Chrome의 사이트 설정에서도 출석부 알림을 확인해 주세요.</p>
      <button type="button" class="mt-2 rounded-lg px-3 py-2 font-bold text-blue-700" @click="problem = ''">닫기</button>
    </template>
  </div>
  <Modal :model-value="canPrompt && pending" @close="pending = false"
    :title="blocked ? '알림이 차단되어 있습니다' : '알림을 받으시겠습니까?'">
    <p v-if="blocked" class="text-sm leading-6">기기 또는 브라우저 설정에서 이 출석부의 알림을 허용한 뒤 상단 종 모양 스위치를 켜 주세요.</p>
    <div v-else class="space-y-2 text-sm leading-6">
      <p>관리자가 우리 반에 보내는 공지와 일요일 출석부 알림을 이 기기에서 받을 수 있습니다.</p>
      <p>일요일 1부 오전 11시, 2부 오후 1시에 출석부를 제출하지 않았고 출석 체크가 0명인 반에만 자동 알림을 보냅니다.</p>
      <p class="text-slate-600">나중에 상단 종 모양 스위치로 설정할 수 있습니다. 로그아웃하면 이 기기의 알림 등록이 해제됩니다.</p>
    </div>
    <template #footer>
      <button type="button" class="rounded-xl px-4 py-3 text-sm font-bold" @click="pending = false">{{ blocked ? '확인' : '나중에' }}</button>
      <button v-if="!blocked" type="button" :disabled="busy" class="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white" @click="toggle">알림 받기</button>
    </template>
  </Modal>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { BellOff, BellRing, LoaderCircle } from 'lucide-vue-next';
import Modal from './Modal.vue';
import { disablePush, enablePush, getPushSubscription, supportsPush } from '../api/pushNotifications';

defineProps({ canPrompt: Boolean });
const subscribed = ref(false);
const busy = ref(true);
const pending = ref(false);
const blocked = ref(false);
const android = /Android/i.test(navigator.userAgent);
const stage = ref('');
const problem = ref('');
async function refresh() {
  if (!supportsPush()) return;
  blocked.value = Notification.permission === 'denied';
  subscribed.value = Notification.permission === 'granted' && Boolean(await getPushSubscription());
  if (subscribed.value) pending.value = false;
}
async function onVisibilityChange() {
  if (document.hidden || busy.value) return;
  busy.value = true;
  try {
    await refresh();
  } catch (error) {
    problem.value = error.message;
  } finally {
    busy.value = false;
  }
}
onMounted(async () => {
  document.addEventListener('visibilitychange', onVisibilityChange);
  try {
    await refresh();
    pending.value = supportsPush() && !subscribed.value;
  } catch (error) {
    problem.value = error.message;
  } finally {
    busy.value = false;
  }
});
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibilityChange));

async function toggle() {
  if (busy.value) return;
  problem.value = '';
  if (!supportsPush()) {
    alert('아이폰·아이패드에서는 홈 화면에 추가한 출석부 앱을 열어 알림을 등록해 주세요.');
    return;
  }
  blocked.value = Notification.permission === 'denied';
  if (blocked.value) {
    pending.value = true;
    return;
  }
  pending.value = false;
  busy.value = true;
  try {
    if (subscribed.value) {
      stage.value = '알림 해제';
      await disablePush();
      subscribed.value = false;
    } else {
      await enablePush(value => { stage.value = value; });
      subscribed.value = true;
    }
  } catch (error) {
    problem.value = error.code ? `알림 설정 실패 (${error.name === 'FirebaseError' ? error.code : error.name}). 기기 알림 권한과 네트워크를 확인해 주세요.` : error.message;
  } finally {
    stage.value = '';
    busy.value = false;
  }
}
</script>

<style scoped>
.push-track {
  display: flex;
  width: 48px;
  height: 28px;
  padding: 3px;
  border-radius: 999px;
  background: #64748b;
}
.push-thumb {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: white;
  color: #475569;
}
.enabled { background: #2563eb; }
.enabled .push-thumb { transform: translateX(20px); color: #1d4ed8; }
@media (prefers-reduced-motion: no-preference) {
  .push-thumb { transition: transform 150ms ease; }
}
</style>
