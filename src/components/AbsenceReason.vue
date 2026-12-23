<template>
  <p v-if="store.isReadOnly && reason" class="mt-1 whitespace-normal break-all text-sm font-medium text-amber-800">
    결석 사유 · {{ reason }}
  </p>
  <label v-else-if="!store.isReadOnly" class="mt-2 block min-w-40 text-xs font-bold text-red-600">
    결석 사유 (선택)
    <input v-model="draft" type="text" :aria-label="student.name + ' 결석 사유'"
      placeholder="사유 입력" :disabled="submitting || store.isBatchSaving"
      class="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-blue-500"
      @keydown.enter.prevent="!$event.isComposing && $event.target.blur()"
      @change="save($event.target.value)" />
  </label>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useAttendanceStore } from '../stores/attendanceStore';

const props = defineProps({ student: Object, submitting: Boolean });
const emit = defineEmits(['save']);
const store = useAttendanceStore();
const reason = computed(() => store.records[props.student.id]?.absenceReason || '');
const draft = ref(reason.value);
watch(reason, value => { draft.value = value; });

function save(value) {
  draft.value = value.trim();
  if (draft.value !== reason.value) emit('save', draft.value);
}
</script>
