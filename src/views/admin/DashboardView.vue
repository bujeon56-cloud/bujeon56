<template>
  <div class="space-y-5">
    <!-- Top Filter Bar: Date & Part Filter -->
    <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
      <!-- Sunday Date Picker & Prev/Next -->
      <div class="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-start">
        <button
          @click="changeSunday(-7)"
          :disabled="sundayIndex <= 0"
          class="shrink-0 rounded-xl bg-slate-100 p-2 text-slate-700 transition hover:bg-slate-200"
          title="이전 주"
        >
          <ChevronLeft class="w-4 h-4" />
        </button>

        <div class="flex min-w-0 items-center gap-1 sm:gap-2">
          <Calendar class="hidden h-4 w-4 shrink-0 text-indigo-600 sm:block" />
          <select aria-label="출석 통계 일요일 선택" :value="attendanceStore.selectedDate" @change="onDateSelect" class="font-bold text-sm text-slate-800 bg-transparent focus:outline-none cursor-pointer">
            <option v-for="date in availableSundays" :key="date" :value="date">{{ date }}</option>
          </select>
          <span class="shrink-0 whitespace-nowrap rounded-md bg-blue-50 px-1 py-0.5 text-xs font-semibold text-blue-600 sm:px-2">
            {{ getDayLabel(attendanceStore.selectedDate) }}
          </span>
        </div>

        <button
          @click="changeSunday(7)"
          :disabled="sundayIndex >= availableSundays.length - 1"
          class="shrink-0 rounded-xl bg-slate-100 p-2 text-slate-700 transition hover:bg-slate-200"
          title="다음 주"
        >
          <ChevronRight class="w-4 h-4" />
        </button>
      </div>

      <!-- Department Filter Buttons -->
      <div class="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-end">
        <button
          @click="selectedDept = 'all'"
          class="px-3 py-1.5 rounded-xl text-xs font-bold transition"
          :class="selectedDept === 'all' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
        >
          전체 (1부+2부)
        </button>
        <button
          @click="selectedDept = 'part1'"
          class="px-3 py-1.5 rounded-xl text-xs font-bold transition"
          :class="selectedDept === 'part1' ? 'bg-blue-600 text-white shadow-sm' : 'bg-blue-50 text-blue-800 hover:bg-blue-100'"
        >
          1부 ({{ church.part1Groups.length }}목장)
        </button>
        <button
          @click="selectedDept = 'part2'"
          class="px-3 py-1.5 rounded-xl text-xs font-bold transition"
          :class="selectedDept === 'part2' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'"
        >
          2부 ({{ church.part2Groups.length }}목장)
        </button>
      </div>
    </div>

    <p v-if="attendanceStore.loading" role="status" class="text-sm text-slate-600">선택한 주일의 출석 통계를 불러오는 중입니다.</p>
    <p v-else-if="attendanceStore.statsError" role="alert" class="text-sm text-rose-700">출석 통계를 불러오지 못했습니다. 새로고침으로 다시 시도해 주세요.</p>

    <!-- Church Overall Stats Summary Grid -->
    <div class="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
      <!-- Total Attendance Card -->
      <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-400">전체 출석 인원</div>
          <div class="text-2xl font-black text-indigo-600 mt-0.5">
            {{ totalAttended }}<span class="text-xs font-bold text-slate-500"> / {{ totalStudents }}명</span>
          </div>
          <div class="text-[11px] font-medium text-slate-400 mt-1">
            출석률 <strong class="text-slate-800">{{ overallRate }}%</strong>
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold flex-shrink-0">
          <UserCheck class="w-5 h-5" />
        </div>
      </div>

      <!-- Part 1 Attendance Card -->
      <div data-dept="part1" class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-400">1부 출석 인원</div>
          <div class="text-2xl font-black text-blue-600 mt-0.5">
            {{ part1Attended }}<span class="text-xs font-bold text-slate-500"> / {{ part1Total }}명</span>
          </div>
          <div class="text-[11px] font-medium text-slate-400 mt-1">
            출석률 <strong class="text-slate-800">{{ part1Rate }}%</strong> ({{ church.part1Groups.length }}개 목장)
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold flex-shrink-0">
          <Church class="w-5 h-5" />
        </div>
      </div>

      <!-- Part 2 Attendance Card -->
      <div data-dept="part2" class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-400">2부 출석 인원</div>
          <div class="text-2xl font-black text-emerald-600 mt-0.5">
            {{ part2Attended }}<span class="text-xs font-bold text-slate-500"> / {{ part2Total }}명</span>
          </div>
          <div class="text-[11px] font-medium text-slate-400 mt-1">
            출석률 <strong class="text-slate-800">{{ part2Rate }}%</strong> ({{ church.part2Groups.length }}개 목장)
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold flex-shrink-0">
          <Church class="w-5 h-5" />
        </div>
      </div>

      <!-- Part 1 & 2 Submission Status Card (Separated by Department) -->
      <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-400">전체 제출 현황</div>
          <div class="text-2xl font-black text-emerald-600 mt-0.5">
            {{ submittedGroupCount }}<span class="text-xs font-bold text-slate-500"> / {{ displayGroups.length }}목장</span>
          </div>
          <div class="text-[11px] font-medium text-slate-400 mt-1">
            전체 제출률 <strong class="text-slate-800">{{ submissionRate }}%</strong>
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold flex-shrink-0">
          <CheckCircle2 class="w-5 h-5" />
        </div>
      </div>
    </div>

    <!-- Department-Specific Submission Status Cards (Requested: 각 부서별로 나오도록) -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <!-- 1부 제출 현황 Card -->
      <div data-dept="part1" class="p-4 sm:p-5 rounded-2xl border border-blue-200/80 shadow-xs flex items-center justify-between">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 text-[10px] font-black rounded-md bg-blue-600 text-white">
              소년부 1부
            </span>
            <span class="text-xs font-black text-slate-700">출석부 제출 현황</span>
          </div>
          <div class="text-2xl sm:text-3xl font-black text-blue-700">
            {{ part1SubmittedCount }}<span class="text-sm font-bold text-slate-400"> / {{ church.part1Groups.length }}개 목장 제출됨</span>
          </div>
          <div class="text-xs text-slate-500">
            1부 제출률 <strong class="text-blue-700 font-bold">{{ part1SubmissionRate }}%</strong>
            <span class="text-slate-400 ml-1">({{ church.part1Groups.length - part1SubmittedCount }}개 목장 미제출)</span>
          </div>
        </div>
        <div class="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center font-black flex-shrink-0">
          <CheckCircle2 class="w-6 h-6" />
        </div>
      </div>

      <!-- 2부 제출 현황 Card -->
      <div data-dept="part2" class="p-4 sm:p-5 rounded-2xl border border-emerald-200/80 shadow-xs flex items-center justify-between">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 text-[10px] font-black rounded-md bg-emerald-600 text-white">
              소년부 2부
            </span>
            <span class="text-xs font-black text-slate-700">출석부 제출 현황</span>
          </div>
          <div class="text-2xl sm:text-3xl font-black text-emerald-700">
            {{ part2SubmittedCount }}<span class="text-sm font-bold text-slate-400"> / {{ church.part2Groups.length }}개 목장 제출됨</span>
          </div>
          <div class="text-xs text-slate-500">
            2부 제출률 <strong class="text-emerald-700 font-bold">{{ part2SubmissionRate }}%</strong>
            <span class="text-slate-400 ml-1">({{ church.part2Groups.length - part2SubmittedCount }}개 목장 미제출)</span>
          </div>
        </div>
        <div class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-black flex-shrink-0">
          <CheckCircle2 class="w-6 h-6" />
        </div>
      </div>
    </div>


    <div role="tablist" aria-label="출석 통계 보기" class="flex gap-1 border-b-2 border-slate-200">
      <button v-for="(label, index) in ['목장별 현황', '출석 학생 전체']" :key="label"
        type="button" role="tab" :id="'stats-tab-'+index" :aria-controls="'stats-panel-'+index"
        :aria-selected="statsTab===index" :tabindex="statsTab===index ? 0 : -1"
        class="-mb-0.5 flex-1 border-b-4 px-4 py-3 text-sm font-bold sm:flex-none"
        :class="statsTab===index ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'"
        @click="statsTab=index" @keydown.left.prevent="switchStatsTab" @keydown.right.prevent="switchStatsTab">
        {{ label }}
      </button>
    </div>

    <section v-if="statsTab===1" id="stats-panel-1" role="tabpanel" aria-labelledby="stats-tab-1"
      class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header class="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 p-4">
        <h2 class="text-sm font-extrabold text-slate-800">
          {{ attendanceStore.selectedDate }} 출석 학생
          <span v-if="!attendanceStore.loading && !attendanceStore.statsError" class="ml-1 text-blue-700">{{ presentStudents.length }}명</span>
        </h2>
        <button type="button" aria-label="출석 학생 목록 새로고침" class="rounded-lg p-2 text-slate-600 hover:bg-slate-200" @click="refreshStats">
          <RotateCw class="h-4 w-4" />
        </button>
      </header>
      <p v-if="attendanceStore.loading" class="p-5 text-sm">출석 명단을 불러오는 중입니다.</p>
      <p v-else-if="attendanceStore.statsError" class="p-5 text-sm text-rose-700">명단을 불러오지 못했습니다. 새로고침해 주세요.</p>
      <p v-else-if="!presentStudents.length" class="p-5 text-sm text-slate-600">선택한 날짜와 부서에 출석한 학생이 없습니다.</p>
      <table v-else class="w-full table-fixed text-left text-xs sm:text-sm">
        <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
          <tr>
            <th scope="col" class="px-2 py-3 sm:px-5">목장</th>
            <th scope="col" class="px-2 py-3 sm:px-5">학생 이름</th>
            <th scope="col" class="px-2 py-3 sm:px-5">담임 선생님</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="{student,group,newcomer} in presentStudents" :key="student.id">
            <td class="px-2 py-3 font-bold sm:px-5">
              <span class="mr-1 inline-block rounded px-1 py-0.5 text-xs" :class="group.departmentId==='part1' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'">{{ group.departmentName }}</span>
              {{ group.name }}
            </td>
            <td class="break-words px-2 py-3 font-bold text-slate-900 sm:px-5">
              {{ student.name }}
              <span v-if="newcomer" class="inline-block rounded bg-amber-100 px-1.5 text-xs text-amber-900">새친구</span>
            </td>
            <td class="break-words px-2 py-3 text-slate-600 sm:px-5">{{ getFormattedTeacherName(group.teacherName) }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- Group-by-Group Attendance Statistics Table -->
    <div v-show="statsTab===0" id="stats-panel-0" role="tabpanel" aria-labelledby="stats-tab-0" class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 p-4">
        <div class="font-extrabold text-sm text-slate-800 flex items-center gap-2">
          <span>각 목장별 출석 및 체크 항목 현황</span>
          <span class="text-xs font-normal text-slate-400">({{ tableGroups.length }}개 목장)</span>
        </div>

        <div class="flex items-center gap-2">
          <label class="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <input v-model="onlyUnsubmitted" type="checkbox" class="h-4 w-4 accent-blue-600" />
            미제출만 보기
          </label>
          <button
          @click="refreshStats"
          class="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
          title="새로고침"
        >
          <RotateCw class="w-4 h-4" />
          </button>
        </div>
      </div>

      <p v-if="onlyUnsubmitted && !attendanceStore.statsError && !attendanceStore.loading && !tableGroups.length" class="p-4 text-sm text-slate-600">선택한 부서에 미제출 목장이 없습니다.</p>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/70 text-[11px] text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <th class="py-3 px-4 min-w-[120px]">목장 (반)</th>
              <th class="py-3 px-3">담당 선생님</th>
              <th class="py-3 px-3 text-center">총원</th>
              <th class="py-3 px-3 text-center">출석 인원</th>
              <th class="py-3 px-3 min-w-[140px]">출석률</th>
              <!-- Dynamic Check Items columns -->
              <th
                v-for="item in dynamicCheckItems"
                :key="item.id"
                class="py-3 px-3 text-center"
              >
                {{ item.label }}
              </th>
              <th class="py-3 px-4 text-center">제출(마감) 상태</th>
              <th class="py-3 px-3 text-center w-24">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-xs text-slate-700">
            <tr
              v-for="g in tableGroups" :data-dept="g.departmentId"
              :key="g.id"
              class="hover:bg-slate-50/70 transition"
            >
              <!-- Group Name & Department Badge -->
              <td class="py-3.5 px-4">
                <div class="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <span
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded"
                    :class="g.departmentId === 'part1' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'"
                  >
                    {{ g.departmentName }}
                  </span>
                  <span>{{ g.name }}</span>
                </div>
              </td>

              <!-- Teacher Name -->
              <td class="py-3.5 px-3">
                <span class="font-bold text-slate-800">{{ getFormattedTeacherName(g.teacherName) }}</span>
              </td>

              <!-- Students Total -->
              <td class="py-3.5 px-3 text-center font-bold text-slate-700">
                {{ getGroupTotalCount(g.id) }}명
              </td>

              <!-- Attended Count -->
              <td class="py-3.5 px-3 text-center">
                <span class="font-extrabold text-sm text-indigo-600">
                  {{ getGroupAttendedCount(g.id) }}
                </span>
                <span class="text-slate-400 text-[11px]">명</span>
              </td>

              <!-- Rate Progress Bar -->
              <td class="py-3.5 px-3">
                <div class="flex items-center gap-2">
                  <div class="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all duration-300"
                      :class="getGroupRate(g.id) >= 70 ? 'bg-emerald-500' : (getGroupRate(g.id) >= 40 ? 'bg-blue-500' : 'bg-amber-400')"
                      :style="{ width: getGroupRate(g.id) + '%' }"
                    ></div>
                  </div>
                  <span class="font-bold text-xs w-9 text-right text-slate-700">
                    {{ getGroupRate(g.id) }}%
                  </span>
                </div>
              </td>

              <!-- Dynamic Check Items counts -->
              <td
                v-for="item in dynamicCheckItems"
                :key="item.id"
                class="py-3.5 px-3 text-center font-semibold text-slate-600"
              >
                {{ getGroupItemCheckCount(g.id, item.id) }}명
              </td>

              <!-- Submission Status -->
              <td class="py-3.5 px-4 text-center">
                <span
                  v-if="isGroupSubmitted(g.id)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                >
                  <CheckCircle class="w-3.5 h-3.5 text-emerald-600" />
                  제출 완료
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-500"
                >
                  <Clock class="w-3.5 h-3.5" />
                  미제출
                </span>
              </td>

              <!-- Admin Action Buttons (Inspect & Unlock) -->
              <td class="py-3.5 px-3 text-center">
                <div class="flex items-center justify-center gap-1">
                  <!-- Unlock button if submitted -->
                  <button
                    v-if="isGroupSubmitted(g.id)"
                    @click="unlockGroupAttendance(g)"
                    class="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition cursor-pointer"
                    title="마감 잠금 해제 (수정 허용)"
                  >
                    <Unlock class="w-3.5 h-3.5" />
                  </button>

                  <!-- View/Edit Attendance Modal -->
                  <button
                    @click="openInspectModal(g)"
                    class="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                    title="출석부 확인 및 수정"
                  >
                    <Eye class="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Admin Inspect Attendance Modal -->
    <Modal v-model="showInspectModal" :max-width="1040" :title="inspectingGroup ? `${inspectingGroup.departmentName} ${inspectingGroup.name} 출석부 상세` : ''">
      <div v-if="inspectingGroup" class="space-y-4">
        <div class="flex items-center justify-between text-xs pb-2 border-b border-slate-100">
          <div>담당: <strong class="text-slate-800">{{ getFormattedTeacherName(inspectingGroup.teacherName) }}</strong></div>
          <div>기준 일자: <strong class="text-indigo-600">{{ attendanceStore.selectedDate }}</strong></div>
        </div>

        <!-- Student attendance -->
        <p class="text-xs text-indigo-700">관리자는 마감된 출석부도 수정할 수 있습니다. 저장해도 제출·마감 상태는 유지됩니다.</p>
        <p v-if="inspectLoading" role="status" class="text-sm">출석부를 불러오는 중…</p>
        <p v-if="inspectError" role="alert" class="text-sm text-rose-700">{{ inspectError }}</p>
        <p v-if="inspectNotice" role="status" class="text-sm text-emerald-700">{{ inspectNotice }}</p>
        <details v-if="inspectContext" class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <summary class="cursor-pointer font-bold">관리자 수정 이력</summary>
          <p v-if="historyError" class="mt-2 text-rose-700">수정 이력을 불러오지 못했습니다.</p>
          <p v-else-if="inspectLoading" class="mt-2">불러오는 중…</p>
          <p v-else-if="!inspectHistory.length" class="mt-2">기록된 수정 내역이 없습니다.</p>
          <ol v-else class="mt-2 space-y-2">
            <li v-for="entry in inspectHistory" :key="entry.id" class="rounded-lg bg-white p-2">
              <p class="font-bold">{{ church.teachers.find(user => user.id === entry.actorId)?.name || '관리자' }} · {{ historyDate.format(new Date(entry.timestamp)) }}</p>
              <ul class="mt-1 space-y-1">
                <li v-for="(edit, index) in entry.edits" :key="index">
                  {{ inspectingStudents.find(student => student.id === edit.studentId)?.name || '이전 학생' }} ·
                  {{ church.checkItems.find(item => item.id === edit.itemId)?.label || edit.itemId }}:
                  {{ formatEditValue(edit.before) }} → {{ formatEditValue(edit.after) }}
                </li>
                <li v-if="entry.notes" class="whitespace-pre-wrap break-words">메모: {{ entry.notes.before || '(없음)' }} → {{ entry.notes.after || '(없음)' }}</li>
              </ul>
            </li>
          </ol>
        </details>
        <div v-if="inspectContext && !inspectLoading" class="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <article v-for="s in inspectingStudents" :key="s.id"
            class="min-w-0 space-y-3 rounded-xl border-2 bg-white p-3"
            :class="inspectChanges[s.id] ? 'border-blue-500' : 'border-slate-200'">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="break-all text-base font-bold text-slate-900">{{ s.name }}</h3>
              <span v-if="inspectChanges[s.id]" class="text-xs font-bold text-blue-700">저장 전</span>
            </div>
            <div class="flex flex-wrap gap-2">
              <label v-for="item in inspectChecks" :key="item.id"
                class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border-2 border-slate-300 px-3 text-sm font-bold text-slate-700 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-800">
                <input type="checkbox" class="h-5 w-5 shrink-0 accent-blue-600"
                  :checked="item.id === 'attendance' ? studentAttended(s, attendanceStore.selectedDate, inspectingRecords) : !!inspectingRecords[s.id]?.[item.id]"
                  :disabled="inspectSaving || !auth.isAdmin" :aria-label="s.name + ' ' + item.label"
                  @change="setInspectCheck(s.id, item.id, $event.target.checked)" />
                {{ item.label }}
              </label>
            </div>
            <p v-if="!studentAttended(s, attendanceStore.selectedDate, inspectingRecords) && inspectingRecords[s.id]?.absenceReason"
              class="break-all rounded-lg bg-red-50 p-2 text-sm text-black">
              <span class="font-bold text-red-600">결석 사유</span> · {{ inspectingRecords[s.id].absenceReason }}
            </p>
            <div v-for="item in inspectDayItems" :key="item.id">
              <p class="mb-1 text-sm font-bold text-slate-700">{{ item.label }}</p>
              <AttendanceDaySelect :value="inspectingRecords[s.id]?.[item.id]"
                :max-days="checkItemMaxDays(item)" :label="s.name + ' ' + item.label"
                :disabled="inspectSaving || !auth.isAdmin"
                @change="setInspectCheck(s.id, item.id, $event)" />
            </div>
          </article>
          <p v-if="!inspectingStudents.length" class="text-sm text-slate-500">등록된 학생이 없습니다.</p>
        </div>

        <NewcomerAttendance v-if="inspectContext" :key="inspectContext.groupId + inspectContext.date"
          stacked :group-id="inspectContext.groupId" :date="inspectContext.date"
          :disabled="inspectLoading || inspectSaving || !auth.isAdmin" />

        <label v-if="inspectingSubmission" class="block text-xs font-bold text-indigo-600">선생님 메모/기도제목
          <textarea v-model="inspectNotes" :disabled="inspectLoading || inspectSaving" rows="3" class="block w-full mt-2 border rounded-xl p-3 text-slate-700 font-normal" />
        </label>
      </div>

      <template #footer>
        <button
          v-if="inspectingGroup && isGroupSubmitted(inspectingGroup.id)"
          :disabled="inspectLoading || inspectSaving"
          @click="unlockGroupAttendance(inspectingGroup)"
          class="px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-xl border border-amber-200 mr-auto flex items-center gap-1 cursor-pointer"
        >
          <Unlock class="w-3.5 h-3.5" />
          <span>마감 잠금 해제</span>
        </button>
        <button
          @click="showInspectModal = false"
          :disabled="inspectSaving"
          class="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
        >
          닫기
        </button>
        <button @click="saveInspect" :disabled="!auth.isAdmin || inspectLoading || inspectSaving || !inspectDirty" class="px-4 py-2 text-xs font-bold bg-blue-600 text-white rounded-xl disabled:opacity-40">{{ inspectSaving ? '저장 중…' : '저장' }}</button>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import AttendanceDaySelect from '../../components/AttendanceDaySelect.vue';
import NewcomerAttendance from '../../components/NewcomerAttendance.vue';
import { studentAttended, isOnAttendanceRoster } from '../../utils/newcomers.js';
import { compareStudentNames } from '../../utils/studentFields.js';
import { checkCount, checkItemMaxDays } from '../../utils/attendanceChecks.js';
import { ref, shallowRef, computed, watch } from 'vue';
import { useChurchStore } from '../../stores/churchStore';
import { useAttendanceStore } from '../../stores/attendanceStore';
import { formatTeacherName, DBService } from '../../api/storage';
import { useAuthStore, authErrorMessage } from '../../stores/authStore';
import Modal from '../../components/Modal.vue';
import { sundaysInYear, sundayForYear, isSunday } from '../../utils/sundays.js';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  Church,
  CheckCircle2,
  CheckCircle,
  Clock,
  RotateCw,
  Unlock,
  Eye
} from 'lucide-vue-next';

