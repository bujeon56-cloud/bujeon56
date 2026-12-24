<template>
  <form class="mx-auto max-w-4xl space-y-4 p-3 text-slate-800" @submit.prevent="send">
    <header>
      <h1 class="text-xl font-black">Push 알림 보내기</h1>
      <section aria-label="Push 이용 안내" class="mt-3 space-y-3 rounded-2xl border-2 border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-slate-700 [word-break:keep-all]">
        <p class="font-bold text-blue-900">Push는 담당 선생님의 기기로 보내는 알림입니다. 관리자는 요일과 관계없이 직접 발송할 수 있습니다.</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <h2 class="font-bold text-slate-900">관리자 직접 발송</h2>
            <p>한 반 또는 여러 반을 선택하고 제목과 내용을 입력한 뒤 <strong>발송 요청</strong>을 누르세요. 출석 여부와 관계없이 같은 기기에는 한 번만 보냅니다.</p>
            <p class="mt-1">요청을 저장하면 즉시 발송을 시도합니다. 아래 <strong>최근 발송 요청</strong>에서 처리 결과를 확인하세요. 중계 서버 접수 후에도 휴대폰 설정에 따라 알림이 보이지 않을 수 있습니다.</p>
          </div>
          <div>
            <h2 class="font-bold text-slate-900">자동 출석 알림</h2>
            <p class="font-bold text-blue-800">매주 일요일(한국 시간) · 1부 오전 11시 · 2부 오후 1시</p>
            <p>자동 알림을 켜 두면 출석부를 제출하지 않았고 새친구를 포함해 출석 체크가 0명인 반에만 보냅니다. 여기서 반을 선택할 필요는 없습니다.</p>
          </div>
        </div>
        <p class="border-t border-blue-200 pt-2"><strong>알림 받는 방법</strong> · 선생님이 출석부에 로그인한 뒤 상단 종 모양 스위치를 켜 알림을 허용해야 합니다. 아이폰은 먼저 홈 화면에 추가한 앱에서 열어 주세요.</p>
      </section>
    </header>
    <fieldset :disabled="busy" class="space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-bold">{{ church.currentYear }}년 · <span class="text-blue-700">{{ targets.length }}개 반 선택</span></h2>
        <button type="button" class="p-2 text-sm font-bold text-blue-700" @click="selected = targets.length === available.length ? [] : available.map(g=>g.id)">
          {{ targets.length === available.length ? '전체 해제' : '전체 선택' }}
        </button>
      </div>
      <div class="rounded-xl bg-slate-50 p-3 text-sm" role="status">
        <p v-if="registrationError" class="font-bold text-red-700">알림 등록 상태를 불러오지 못했습니다. 새로고침해 주세요.</p>
        <p v-else-if="!registrations">알림 등록 상태 확인 중…</p>
        <p v-else class="flex flex-wrap gap-x-4 gap-y-1 font-bold">
          <span class="text-emerald-800">알림 등록 {{ registeredGroups }}개 반</span>
          <span class="text-amber-800">미등록 {{ available.length - registeredGroups }}개 반</span>
          <span>담당 미배정 {{ church.currentGroups.length - available.length }}개 반</span>
        </p>
        <p class="mt-1 text-xs text-slate-600">반마다 마지막으로 등록한 기기 한 대만 알림을 받습니다. 휴대폰 설정에서 직접 차단한 알림은 바로 반영되지 않을 수 있습니다.</p>
      </div>
      <section v-for="(groups,index) in [church.part1Groups,church.part2Groups]" :key="index">
        <div class="mb-2 flex items-center gap-3">
          <h3 class="font-bold">{{ index+1 }}부</h3>
          <button type="button" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold" :disabled="!groups.some(assigned)" @click="toggle(groups)">
            {{ allSelected(groups) ? '선택 해제' : '모두 선택' }}
          </button>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <label v-for="g in groups" :key="g.id" class="flex items-center gap-2 rounded-xl border-2 p-3 text-sm"
            :class="[selected.includes(g.id) ? 'border-blue-600 bg-blue-50' : 'border-slate-200',assigned(g) ? 'cursor-pointer' : 'opacity-50']">
            <input v-model="selected" type="checkbox" class="h-5 w-5 shrink-0 accent-blue-600" :value="g.id" :disabled="!assigned(g)" />
            <span class="min-w-0">
              <strong class="block">{{ g.name }}</strong>{{ assigned(g) ? g.teacherName : '미배정' }}
              <span v-if="assigned(g)" class="mt-1 block w-fit rounded-lg px-1.5 py-1 text-xs font-bold"
                :class="!registrations ? 'bg-slate-100 text-slate-600' : registered(g) ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'">
                {{ registrationError ? '확인 불가' : !registrations ? '확인 중' : registered(g) ? '등록' : '미등록' }}
              </span>
            </span>
          </label>
        </div>
      </section>
    </fieldset>
    <fieldset :disabled="busy" class="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
      <label class="block text-sm font-bold">제목
        <input v-model.trim="title" required maxlength="50" class="mt-1 block w-full rounded-xl border-2 p-3 font-normal" />
      </label>
      <label class="block text-sm font-bold">내용
        <textarea v-model.trim="body" required maxlength="240" rows="3" placeholder="선생님에게 전달할 내용을 입력하세요." class="mt-1 block w-full rounded-xl border-2 p-3 font-normal" />
      </label>
      <p class="text-xs text-slate-600">잠금 화면에 표시될 수 있으니 학생 이름이나 결석 사유 등 개인정보는 입력하지 마세요.</p>
      <p class="text-sm">발송이 지연될 수 있습니다. 대기 중인 요청은 1시간이 지나면 만료됩니다.</p>
      <p v-if="blocked" class="text-sm font-bold text-amber-800">{{ blocked }}</p>
      <button :disabled="!!blocked || !targets.length || !title || !body" class="w-full rounded-xl bg-blue-600 py-3 font-bold text-white disabled:opacity-50">
        {{ busy ? '요청 중…' : targets.length + '개 반에 발송 요청' }}
      </button>
      <p role="status" class="text-sm font-bold">{{ feedback }}</p>
    </fieldset>
    <section class="rounded-2xl border-2 border-slate-200 bg-white p-4">
      <h2 class="font-bold">최근 발송 요청</h2>
      <p v-if="deleteError" role="alert" class="text-sm text-red-700">{{ deleteError }}</p>
      <p v-if="historyError" class="text-sm text-red-700">발송 내역을 불러오지 못했습니다.</p>
      <p v-else-if="!history.length" class="text-sm text-slate-500">발송 요청이 없습니다.</p>
      <div v-for="job in history" :key="job.id" class="mt-3 border-t pt-3 text-sm">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <strong class="break-all">{{ job.title }}</strong> · {{ job.targets.length }}개 반
            <p class="text-slate-600">{{ job.createdAt?.toDate().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}) }} · {{ status(job) }}</p>
          </div>
          <button type="button" class="min-h-10 shrink-0 rounded-lg border-2 border-red-200 px-3 font-bold text-red-700 disabled:opacity-40"
            :disabled="!!deleting || job.status==='sending' || !job.createdAt"
            :aria-label="job.title+' 발송 기록 삭제'" @click="removeJob(job)">{{ deleting===job.id ? '삭제 중…' : '삭제' }}</button>
        </div>
      </div>
    </section>
  </form>
