<template>
  <button type="button" class="h-11 shrink-0 rounded-lg px-1 text-xs font-bold text-blue-700 focus-visible:outline-2"
    aria-label="알림 점검" @click="open">
    알림<br class="sm:hidden" /> 점검
  </button>
  <Modal v-model="visible" title="알림 점검">
    <div class="space-y-3 text-sm leading-6">
      <p>현재 기기에서만 점검합니다. 다른 선생님에게 알림을 보내지 않습니다.</p>
      <dl class="space-y-2 rounded-xl bg-slate-100 p-3 text-slate-800">
        <div v-for="[label,value] of rows" :key="label" class="flex justify-between gap-3">
          <dt>{{ label }}</dt><dd class="text-right font-bold">{{ value }}</dd>
        </div>
      </dl>
      <p class="text-xs text-slate-600">점검 기능을 설치한 이후 이 기기에서 받은 푸시만 기록합니다. 표시 요청이 접수돼도 휴대폰 설정에 따라 알림이 보이지 않을 수 있습니다.</p>
      <button type="button" class="w-full rounded-xl bg-blue-600 p-3 font-bold text-white disabled:opacity-50"
        :disabled="checking || testing || !canTest" @click="testDisplay">{{ testing ? '확인 중…' : '이 기기에서 알림 표시 테스트' }}</button>
      <p role="status" class="font-bold">{{ feedback }}</p>
      <p v-if="feedback">휴대폰 알림창을 내려 확인하세요. 보이지 않으면 출석부와 설치에 사용한 브라우저의 알림 설정, 방해 금지 모드를 확인하세요.</p>
      <p v-if="!checking && canTest && subscribed===false">이 반에 등록된 기기가 아닙니다. 종 스위치를 켜서 등록해 주세요.</p>
    </div>
    <template #footer>
      <button type="button" :disabled="checking" class="px-4 py-3 text-sm font-bold text-blue-700" @click="check">다시 확인</button>
      <button type="button" class="px-4 py-3 text-sm font-bold" @click="visible=false">닫기</button>
    </template>
  </Modal>
</template>

<script setup>
import { ref } from 'vue';
import Modal from './Modal.vue';
import { getPushSubscription, supportsPush, withDeadline } from '../api/pushNotifications';

const props=defineProps({groupId:{type:String,required:true}});
const visible=ref(false), checking=ref(false), testing=ref(false);
const rows=ref([]), feedback=ref(''), canTest=ref(false), subscribed=ref(false);
let registration;
async function check() {
  if(checking.value) return;
  checking.value=true;
  subscribed.value=null;
  canTest.value=false;
  const supported=supportsPush();
  const permission=supported ? Notification.permission : 'unsupported';
  const info=[['브라우저 알림 권한',({granted:'허용',denied:'차단',default:'미결정',unsupported:'지원 안 됨'})[permission]]];
  rows.value=info;
  try {
    if (!supported) return;
    registration=await withDeadline(navigator.serviceWorker.getRegistration(),'서비스 워커',5000);
    info.push(['수신 프로그램',registration?.active?'실행 가능':'준비 안 됨']);
    if (!registration?.active) return;
    canTest.value=permission==='granted';
    try {
      subscribed.value=canTest.value && Boolean(await getPushSubscription(props.groupId));
      info.push(['이 반의 수신 기기',subscribed.value?'이 기기':'미등록 또는 다른 기기']);
    } catch {
      info.push(['이 반의 수신 기기','조회 실패']);
      subscribed.value=null;
    }
    const cache=await withDeadline(caches.open('bujeon-push-diagnostics-v1'),'기록 열기',5000);
    const response=await withDeadline(cache.match(new URL('last-push',registration.scope).href),'기록 조회',5000);
    const record=await response?.json();
    info.push(['마지막 푸시 수신',record?new Date(record.receivedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'기록 없음']);
    if(record) info.push(['표시 요청',({accepted:'접수',invalid:'내용 오류',failed:'실패'})[record.result]]);
  } catch {
    info.push(['점검 결과','조회 실패']);
  } finally {
    rows.value=[...info];
    checking.value=false;
  }
}
function open() {
  visible.value=true;
  feedback.value='';
  void check();
}
async function testDisplay() {
  testing.value=true;
  try {
    await withDeadline(registration.showNotification('소년부 출석부',{body:'이 기기의 알림 표시 테스트입니다.'}),'알림 표시');
    feedback.value='브라우저가 표시 요청을 접수했습니다.';
  } catch(error) {
    feedback.value='표시 요청 실패 ('+error.name+')';
  } finally { testing.value=false; }
}
</script>