const church = useChurchStore();
const auth = useAuthStore();
const attendanceStore = useAttendanceStore();
attendanceStore.resetDefaultDate(church.currentYear);
watch(()=>church.currentYear,year=>attendanceStore.resetDefaultDate(year));

const availableSundays = computed(() => sundaysInYear(church.currentYear));
const sundayIndex = computed(() => availableSundays.value.indexOf(attendanceStore.selectedDate));
const selectedDept = ref('all'); // 'all', 'part1', 'part2'
const onlyUnsubmitted = ref(false);
const inspectHistory = ref([]);
const historyError = ref(false);
const historyDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' });
const formatEditValue = value => value === null ? '기록 없음' : typeof value === 'boolean' ? value ? '체크' : '체크 해제' : `${value}일`;
const inspectVisible = ref(false);
const inspectSaving = ref(false);
const showInspectModal = computed({get:()=>inspectVisible.value,set:value=>{if(!inspectSaving.value)inspectVisible.value=value;}});
const inspectLoading = ref(false), inspectError = ref(''), inspectNotice = ref('');
const inspectOriginal = ref({}), inspectNotes = ref('');
const inspectContext = shallowRef(null);
const inspectingGroup = ref(null);
const inspectingRecords = ref({});
const inspectingSubmission = ref(null);
watch([()=>church.currentYear,()=>attendanceStore.selectedDate],()=>{
  inspectVisible.value=false;inspectContext.value=null;
});
const inspectChecks = computed(() => church.activeCheckItems.filter(item => !checkItemMaxDays(item)));
const inspectDayItems = computed(() => church.activeCheckItems.filter(item => checkItemMaxDays(item)));
const inspectChanges = computed(()=>{
  const changes={};
  for(const student of inspectingStudents.value)for(const item of church.activeCheckItems){
    if (item.id === 'attendance') {
      const current = studentAttended(student, attendanceStore.selectedDate, inspectingRecords.value);
      const original = studentAttended(student, attendanceStore.selectedDate, inspectOriginal.value);
      if (current !== original) (changes[student.id] ||= {}).attendance = current;
      continue;
    }
    const current = inspectingRecords.value[student.id]?.[item.id];
    const original = inspectOriginal.value[student.id]?.[item.id];
    const normalize = checkItemMaxDays(item) ? checkCount : Boolean;
    if (normalize(current) !== normalize(original)) (changes[student.id] ||= {})[item.id] = normalize(current);
  }
  return changes;
});
const inspectDirty = computed(()=>Object.keys(inspectChanges.value).length>0 || (!!inspectingSubmission.value && inspectNotes.value!==(inspectingSubmission.value.notes || '')));
function setInspectCheck(studentId,itemId,value){
  if(inspectLoading.value || inspectSaving.value || !inspectContext.value || !auth.isAdmin)return;
  inspectingRecords.value[studentId]={...inspectingRecords.value[studentId],[itemId]:value};
  inspectNotice.value='';
}

