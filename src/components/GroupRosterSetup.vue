<template>
  <button type="button" class="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white" @click="openRoster">목장에 학생 일괄 등록</button>
  <Modal v-model="show" :max-width="920" :title="church.currentYear + '년 목장에 학생 일괄 등록'">
    <div class="space-y-3 text-sm">
      <div class="flex max-w-md gap-1 rounded-xl bg-slate-100 p-1">
        <button v-for="mode in ['목장별 입력', '명단 붙여넣기']" :key="mode" :disabled="busy"
          :aria-pressed="method === mode" class="min-h-11 flex-1 rounded-lg font-bold"
          :class="method === mode ? 'bg-blue-600 text-white' : 'text-slate-700'" @click="method = mode">{{ mode }}</button>
      </div>
      <template v-if="method === '목장별 입력'">
        <div v-if="drafts.length" class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-slate-600">이름은 쉼표나 줄바꿈으로 구분하세요. 빈 목장은 건너뜁니다.</p>
          <div class="flex flex-wrap gap-2" v-if="parts.length > 1">
            <button v-for="part in parts" :key="part" :data-dept="drafts.find(d => d.part === part).departmentId" type="button" class="rounded-lg border px-3 py-2 font-bold text-slate-800"
              @click="jumpTo(drafts.find(d => d.part === part))">{{ part }} 바로가기</button>
          </div>
        </div>
        <p v-else>등록된 목장이 없습니다. 명단 붙여넣기로 새 목장을 추가할 수 있습니다.</p>
        <fieldset v-for="(draft, index) in drafts" :key="draft.id" :data-dept="draft.departmentId" :disabled="busy"
          :ref="el => rememberCard(draft.id, el)" class="roster-card"
          :class="{ 'has-issue': plan.feedback.get(draft.id)?.issue, ready: plan.feedback.get(draft.id)?.count }">
          <legend class="sr-only">{{ draft.label }}</legend>
          <div class="space-y-2">
            <div class="flex flex-wrap items-baseline gap-x-2">
              <strong class="text-base">{{ draft.label }}</strong>
              <span class="text-xs text-slate-500">{{ draft.teacher }}</span>
            </div>
            <div class="flex flex-wrap gap-2">
              <div role="radiogroup" aria-label="학년" class="choices">
                <label v-for="grade in ['초5','초6']" :key="grade" class="choice">
                  <input v-model="draft.grade" type="radio" :name="'grade-' + draft.id" :value="grade" />
                  {{ gradeLabel(grade) }}
                </label>
              </div>
              <div role="radiogroup" aria-label="성별" class="choices">
                <label v-for="gender in ['남','여']" :key="gender" class="choice">
                  <input v-model="draft.gender" type="radio" :name="'gender-' + draft.id" :value="gender" />
                  {{ gender }}
                </label>
              </div>
            </div>
          </div>
          <div>
            <div class="mb-1 flex flex-wrap items-center justify-between gap-1 text-xs font-bold">
              <span>학생 이름</span>
              <span v-if="plan.feedback.get(draft.id)?.issue" class="text-rose-700">{{ plan.feedback.get(draft.id).issue }}</span>
              <span v-else-if="plan.feedback.has(draft.id)" class="text-emerald-700">
                추가 {{ plan.feedback.get(draft.id).count }}명
                <span v-if="plan.feedback.get(draft.id).skipped" class="text-amber-700"> · 중복 제외 {{ plan.feedback.get(draft.id).skipped }}명</span>
              </span>
              <span v-else class="font-normal text-slate-500">미입력</span>
            </div>
            <textarea v-model="draft.names" :aria-label="draft.label + ' 학생 이름'" rows="2"
              @keydown.ctrl.enter.prevent="jumpTo(drafts[index + 1])"
              :placeholder="exampleNames"
              class="block w-full rounded-lg border bg-white border-slate-300 p-2 focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
          </div>
        </fieldset>
      </template>
      <template v-else>
        <p>한 줄에 한 목장씩 입력하세요. 마지막 학년과 성별은 그 줄의 모든 학생에게 적용됩니다.</p>
        <p>5학년과 6학년은 <strong>5, 6</strong>으로, 남자와 여자는 <strong>남, 여</strong>로 줄여 쓸 수 있습니다.</p>
        <div class="rounded-xl bg-blue-50 p-3 text-blue-900">
          <strong>입력 예시</strong>
          <p class="mt-1 whitespace-pre-line">{{ example }}</p>
        </div>
        <label class="block font-bold">부, 목장 번호, 학생 이름들, 학년, 성별
          <textarea v-model="input" :placeholder="example" :disabled="busy" rows="7" class="mt-2 block w-full rounded-xl border p-3 font-normal" />
        </label>
        <p>없는 목장은 새로 만듭니다.</p>
      </template>
      <p>같은 목장에서 이름이 같은 학생은 한 번만 등록합니다. 동명이인은 학생 관리에서 따로 추가해주세요.</p>
      <ul v-if="!byClass && plan.issues.length" role="alert" class="text-rose-700">
        <li v-for="issue in plan.issues" :key="issue">{{ issue }}</li>
      </ul>
      <ul v-else-if="!byClass && !busy && !notice" class="max-h-48 divide-y overflow-auto">
        <li v-for="row in plan.rows" :key="row.group.id" :data-dept="row.group.departmentId" class="p-2">
          <strong>{{ row.label }} {{ row.isNew ? '(새 목장)' : '' }}</strong>
          · {{ gradeLabel(row.grade) }} {{ row.gender }} · 추가 {{ row.names.length }}명 · 중복 제외 {{ row.skipped }}명
          <p>{{ row.names.join(', ') }}</p>
        </li>
      </ul>

      <p v-if="error" role="alert" class="text-rose-700">{{ error }}</p>
    </div>
    <template #footer>
      <div class="mr-auto w-full text-sm sm:w-auto" role="status">
        <p v-if="notice" class="font-bold text-emerald-700">{{ notice }}</p>
        <div v-else-if="byClass" class="flex flex-wrap items-center gap-x-3">
          <strong>입력 {{ plan.feedback.size }} / {{ drafts.length }}개 목장</strong>
          <button v-if="firstIssue" type="button" class="font-bold text-rose-700 underline" @click="jumpTo(firstIssue)">
            {{ firstIssue.label }} 확인하기
          </button>
          <span v-else class="hidden text-xs text-slate-500 lg:inline">Ctrl + Enter로 다음 목장 이동</span>
        </div>
        <span v-else>{{ plan.issues.length ? plan.issues.length + '개 행 확인 필요' : plan.rows.length + '개 목장' }}</span>
      </div>
      <button :disabled="busy" @click="visible = false" class="rounded-xl border p-3">닫기</button>
      <button :disabled="busy || plan.issues.length || !plan.count" @click="save" class="rounded-xl bg-blue-600 p-3 text-white disabled:opacity-50">
        {{ busy ? '등록 중…' : plan.count + '명 일괄 등록' }}
      </button>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import Modal from './Modal.vue';