</template>

<script setup>
import { computed, ref, watch, onUnmounted } from 'vue';
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../api/firebase';
import { useChurchStore } from '../stores/churchStore';

const church = useChurchStore();
const selected = ref([]), title = ref('출석부 제출 안내'), body = ref('');
const busy = ref(false), feedback = ref(''), history = ref([]), historyError = ref(false);
const now = ref(new Date());
const timer = setInterval(()=>{ now.value = new Date(); }, 15000);
const jobs = collection(db,'manualPushJobs');
const deleting = ref(''), deleteError = ref('');
async function removeJob(job) {
  if (deleting.value || job.status==='sending') return;
  const warning = job.status==='pending' ? '발송 대기 중인 요청은 함께 취소됩니다.' : '이미 전송한 알림은 회수되지 않습니다.';
  if (!confirm(`「${job.title}」 발송 기록을 삭제할까요?\n${warning}\n삭제한 기록은 복구할 수 없습니다.`)) return;
  deleting.value=job.id;
  deleteError.value='';
  try {
    const ref=doc(jobs,job.id);
    await runTransaction(db,async tx=>{
      const latest=await tx.get(ref);
      if (!latest.exists()) return;
      if (latest.data().status!==job.status) throw new Error('status-changed');
      tx.delete(ref);
    });
  } catch (error) {
    deleteError.value=error.message==='status-changed' ? '발송 상태가 변경됐습니다. 내역을 다시 확인해 주세요.' : '기록을 삭제하지 못했습니다. 권한과 네트워크를 확인해 주세요.';
  } finally { deleting.value=''; }
}
const stop = onSnapshot(query(jobs,orderBy('createdAt','desc'),limit(10)), snapshot=>{
  history.value = snapshot.docs.map(d=>({id:d.id,...d.data()}));
},()=>{historyError.value=true;});
const registrations = ref(null);
const registrationError = ref(false);
const stopRegistrations = onSnapshot(collection(db,'pushRegistrationStatus'), {includeMetadataChanges:true}, snapshot=>{
  if (snapshot.metadata.fromCache) {
    registrations.value = null;
    return;
  }
  registrations.value = new Map(snapshot.docs.map(entry=>[entry.id,entry.data().uid]));
},()=>{
  registrations.value = null;
  registrationError.value = true;
});
onUnmounted(()=>{ clearInterval(timer); stop(); stopRegistrations(); });
const blocked = computed(()=>{
  if (!church.years.some(y=>y.isCurrent && y.id===church.currentYear)) return '활성 연도를 선택해 주세요.';
  return '';
});
const assigned = g=>!!g.teacherId;
const available = computed(()=>[...church.part1Groups,...church.part2Groups].filter(assigned));
const registered = g=>assigned(g) && registrations.value?.get(g.id)===g.teacherId;
const registeredGroups = computed(()=>available.value.filter(g=>registered(g)).length);
const targets = computed(()=>available.value.filter(g=>selected.value.includes(g.id)));
watch(()=>church.currentYear,()=>{ selected.value=[]; feedback.value=''; });
function allSelected(groups) {
  return groups.some(assigned) && groups.filter(assigned).every(g=>selected.value.includes(g.id));
}
function toggle(groups) {
  const ids = groups.filter(assigned).map(g=>g.id);
  selected.value = allSelected(groups) ? selected.value.filter(id=>!ids.includes(id)) : [...new Set([...selected.value,...ids])];
}
function status(job) {
  if (job.status==='done') return '중계 서버 접수 '+job.accepted+'건 · 실패 '+job.failed+'건 · 등록 기기 없는 반 '+job.missing+'개';
  if (job.status==='expired') return '만료';
  if (job.status==='sending') return '발송 처리 중';
  if (job.createdAt && now.value-job.createdAt.toMillis()>=3600000) return '만료';
  if (job.createdAt && now.value-job.createdAt.toMillis()>=600000) return '발송 지연 · 중계 서버 전송 전';
  return '발송 대기';
}
async function send() {
  now.value = new Date();
  if (busy.value || blocked.value || !targets.value.length || !title.value || !body.value) return;
  const names = targets.value.map(g=>[g.departmentName,g.name,g.teacherName].join(' '));
  if (!confirm(names.join(', ')+'\n\n'+title.value+'\n'+body.value+'\n\n위 반에 발송을 요청할까요?')) return;
  busy.value=true;
  feedback.value='';
  try {
    const job=await addDoc(jobs,{year:church.currentYear, actor:auth.currentUser.uid, status:'pending',createdAt:serverTimestamp(),
      title:title.value,body:body.value,targets:targets.value.map(g=>({id:g.id,teacherId:g.teacherId}))});
    feedback.value='발송을 처리하고 있습니다.';
    selected.value=[];
    body.value='';
    try {
      const token=await auth.currentUser.getIdToken();
      const response=await fetch('https://bujeon56-push.bujeon56.workers.dev/jobs/'+job.id,{
        method:'POST',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(25000)
      });
      if(response.status!==204) throw Error('dispatch');
      feedback.value='발송 요청을 처리했습니다. 아래에서 접수 건수와 실패 여부를 확인하세요.';
    } catch {
      feedback.value='요청은 저장됐지만 즉시 발송 결과를 확인하지 못했습니다. 중복 발송을 피하려면 아래에서 처리 상태를 먼저 확인하세요.';
    }
  } catch {
    feedback.value='요청을 등록하지 못했습니다. 활성 연도와 관리자 권한을 확인하세요.';
  } finally { busy.value=false; }
}
</script>