const getFormattedTeacherName = (name) => {
  if (!name || name === '미배정') return '미배정';
  return formatTeacherName(name);
};

const dynamicCheckItems = computed(() => {
  return church.activeCheckItems.filter(item => item.id !== 'attendance');
});

const displayGroups = computed(() => {
  return selectedDept.value === 'part1' ? church.part1Groups
    : selectedDept.value === 'part2' ? church.part2Groups : church.currentGroups;
});
const tableGroups = computed(() => {
  if (!onlyUnsubmitted.value) return displayGroups.value;
  if (attendanceStore.statsError || attendanceStore.loading) return [];
  return displayGroups.value.filter(group => !isGroupSubmitted(group.id));
});

const loadStats = async () => {
  if (!church.initialized) {
    await church.initChurchData();
  }
  const sunday = sundayForYear(church.currentYear, attendanceStore.selectedDate);
  if (sunday !== attendanceStore.selectedDate) { attendanceStore.setDate(sunday); return; }
  await attendanceStore.loadAllGroupsStatsForDate(church.currentYear, church.currentGroups);
};

const statsTab = ref(0);
watch([() => attendanceStore.selectedDate, () => church.currentYear, statsTab], loadStats, { immediate: true });

const refreshStats = () => loadStats();

const getDayLabel = () => '일요일';