import { useChurchStore } from '../stores/churchStore';
import { planClassDrafts, planGroupRoster } from '../utils/groupRoster.js';
import { gradeLabel } from '../utils/studentFields.js';

const exampleNames = '김아무개, 이아무개, 박아무개';
const example = `1,1, ${exampleNames}, 5, 남
1,2, ${exampleNames}, 6, 여`;
const church = useChurchStore();
const visible = ref(false);
const busy = ref(false);
const input = ref('');
const notice = ref('');
const error = ref('');
const show = computed({ get: () => visible.value, set: value => { if (!busy.value) visible.value = value; } });
const drafts = ref([]);
const method = ref('목장별 입력');
const byClass = computed(() => method.value === '목장별 입력');
const parts = computed(() => [...new Set(drafts.value.map(draft => draft.part))]);
const cards = new Map();
function rememberCard(id, element) {
  if (element) cards.set(id, element);
  else cards.delete(id);
}
function jumpTo(draft) {
  const card = cards.get(draft?.id);
  if (!card) return;
  card.scrollIntoView({ block: 'center' });
  const target = !draft.grade ? 'input' : !draft.gender ? 'input[value="남"]' : 'textarea';
  card.querySelector(target)?.focus({ preventScroll: true });
}
const firstIssue = computed(() => drafts.value.find(draft => plan.value.feedback?.get(draft.id)?.issue));
const plan = computed(() => byClass.value
  ? planClassDrafts(drafts.value, church.currentGroups, church.students)
  : planGroupRoster(input.value, church.currentYear, church.groups, church.students));

function openRoster() {
  if (busy.value) return;
  const previous = new Map(drafts.value.filter(draft => draft.names.trim()).map(draft => [draft.id, draft]));
  drafts.value = church.currentGroups.map(group => ({
    names: '', grade: '', gender: '', ...previous.get(group.id),
    id: group.id, departmentId: group.departmentId, part: group.departmentName, label: group.departmentName + ' ' + group.name, teacher: group.teacherName || '미배정'
  }));
  if (!drafts.value.length) method.value = '명단 붙여넣기';
  visible.value = true;
}
watch([input, drafts, method], () => { notice.value = ''; error.value = ''; }, { deep: true, flush: 'sync' });
watch(() => church.currentYear, () => {
  visible.value = false;
  drafts.value = [];
  method.value = '목장별 입력';
  input.value = notice.value = error.value = '';
});

async function save() {
  if (busy.value || plan.value.issues.length || !plan.value.count) return;
  const year = church.currentYear;
  busy.value = true;
  error.value = notice.value = '';
  let saved = 0;
  try {
    await church.initChurchData({ preserveSelectedYear: true });
    if (year !== church.currentYear || plan.value.issues.length) return;
    for (const row of plan.value.rows) {
      if (!row.names.length) continue;
      await church.importGroupStudents(row);
      saved += row.names.length;
      if (year !== church.currentYear) return;
    }
    if (method.value === '목장별 입력') {
      for (const draft of drafts.value) draft.names = '';
    } else input.value = '';
    notice.value = saved + '명을 등록했습니다.';
  } catch (err) {
    if (year === church.currentYear) error.value = saved + '명 등록 후 중단되었습니다. ' + err.message;
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.roster-card {
  @apply grid gap-3 rounded-xl border border-slate-200 p-3;
}
@media (min-width: 820px) {
  .roster-card { grid-template-columns: 20rem minmax(0, 1fr); gap: 1.25rem; }
}
.roster-card[data-dept="part2"] .choice:has(:checked) { @apply border-emerald-300 text-emerald-800; }
.roster-card.has-issue { @apply border-rose-300; }
.roster-card textarea { @apply bg-white; }
.roster-card:focus-within { @apply ring-2 ring-blue-200; }
.choices { @apply flex grow gap-1 rounded-xl bg-slate-100 p-1; }
.choice {
  @apply flex min-h-11 grow cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-transparent px-2 font-bold;
}
.choice:has(:checked) {
  @apply border-blue-300 bg-white text-blue-800 shadow-sm;
}
</style>
