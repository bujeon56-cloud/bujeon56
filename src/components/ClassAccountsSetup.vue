<template>
  <section class="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-3">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="min-w-0 space-y-1">
        <h3 class="font-bold text-indigo-900">선생님 일괄 등록</h3>
        <p class="text-sm text-indigo-900">{{ church.currentYear }}년 선생님 명단을 등록합니다.</p>
      </div>
      <button type="button" @click="prepare" :disabled="busy" class="min-h-11 shrink-0 whitespace-nowrap rounded-xl bg-blue-600 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-50 sm:px-4 sm:text-sm">선생님 일괄 등록 팝업</button>
    </div>
    <p v-if="!show && error" role="alert" class="text-sm text-rose-700">{{ error }}</p>
    <Modal v-model="show" :title="preparedYear + '년 선생님 일괄 등록'">
      <div class="space-y-3 text-sm">
        <p>각 계정은 자기 반의 학생·출석·달란트만 관리합니다. 같은 부의 같은 목장은 한 번만 입력하세요. 이미 배정된 목장은 제외해주세요.</p>
        <label class="block font-bold">{{ preparedYear }}년 담당 선생님 일괄 입력
          <textarea v-model="rosterInput" rows="4" class="mt-1 block w-full rounded-xl border p-2 font-normal" :placeholder="`예: 1부,2목장,홍길동 또는 ${preparedYear.slice(2)}0102,홍길동`" :disabled="busy" />
        </label>
        <button type="button" @click="applyRoster" :disabled="busy" class="px-3 py-2 border rounded-xl disabled:opacity-50">선생님 명단 적용</button>
        <p v-if="error" role="alert" class="text-rose-700">{{ error }}</p>
        <p v-if="rosterNotice" role="status" class="text-slate-700">{{ rosterNotice }}</p>
        <ul v-if="rosterIssues.length" role="alert" class="list-disc space-y-1 rounded-xl bg-rose-50 py-2 pl-7 pr-3 text-xs text-rose-800">
          <li v-for="issue in rosterIssues" :key="issue">{{ issue }}</li>
        </ul>
        <p v-if="rosterNeedsReview" class="text-xs text-slate-600">입력 내용을 적용하고 오류가 표시되면 해당 행을 수정한 뒤 다시 적용해주세요.</p>
        <p role="status">처리 완료 {{ completed }} / {{ rows.length }}개</p>
        <div class="overflow-x-auto max-h-60 overflow-y-auto">
          <table class="w-full min-w-[26rem] text-left text-xs">
            <thead><tr><th class="p-2">목장</th><th class="p-2">로그인 아이디</th><th class="p-2">담당 선생님</th><th class="p-2">상태</th></tr></thead>
            <tbody>
              <tr v-for="row in rows" :data-dept="row.departmentId" :key="row.code" class="border-t" :class="{ 'font-bold': appliedCodes.has(row.code) || rosterPreview.has(row.code) }">
                <td class="p-2">{{ row.departmentName }} {{ row.name }}</td>
                <td class="p-2 font-bold">
                  {{ row.assignedCode || row.code }}
                  <span v-if="row.status === 'conflict'" class="block text-rose-700">
                    배정 확인 필요 · 예상 {{ row.code }}
                  </span>
                </td>
                <td class="p-2">
                  <label v-if="row.reuseAccount && !['existing','conflict'].includes(row.status)" class="flex gap-2">
                    <input type="checkbox" v-model="row.selected" :disabled="busy" /> {{ row.teacherName }} 재배정
                  </label>
                  <span v-else-if="usesRegisteredName(row)">{{ row.teacherName }}</span>
                  <input v-else :value="rosterPreview.get(row.code) ?? row.teacherName"
                    :readonly="rosterPreview.has(row.code)" @input="row.teacherName = $event.target.value"
                    :disabled="busy" :aria-label="row.departmentName + ' ' + row.name + ' 담당 선생님'" class="w-full min-w-24 rounded-lg border bg-white p-2 text-slate-900" />
                </td>
                <td class="p-2">{{ labels[row.status] }}<span v-if="row.newGroup && !['existing', 'created'].includes(row.status)" class="block text-blue-700">목장 생성 예정</span><span v-if="row.error" class="block text-rose-700">{{ row.error }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <template #footer>
        <button type="button" @click="download" :disabled="busy || rosterNeedsReview || !credentialRows.length" class="px-3 py-3 border rounded-xl disabled:opacity-50">초기 비밀번호 CSV 다운로드</button>
        <button type="button" @click="create" :disabled="busy || rosterNeedsReview || !registerableRows.length" class="px-3 py-3 bg-blue-600 text-white rounded-xl disabled:opacity-50">{{ busy ? '처리 중…' : '목장 계정 등록' }}</button>
      </template>
    </Modal>
  </section>
</template>
<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import Modal from './Modal.vue';
import { useChurchStore } from '../stores/churchStore';
import { classesForYear, initialPassword, credentialCsv, provisionClasses, parseTeacherRoster, classAccountIssue, validateRosterBatch } from '../utils/classAccounts.js';
import { classProvisioner } from '../api/classAccounts';
import { authErrorMessage } from '../stores/authStore';
const church = useChurchStore();
const rows = ref([]);
const visible = ref(false);
const busy = ref(false);
const error = ref('');
const rosterInput = ref('');
const rosterNotice = ref('');
const rosterIssues = ref([]);
const appliedRoster = ref('');
const appliedCodes = ref(new Set());
const rosterNeedsReview = computed(() => Boolean(rosterInput.value.trim())
  && (rosterInput.value !== appliedRoster.value || rosterIssues.value.length > 0));
const rosterPreview = computed(() => {
  if (rosterInput.value === appliedRoster.value || !rows.value.length) return new Map();
  return parseTeacherRoster(rosterInput.value, rows.value, { onInvalid: () => {} });
});
const preparedYear=ref('');
const loadedYear = ref('');
watch(()=>church.currentYear,()=>{
  rows.value=[];visible.value=false;rosterInput.value='';error.value='';preparedYear.value='';
  loadedYear.value='';
  rosterNotice.value = appliedRoster.value = '';
  rosterIssues.value = [];
  appliedCodes.value = new Set();
});
watch(rosterInput, () => {
  rosterNotice.value = '';
  rosterIssues.value = [];
  appliedRoster.value = '';
  for (const row of rows.value) {
    if (!appliedCodes.value.has(row.code)) continue;
    if (row.reuseAccount) row.selected = false;
    else if (!usesRegisteredName(row)) row.teacherName = '';
  }
  appliedCodes.value = new Set();
});
const show = computed({get:()=>visible.value,set:value=>{if(!busy.value)visible.value=value;}});
const labels = {pending:'준비됨',reuse:'기존 계정 · 선택 시 재배정',conflict:'배정 확인 필요',creating:'등록 중',created:'생성 완료',existing:'기존 계정 사용',failed:'실패·재시도 가능'};
const completed = computed(()=>rows.value.filter(r=>['created','existing'].includes(r.status)).length);
const registerableRows = computed(() => rows.value.filter(row =>
  !['existing', 'created','conflict'].includes(row.status) && (row.reuseAccount ? row.selected : row.teacherName.trim())));
const credentialRows = computed(() => rows.value.filter(row =>
  !row.reuseAccount && !['existing','conflict'].includes(row.status) && row.teacherName.trim()));
const usesRegisteredName = row => row.reuseAccount || ['existing', 'created','conflict'].includes(row.status);
async function prepare() {
  if(busy.value)return;
  busy.value=true; error.value='';
  try {
    await church.initChurchData();
    const year=String(church.currentYear);
    validateRosterBatch([], church.groups, church.teachers, church.years, year);
    const drafts = new Map(rows.value.filter(r => !usesRegisteredName(r) && !appliedCodes.value.has(r.code)).map(r => [r.code,r.teacherName]));
    preparedYear.value=year;
    rows.value=classesForYear(church.groups,year).map(group => {
      const row = prepareRow(group);
      if (row.status === 'pending') row.teacherName = drafts.get(row.code) || '';
      return row;
    });
    appliedRoster.value = rosterNotice.value = '';
    appliedCodes.value = new Set();
    loadedYear.value = year;
    visible.value=true;
  } catch(err){error.value=authErrorMessage(err);}
  finally{busy.value=false;}
}
function prepareRow(row) {
  const assigned = row.teacherId && church.teachers.find(user => user.id === row.teacherId);
  const existing = church.teachers.find(user => user.email?.toLowerCase() === row.email);
  const issue = classAccountIssue(row, row.teacherId ? assigned : existing, church.groups);
  const reuseAccount = !row.teacherId && !!existing;
  return {
    ...row,
    assignedCode: assigned?.loginCode || assigned?.email,
    teacherName: row.teacherId ? row.teacherName || '' : existing?.name || '',
    password: row.teacherId || reuseAccount ? '' : initialPassword(row.code),
    reuseAccount,
    reuseId: reuseAccount ? existing.id : null,
    selected: false,
    status: issue ? 'conflict' : row.teacherId ? 'existing' : reuseAccount ? 'reuse' : 'pending',
    error: issue,
  };
}
async function applyRoster() {
  if (busy.value) return;
  error.value = '';
  rosterNotice.value = '';
  const year = String(church.currentYear);
  if (!rosterInput.value.trim()) {
    error.value = '적용할 선생님 명단을 입력해주세요.';
    return;
  }
  if (loadedYear.value !== year) {
    await prepare();
    if (loadedYear.value !== year) return;
  }
  try {
    const issues = [];
    const newGroups = [];
    const names = parseTeacherRoster(rosterInput.value, rows.value, {
      year,
      onInvalid: issue => issues.push(issue),
      onNewGroup: row => newGroups.push(prepareRow(row)),
    });
    for (const row of [...rows.value, ...newGroups]) {
      if (!names.has(row.code)) continue;
      if (row.status === 'conflict') issues.push(row.code + ' ' + row.error);
      else if (['existing', 'created'].includes(row.status)) {
        issues.push(row.departmentName + ' ' + row.name + '에는 이미 선생님이 배정되어 있습니다.');
      } else if (row.reuseAccount && row.teacherName.replace(/\s*선생님$/, '') !== names.get(row.code).replace(/\s*선생님$/, '')) {
        issues.push(row.code + ' 기존 계정 이름과 입력한 이름이 다릅니다. 선생님 관리에서 확인해주세요.');
      }
    }
    rosterIssues.value = issues;
    if (issues.length) return;
    rows.value = [...rows.value.filter(row => !row.newGroup || ['created', 'existing'].includes(row.status) || names.has(row.code)), ...newGroups]
      .sort((a, b) => a.code.localeCompare(b.code));
    appliedRoster.value = rosterInput.value;
    for (const row of rows.value) {
      const name = names.get(row.code);
      if (row.reuseAccount) row.selected = names.has(row.code);
      if (!name) continue;
      if (!usesRegisteredName(row)) {
        row.teacherName = name;
      }
    }
    appliedCodes.value = new Set(names.keys());
    rosterNotice.value = names.size
      ? `${names.size}개 목장의 이름을 아래 표에 표시했습니다.`
      : '표에 반영할 명단이 없습니다.';
  } catch(err) { error.value=err.message; }
}
function download() {
  if (busy.value || rosterNeedsReview.value || !credentialRows.value.length) return;
  error.value='';
  const blob=new Blob([credentialCsv(credentialRows.value)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob); const link=document.createElement('a');
  link.href=url;link.download=preparedYear.value+'-목장-초기계정.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function create() {
  if (busy.value || rosterNeedsReview.value || !registerableRows.value.length || preparedYear.value!==String(church.currentYear)) return;
  error.value = '';
  busy.value = true;
  const batchRows=[...registerableRows.value];
  const year=preparedYear.value;
  try {
    await church.initChurchData();
    if(String(church.currentYear)!==year){
      error.value='활성 연도가 변경되어 등록을 중단했습니다. 연도를 확인하고 다시 열어주세요.';
      return;
    }
    validateRosterBatch(batchRows,church.groups,church.teachers,church.years,year);
    await provisionClasses(batchRows,classProvisioner(church.groups,church.teachers),(code,status,message)=>{
      const row=batchRows.find(r=>r.code===code);row.status=status;row.error=message;
    });
    const failed=batchRows.find(r=>r.status==='failed');
    if(failed && String(church.currentYear)===year)error.value=failed.error;
    if (!failed && String(church.currentYear) === year) {
      rosterNotice.value = `${batchRows.length}개 목장의 계정 등록을 완료했습니다.`;
    }
    await church.initChurchData();
  }catch(err){if(String(church.currentYear)===year)error.value=authErrorMessage(err);}
  finally{busy.value=false;}
}
const warn=event=>{if(busy.value){event.preventDefault();event.returnValue='';}};
window.addEventListener('beforeunload',warn);
onBeforeUnmount(()=>window.removeEventListener('beforeunload',warn));
</script>