const changeSunday = dayOffset => {
  const next = availableSundays.value[sundayIndex.value + (dayOffset < 0 ? -1 : 1)];
  if (next) attendanceStore.setDate(next);
};

const onDateSelect = event => {
  const value = event.target.value;
  if (isSunday(value) && availableSundays.value.includes(value)) attendanceStore.setDate(value);
  else event.target.value = attendanceStore.selectedDate;
};

// Group Calculation Helpers
const getGroupStudents = (groupId) => {
  return church.getStudentsByGroup(groupId, attendanceStore.selectedDate);
};

const getGroupStatsStudents = groupId => church.getAttendanceStatsStudentsByGroup(groupId, attendanceStore.selectedDate);

function switchStatsTab(event) {
  statsTab.value = 1 - statsTab.value;
  event.currentTarget.parentElement.children[statsTab.value].focus();
}
const presentStudents = computed(() => {
  const date = attendanceStore.selectedDate;
  return displayGroups.value.flatMap(group => {
    const records = attendanceStore.allDateAttendances[group.id] || {};
    return getGroupStatsStudents(group.id)
      .filter(student => studentAttended(student, date, records))
      .sort(compareStudentNames)
      .map(student => ({ student, group, newcomer: !isOnAttendanceRoster(student, date) }));
  });
});

const getGroupTotalCount = (groupId) => {
  return getGroupStatsStudents(groupId).length;
};

const getGroupAttendedCount = (groupId) => {
  const records = attendanceStore.allDateAttendances[groupId] || {};
  const students = getGroupStatsStudents(groupId);
  return students.filter(student => studentAttended(student, attendanceStore.selectedDate, records)).length;
};

const getGroupRate = (groupId) => {
  const total = getGroupTotalCount(groupId);
  if (total === 0) return 0;
  return Math.round((getGroupAttendedCount(groupId) / total) * 100);
};

const getGroupItemCheckCount = (groupId, itemId) => {
  const records = attendanceStore.allDateAttendances[groupId] || {};
  const students = getGroupStudents(groupId);
  return students.filter(s => records[s.id]?.[itemId]).length;
};

const isGroupSubmitted = (groupId) => {
  return !!attendanceStore.allDateSubmissions[groupId]?.submitted;
};

// Overall Church Summaries
const totalStudents = computed(() => {
  return displayGroups.value.reduce((acc, g) => acc + getGroupTotalCount(g.id), 0);
});

const totalAttended = computed(() => {
  return displayGroups.value.reduce((acc, g) => acc + getGroupAttendedCount(g.id), 0);
});

const overallRate = computed(() => {
  if (totalStudents.value === 0) return 0;
  return Math.round((totalAttended.value / totalStudents.value) * 100);
});

// Part 1 Summaries
const part1Total = computed(() => {
  return church.part1Groups.reduce((acc, g) => acc + getGroupTotalCount(g.id), 0);
});

const part1Attended = computed(() => {
  return church.part1Groups.reduce((acc, g) => acc + getGroupAttendedCount(g.id), 0);
});

const part1Rate = computed(() => {
  if (part1Total.value === 0) return 0;
  return Math.round((part1Attended.value / part1Total.value) * 100);
});

// Part 2 Summaries
const part2Total = computed(() => {
  return church.part2Groups.reduce((acc, g) => acc + getGroupTotalCount(g.id), 0);
});

const part2Attended = computed(() => {
  return church.part2Groups.reduce((acc, g) => acc + getGroupAttendedCount(g.id), 0);
});

const part2Rate = computed(() => {
  if (part2Total.value === 0) return 0;
  return Math.round((part2Attended.value / part2Total.value) * 100);
});

// Submission Summaries
const submittedGroupCount = computed(() => {
  return displayGroups.value.filter(g => isGroupSubmitted(g.id)).length;
});

const submissionRate = computed(() => {
  if (displayGroups.value.length === 0) return 0;
  return Math.round((submittedGroupCount.value / displayGroups.value.length) * 100);
});

// Part 1 & Part 2 Submissions (Requested: 각 부서별로 나오도록)
const part1SubmittedCount = computed(() => {
  return church.part1Groups.filter(g => isGroupSubmitted(g.id)).length;
});

const part1SubmissionRate = computed(() => {
  if (church.part1Groups.length === 0) return 0;
  return Math.round((part1SubmittedCount.value / church.part1Groups.length) * 100);
});

const part2SubmittedCount = computed(() => {
  return church.part2Groups.filter(g => isGroupSubmitted(g.id)).length;
});

const part2SubmissionRate = computed(() => {
  if (church.part2Groups.length === 0) return 0;
  return Math.round((part2SubmittedCount.value / church.part2Groups.length) * 100);
});

// Unlock Group Attendance
const unlockGroupAttendance = async (group) => {
  if (confirm(`'${group.departmentName} ${group.name}'의 출석 마감을 해제하시겠습니까? 선생님이 다시 수정할 수 있게 됩니다.`)) {
    await attendanceStore.unlockGroup(church.currentYear, group.id);
    await refreshStats();
    if (showInspectModal.value) {
      showInspectModal.value = false;
    }
  }
};

// Inspect Modal
const openInspectModal = async (group) => {
  if(inspectSaving.value)return;
  const context={year:church.currentYear,date:attendanceStore.selectedDate,groupId:group.id};
  inspectContext.value=context;
  inspectHistory.value = [];
  historyError.value = false;
  void loadInspectHistory(context);
  inspectingGroup.value = group;
  inspectingRecords.value={};inspectOriginal.value={};inspectingSubmission.value=null;inspectNotes.value='';
  inspectLoading.value=true;inspectError.value='';inspectNotice.value='';
  showInspectModal.value = true;
  try{
    const [records,submission]=await Promise.all([DBService.getGroupAttendance(context.year,context.date,group.id),DBService.getSubmissionStatus(context.year,context.date,group.id)]);
    if(inspectContext.value!==context)return;
    inspectOriginal.value=records || {};
    inspectingRecords.value=JSON.parse(JSON.stringify(records || {}));
    inspectingSubmission.value=submission;inspectNotes.value=submission?.notes || '';
  }catch(error){if(inspectContext.value===context){inspectError.value=authErrorMessage(error);inspectLoading.value=false;inspectContext.value=null;}}
  finally{if(inspectContext.value===context)inspectLoading.value=false;}
};

async function loadInspectHistory(context) {
  try {
    const rows = await DBService.getAttendanceEditHistory(context.year, context.date, context.groupId);
    if (inspectContext.value === context) inspectHistory.value = rows;
  } catch {
    if (inspectContext.value === context) historyError.value = true;
  }
}

async function saveInspect(){
  if(!auth.isAdmin || inspectLoading.value || inspectSaving.value || !inspectDirty.value || !inspectContext.value)return;
  const context=inspectContext.value;
  const notes=inspectingSubmission.value && inspectNotes.value!==(inspectingSubmission.value.notes || '') ? inspectNotes.value : undefined;
  inspectSaving.value=true;inspectError.value='';inspectNotice.value='';
  try{
    const { year, date, groupId } = context;
    const changes = JSON.parse(JSON.stringify(inspectChanges.value));
    let actorId = auth.user.id;
    try {
      await DBService.getAttendanceEditHistory(year, date, groupId);
    } catch (error) {
      if (error.code !== 'permission-denied') throw error;
      // The Pages deployment can precede the Firestore rules update.
      actorId = undefined;
    }
    const records = await DBService.saveAdminAttendance(year, date, groupId, changes, notes, actorId);
    if(inspectContext.value!==context)return;
    inspectOriginal.value=records;inspectingRecords.value=JSON.parse(JSON.stringify(records));
    attendanceStore.allDateAttendances[context.groupId]=records;
    if(notes!==undefined){
      inspectingSubmission.value={...inspectingSubmission.value,notes};
      attendanceStore.allDateSubmissions[context.groupId]={...attendanceStore.allDateSubmissions[context.groupId],...inspectingSubmission.value};
    }
    inspectNotice.value = actorId
      ? '수정 내용을 저장했습니다.'
      : '수정 내용을 저장했습니다. 수정 이력은 Firestore 규칙 배포 후부터 기록됩니다.';
    historyError.value = false;
    void loadInspectHistory(context);
  }catch(error){if(inspectContext.value===context)inspectError.value=authErrorMessage(error);}
  finally{inspectSaving.value=false;}
}

const inspectingStudents = computed(() => {
  if (!inspectingGroup.value) return [];
  return getGroupStudents(inspectingGroup.value.id);
});
</script>
