<template>
  <div class="teacher-attendance space-y-5 pb-12 text-sm sm:space-y-6 sm:pb-6">
    <!-- Date Navigation Card (Large Touch Controls) -->
    <VCard color="surface" variant="flat" rounded="xl" border class="card-content">
      <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
        <!-- Prev Week Button -->
        <button
          :disabled="!previousWeek"
          @click="selectDate(previousWeek)"
          class="disabled:cursor-not-allowed disabled:opacity-35 w-11 h-11 sm:w-10 sm:h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 transition flex items-center justify-center flex-shrink-0"
          title="지난 주"
          aria-label="지난 주"
        >
          <ChevronLeft class="w-6 h-6 sm:w-5 sm:h-5 text-slate-700" />
        </button>

        <!-- Current Date Center Display -->
        <div class="flex min-w-0 justify-center">
          <label class="relative flex min-h-11 max-w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2 text-center font-bold text-blue-900 focus-within:outline focus-within:outline-2 focus-within:outline-blue-500 sm:gap-2 sm:px-3">
            <Calendar class="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
            <span class="py-1.5 leading-tight tabular-nums" aria-hidden="true">{{ selectedDateLabel }}</span>
            <input
              class="attendance-date-input absolute inset-0 h-full w-full cursor-pointer opacity-0"
              type="date"
              aria-label="출석부 날짜"
              :min="church.currentYear + '-01-01'"
              :max="church.currentYear + '-12-31'"
              :value="attendanceStore.selectedDate"
              @click="$event.target.showPicker?.()"
              @change="onDateSelect"
            />
          </label>
        </div>

        <!-- Next Week Button -->
        <button
          :disabled="!nextWeek"
          @click="selectDate(nextWeek)"
          class="disabled:cursor-not-allowed disabled:opacity-35 w-11 h-11 sm:w-10 sm:h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 transition flex items-center justify-center flex-shrink-0"
          title="다음 주"
          aria-label="다음 주"
        >
          <ChevronRight class="w-6 h-6 sm:w-5 sm:h-5 text-slate-700" />
        </button>
      </div>

      <!-- Realtime Status Banner -->
      <div
        v-if="attendanceStore.isSubmitted || attendanceStore.loading || waitingForConnection || attendanceStore.saveStatus === 'saved'"
        class="mt-3 flex items-center border-t border-slate-100 pt-2.5 text-xs"
      >
        <!-- Status Indicator -->
        <div v-if="attendanceStore.isSubmitted" class="flex items-center gap-1.5 text-amber-700 font-bold bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
          <Lock class="w-3.5 h-3.5 text-amber-600" />
          <span>제출 완료 (수정 불가)</span>
        </div>
        <div v-else role="status" class="flex items-center gap-1.5">
          <span v-if="attendanceStore.loading || waitingForConnection" class="flex items-center gap-1.5 font-bold text-blue-700">
            <LoaderCircle v-if="online" class="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            {{ attendanceStatusLabel }}
          </span>
          <span v-else-if="attendanceStore.saveStatus === 'saved'" class="text-emerald-600 font-bold flex items-center gap-1">
            <CheckCircle2 class="w-4 h-4 text-emerald-500" />
            체크 즉시 저장됨
          </span>
        </div>
      </div>
    </VCard>

    <!-- Quick Stats Cards (Clean & High Legibility) -->
    <div class="grid grid-cols-2 gap-3 sm:gap-4">
      <!-- Total Attendance Card -->
      <VCard color="surface" variant="flat" rounded="xl" border class="card-content !flex items-center justify-between gap-2">
        <div>
          <div class="text-xs font-bold text-slate-400">오늘 출석</div>
          <div class="mt-0.5 text-2xl font-bold tabular-nums text-emerald-600 sm:text-3xl">
            {{ todayAttendedCount }}<span class="text-xs sm:text-sm font-bold text-slate-400"> / {{ groupStudents.length }}명</span>
          </div>
        </div>
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10">
          <UserCheck class="h-5 w-5" aria-hidden="true" />
        </div>
      </VCard>

      <!-- Today Total Talents -->
      <VCard color="surface" variant="flat" rounded="xl" border class="card-content !flex items-center justify-between gap-2">
        <div>
          <div class="text-xs font-bold text-slate-400">오늘 달란트 합계</div>
          <div class="mt-0.5 flex items-center gap-1 text-2xl font-bold tabular-nums text-amber-600 sm:text-3xl">
            <span>+{{ totalTodayTalents }}</span>
            <span class="text-xs sm:text-sm font-bold text-amber-600">점</span>
          </div>
        </div>
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 sm:h-10 sm:w-10">
          <Coins class="h-5 w-5" aria-hidden="true" />
        </div>
      </VCard>
    </div>

    <!-- Quick Action Bar (Mark All) -->
    <div v-if="!attendanceStore.isReadOnly && groupStudents.length > 0" class="flex items-center gap-2">
      <VBtn
        @click="markAllAttendance(true)"
        :disabled="attendanceStore.loading || attendanceStore.saveStatus === 'saving'"
        variant="tonal" height="42" class="min-w-0 flex-1 !border !border-solid !border-current !text-blue-700"
      >
        <template #prepend><CheckCircle2 class="h-4 w-4" aria-hidden="true" /></template>
        <span>학생 전원 출석 체크</span>
      </VBtn>

      <VBtn
        @click="markAllAttendance(false)"
        :disabled="attendanceStore.loading || attendanceStore.saveStatus === 'saving'"
        color="error" variant="outlined" height="42"
        title="이 반의 출석·달란트 전체 체크 해제"
      >
        초기화
      </VBtn>
    </div>

    <div class="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1" role="group" aria-label="출석부 보기 방식">
      <VBtn
        type="button"
        @click="viewMode = 'cards'"
        :aria-pressed="viewMode === 'cards'"
        :variant="viewMode === 'cards' ? 'flat' : 'text'"
        :color="viewMode === 'cards' ? 'primary' : undefined"
      >
        <template #prepend><LayoutGrid class="h-4 w-4" aria-hidden="true" /></template>
        <span>카드</span>
      </VBtn>
      <VBtn
        type="button"
        @click="viewMode = 'table'"
        :aria-pressed="viewMode === 'table'"
        :variant="viewMode === 'table' ? 'flat' : 'text'"
        :color="viewMode === 'table' ? 'primary' : undefined"
      >
        <template #prepend><TableIcon class="h-4 w-4" aria-hidden="true" /></template>
        <span>표</span>
      </VBtn>
    </div>

    <section v-if="attendanceStore.failedChecks.length" aria-label="저장하지 못한 체크" class="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
      <h3 role="alert" class="font-bold text-rose-900">저장하지 못한 항목이 있습니다</h3>
      <ul class="space-y-2">
        <li v-for="failure in attendanceStore.failedChecks" :key="failure.key" class="flex flex-wrap items-center gap-2 text-xs">
          <span class="mr-auto font-medium text-rose-900">
            {{ groupStudents.find(student => student.id === failure.studentId)?.name || '학생' }} ·
            <span v-if="failure.checkItemId === 'absenceReason'" class="break-all">결석 사유 ({{ failure.value || '삭제' }})</span>
            <template v-else>
              {{ church.checkItems.find(item => item.id === failure.checkItemId)?.label || failure.checkItemId }}
              ({{ typeof failure.value === 'number' ? failure.value + '일' : failure.value ? '체크' : '체크 해제' }})
            </template>
          </span>
          <button type="button" class="rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:opacity-50"
            :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.isBatchSaving"
            @click="saveCheck(failure.studentId, failure.checkItemId, failure.value)">재시도</button>
          <button type="button" class="rounded-lg border border-rose-300 px-3 py-2 font-bold text-rose-900"
            @click="attendanceStore.dismissFailedCheck(failure.key)">저장된 값 유지</button>
        </li>
      </ul>
    </section>

    <!-- Empty Students State -->
    <div v-if="groupStudents.length === 0" class="bg-white rounded-3xl border border-slate-200/80 p-8 sm:p-12 text-center shadow-sm">
      <div class="w-16 h-16 bg-blue-50 text-blue-500 rounded-3xl flex items-center justify-center mx-auto mb-3">
        <Users class="w-8 h-8" />
      </div>
      <h4 class="font-extrabold text-slate-800 text-base sm:text-lg">등록된 학생이 없습니다</h4>
      <p class="text-xs sm:text-sm text-slate-500 mt-1 mb-5">
        우리 반 학생을 먼저 등록해주세요.<br/>선생님이 직접 등록할 수 있습니다.
      </p>
      <router-link
        to="/teacher/students"
        class="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-blue-100 active:scale-95 transition"
      >
        <UserPlus class="w-5 h-5" />
        <span>우리 반 학생 등록하기</span>
      </router-link>
    </div>

    <!-- ============================================== -->
    <!-- VIEW MODE 1: MOBILE OPTIMIZED LARGE CARD VIEW  -->
    <!-- (Highly Recommended for Seniors & Smartphones) -->
    <!-- ============================================== -->
    <div v-else-if="viewMode === 'cards'" class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div
        v-for="(student, index) in groupStudents"
        :key="student.id"
        class="bg-white rounded-2xl p-4 border transition shadow-xs flex flex-col gap-3"
        :class="[
          isAttended(student.id)
            ? 'border-emerald-300 bg-gradient-to-r from-emerald-50/40 via-white to-white ring-1 ring-emerald-200'
            : 'border-slate-200/90'
        ]"
      >
        <!-- Card Header: Student Info & Today's Talent Badge -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-3">
            <!-- Student Avatar -->
            <div
              class="w-11 h-11 rounded-2xl flex items-center justify-center font-black text-base shadow-xs flex-shrink-0"
              :class="student.gender === '여' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-700'"
            >
              {{ student.name.charAt(0) }}
            </div>

            <!-- Student Name & Grade -->
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="break-all font-black text-base sm:text-lg text-slate-900 tracking-tight">
                  {{ student.name }}
                </span>
                <span class="text-xs font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
                  {{ gradeLabel(student.grade) }}
                </span>
                <span
                  v-if="isAttended(student.id)"
                  class="text-[11px] font-black px-2 py-0.5 rounded-md bg-emerald-500 text-white flex items-center gap-0.5 animate-scale-up"
                >
                  출석함
                </span>
              </div>
              <div v-if="student.notes" class="text-xs text-slate-500 mt-0.5 line-clamp-1">
                {{ student.notes }}
              </div>
            </div>
          </div>

          <!-- Calculated Today's Talent for this Student -->
          <div class="text-right flex-shrink-0">
            <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-black text-xs sm:text-sm bg-amber-50 text-amber-800 border border-amber-200 shadow-xs">
              <Coins class="w-4 h-4 text-amber-500" />
              <span>+{{ getStudentTodayTalents(student.id) }}점</span>
            </span>
          </div>
        </div>

        <!-- Show the student's activities after attendance is marked. -->
        <div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2 pt-1">
          <template v-for="item in visibleCheckItems(isAttended(student.id))" :key="item.id">
            <div v-if="checkItemMaxDays(item)" class="col-span-full space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span class="text-xs font-black sm:text-sm">{{ item.label }} <span class="text-[11px] text-amber-600">1일당 +{{ item.points }}</span></span>
              <AttendanceDaySelect
                :value="attendanceStore.records[student.id]?.[item.id]"
                :max-days="checkItemMaxDays(item)"
                :label="student.name + ' ' + item.label"
                :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.isBatchSaving || submitting"
                @change="handleDayChange(student.id, item.id, $event)"
              />
            </div>
            <button
              v-else
              type="button"
              :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.isBatchSaving || submitting"
              @click="handleCheckToggle(student.id, item.id)"
              class="min-h-[48px] py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm transition-all duration-150 flex items-center justify-between gap-2 border active:scale-95 disabled:active:scale-100 touch-manipulation cursor-pointer"
              :class="[
                isItemChecked(student.id, item.id)
                  ? getActivePillClass(item.id)
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200/80',
                attendanceStore.isReadOnly ? 'cursor-not-allowed opacity-85' : ''
              ]"
            >
              <div class="flex items-center gap-2">
                <div
                  class="w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs"
                  :class="isItemChecked(student.id, item.id) ? 'bg-[rgb(255_255_255_/_0.3)] text-white' : 'bg-slate-200 text-slate-400'"
                >
                  <Check v-if="isItemChecked(student.id, item.id)" class="w-4 h-4" />
                  <span v-else>•</span>
                </div>
                <span class="tracking-tight">{{ item.label }}</span>
              </div>

              <span
                class="text-[11px] font-bold px-1.5 py-0.5 rounded-md"
                :class="isItemChecked(student.id, item.id) ? 'bg-[rgb(255_255_255_/_0.2)] text-white' : 'text-slate-400'"
              >
                +{{ item.points }}달란트
              </span>
            </button>
          </template>
        </div>
        <AbsenceReason v-if="!isAttended(student.id) && !attendanceStore.loading"
          :student="student" :submitting="submitting" @save="saveCheck(student.id, 'absenceReason', $event)" />
      </div>
    </div>

    <!-- ============================================== -->
    <!-- VIEW MODE 2: TABLE VIEW (For Desktop/Wide screens) -->
    <!-- ============================================== -->
    <div v-else class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div class="overflow-x-auto overscroll-x-contain">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/80 text-xs text-slate-600 font-bold border-b border-slate-200">
              <th class="py-3 px-3 text-center w-10">No</th>
              <th class="py-3 px-4 min-w-[110px]">이름</th>
              <th class="py-3 px-3 text-center" v-for="item in tableCheckItems" :key="item.id">
                <div class="flex flex-col items-center">
                  <span class="font-bold">{{ item.label }}</span>
                  <span class="text-[11px] text-amber-500 font-bold">{{ checkItemMaxDays(item) ? '1일당 ' : '' }}+{{ item.points }}</span>
                </div>
              </th>
              <th class="py-3 px-4 text-center w-24">달란트</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
            <tr
              v-for="(student, index) in groupStudents"
              :key="student.id"
              class="hover:bg-slate-50/80 transition"
              :class="isAttended(student.id) ? 'bg-emerald-50/20' : ''"
            >
              <td class="py-3.5 px-3 text-center font-bold text-slate-400">{{ index + 1 }}</td>
              <td class="py-3.5 px-4 font-black text-slate-900">
                {{ student.name }}
              </td>

              <td
                v-for="item in tableCheckItems"
                :key="item.id"
                class="py-3.5 px-3 text-center"
                :class="checkItemMaxDays(item) ? 'min-w-[14.5rem]' : 'min-w-[4rem]'"
              >
                <AttendanceDaySelect
                  v-if="isAttended(student.id) && checkItemMaxDays(item)"
                  :value="attendanceStore.records[student.id]?.[item.id]"
                  :max-days="checkItemMaxDays(item)"
                  :label="student.name + ' ' + item.label"
                  :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.isBatchSaving || submitting"
                  @change="handleDayChange(student.id, item.id, $event)"
                />
                <button
                  v-else-if="item.id === 'attendance' || isAttended(student.id)"
                  type="button"
                  :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.isBatchSaving || submitting"
                  @click="handleCheckToggle(student.id, item.id)"
                  class="w-10 h-10 rounded-xl inline-flex items-center justify-center transition border cursor-pointer active:scale-95 disabled:cursor-not-allowed"
                  :class="isItemChecked(student.id, item.id) ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-slate-100 text-slate-300 border-slate-200'"
                >
                  <Check v-if="isItemChecked(student.id, item.id)" class="w-5 h-5 stroke-[3]" />
                  <span v-else class="text-xs text-slate-300">•</span>
                </button>
                <AbsenceReason v-if="item.id === 'attendance' && !isAttended(student.id) && !attendanceStore.loading"
                  :student="student" :submitting="submitting" @save="saveCheck(student.id, 'absenceReason', $event)" />
              </td>

              <td class="py-3.5 px-4 text-center font-black text-amber-600">
                +{{ getStudentTodayTalents(student.id) }}점
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <NewcomerAttendance
      v-if="currentGroupId"
      :key="currentGroupId + attendanceStore.selectedDate"
      :group-id="currentGroupId"
      :date="attendanceStore.selectedDate"
      :disabled="attendanceStore.isReadOnly || attendanceStore.loading || submitting"
    />

    <!-- Notes & Submission Footer Card -->
    <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
      <div>
        <label class="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
          <MessageSquare class="w-4 h-4 text-indigo-600" />
          <span>오늘 목장 특이사항 / 기도제목 (선택)</span>
        </label>
        <textarea
          v-model="submissionNotes"
          rows="2"
          :disabled="attendanceStore.isReadOnly || attendanceStore.loading || attendanceStore.saveStatus === 'saving'"
          placeholder="학생의 기도제목이나 심방 필요사항을 적어주시면 목사님과 서기 선생님이 확인합니다."
          class="w-full p-3 text-xs sm:text-sm rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-slate-50 focus:bg-white transition disabled:bg-slate-100 disabled:text-slate-500"
        ></textarea>
      </div>

      <!-- Submit Action Button (Large & Distinct) -->
      <div class="pt-2">
        <!-- When already submitted -->
        <div v-if="attendanceStore.isSubmitted" class="p-3.5 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-2xl text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <CheckCircle class="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <div>
              <div>출석부 제출이 완료되었습니다.</div>
              <div class="text-[11px] text-emerald-700 font-normal">수정이 필요하시면 서기선생님 또는 목사님께 잠금 해제를 요청하세요.</div>
            </div>
          </div>
          <span class="text-xs bg-emerald-200/60 px-2 py-1 rounded-lg font-bold flex-shrink-0">
            {{ formatSubmittedTime }} 제출됨
          </span>
        </div>

        <!-- When not yet submitted: Big High-Visibility Button -->
        <VBtn
          v-else
          @click="openSubmitConfirm"
          block color="primary" variant="flat" height="48"
        >
          <template #prepend><Send class="h-4 w-4" aria-hidden="true" /></template>
          <span>오늘 출석부 최종 제출하기</span>
        </VBtn>
      </div>
    </div>

    <!-- Submit Confirm Modal -->
    <Modal v-model="showSubmitModal" title="출석부 제출 확인">
      <div class="space-y-4 text-xs sm:text-sm text-slate-700">
        <p class="leading-relaxed">
          <strong class="text-slate-900 font-black text-base">{{ currentGroupName }}</strong>의<br/>
          <strong class="text-indigo-600 font-bold">{{ attendanceStore.selectedDate }} (주일)</strong> 출석부를 제출하시겠습니까?
        </p>

        <div class="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-800 space-y-1">
          <div class="font-black flex items-center gap-1.5 text-amber-900">
            <Lock class="w-4 h-4 text-amber-600" />
            제출 후에는 읽기 전용으로 잠깁니다
          </div>
          <div>• 제출 후 수정을 원하실 경우 목사님이나 서기 선생님에게 잠금 해제를 요청하셔야 합니다.</div>
        </div>

        <div class="p-3 bg-slate-50 rounded-xl space-y-1 text-xs">
          <div>• 오늘 출석: <strong class="text-emerald-600 font-bold">{{ todayAttendedCount }}명</strong> / 총 {{ groupStudents.length }}명</div>
          <div>• 총 부여 달란트: <strong class="text-amber-600 font-bold">{{ totalTodayTalents }}점</strong></div>
        </div>
      </div>

      <template #footer>
        <button
          @click="showSubmitModal = false"
          class="px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
        >
          더 수정하기
        </button>
        <button
          @click="executeSubmit"
          :disabled="submitting || attendanceStore.loading || attendanceStore.saveStatus === 'saving' || !!attendanceStore.failedChecks.length"
          class="px-6 py-2.5 text-xs sm:text-sm font-black text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-200 flex items-center gap-2"
        >
          <span v-if="submitting" class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
          <span>제출 완료하기</span>
        </button>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useAuthStore } from '../../stores/authStore';
import { useChurchStore } from '../../stores/churchStore';
import { useAttendanceStore } from '../../stores/attendanceStore';
import AbsenceReason from '../../components/AbsenceReason.vue';
import { DBService } from '../../api/storage';
import confetti from 'canvas-confetti';
import { VBtn } from 'vuetify/components/VBtn';
import { VCard } from 'vuetify/components/VCard';
import Modal from '../../components/Modal.vue';
import AttendanceDaySelect from '../../components/AttendanceDaySelect.vue';
import NewcomerAttendance from '../../components/NewcomerAttendance.vue';
import { studentAttended } from '../../utils/newcomers.js';
import { attendanceDateInYear } from '../../utils/sundays.js';
import { checkCount, checkItemMaxDays } from '../../utils/attendanceChecks.js';
import { gradeLabel } from '../../utils/studentFields.js';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  CheckCircle,
  Users,
  UserCheck,
  UserPlus,
  Coins,
  Lock,
  LoaderCircle,
  Send,
  Check,
  LayoutGrid,
  Table as TableIcon,
  MessageSquare
} from 'lucide-vue-next';

const auth = useAuthStore();
const church = useChurchStore();
const attendanceStore = useAttendanceStore();
attendanceStore.resetDefaultDate(church.currentYear);
watch(()=>church.currentYear,year=>attendanceStore.resetDefaultDate(year));

// UI Preferences (Saved in LocalStorage for teacher convenience)
const viewMode = ref(localStorage.getItem('bujeon_teacher_view_mode') || 'cards'); // 'cards' | 'table'

const showSubmitModal = ref(false);
const submitting = ref(false);
const submissionNotes = ref('');
const online = ref(navigator.onLine);
const updateOnline = () => { online.value = navigator.onLine; };
const waitingForConnection = computed(() => !online.value && attendanceStore.saveStatus === 'saving');
const attendanceStatusLabel = computed(() => {
  if (attendanceStore.loading) return online.value ? '불러오는 중…' : '오프라인 · 연결을 확인해 주세요';
  return '오프라인 · 연결되면 이어서 저장합니다';
});

watch(viewMode, (newVal) => {
  localStorage.setItem('bujeon_teacher_view_mode', newVal);
});

const currentGroupId = computed(() => {
  return church.getTeacherGroup(auth.user?.id)?.id || '';
});

const currentGroupName = computed(() => {

  const g = church.getGroupById(currentGroupId.value);
  return g ? `${g.departmentName} ${g.name}` : '이 연도에 배정된 반이 없습니다';
});

const groupStudents = computed(() => {
  return church.getStudentsByGroup(currentGroupId.value, attendanceStore.selectedDate);
});
const attendedStudentIds = computed(() => new Set(groupStudents.value
  .filter(student => studentAttended(student, attendanceStore.selectedDate, attendanceStore.records))
  .map(student => student.id)));

// Load attendance data
const loadData = () => {
  if (!currentGroupId.value) { attendanceStore.activeGroupKey = ''; attendanceStore.records = {}; attendanceStore.submission = null; return; }
  return attendanceStore.loadGroupAttendance(church.currentYear, currentGroupId.value);
};

watch(() => attendanceStore.submission, submission => {
  submissionNotes.value = submission?.notes || '';
}, { immediate: true });

let stopWatchingCheckItems;
onMounted(() => {
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  const key = `${church.currentYear}_${attendanceStore.selectedDate}_${currentGroupId.value}`;
  if (attendanceStore.preloadedGroupKey === key && attendanceStore.activeGroupKey === key) {
    attendanceStore.preloadedGroupKey = '';
  } else {
    loadData();
  }
  stopWatchingCheckItems = DBService.watchCheckItems(
    items => { church.checkItems = items; },
    error => console.warn('Could not refresh attendance check items:', error)
  );
});
onUnmounted(() => {
  stopWatchingCheckItems?.();
  window.removeEventListener('online', updateOnline);
  window.removeEventListener('offline', updateOnline);
});

watch([() => attendanceStore.selectedDate, () => currentGroupId.value, () => church.currentYear], () => {
  loadData();
});

// Helpers
const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'UTC',
});
const selectedDateLabel = computed(() => {
  const date = new Date(attendanceStore.selectedDate);
  return Number.isNaN(date.getTime()) ? '날짜 선택' : dateFormatter.format(date);
});

const previousWeek = computed(() => attendanceDateInYear(church.currentYear, attendanceStore.selectedDate, -7));
const nextWeek = computed(() => attendanceDateInYear(church.currentYear, attendanceStore.selectedDate, 7));

const selectDate = value => {
  if (attendanceDateInYear(church.currentYear, value)) attendanceStore.setDate(value);
};

const onDateSelect = (e) => {
  selectDate(e.target.value);
  e.target.value = attendanceStore.selectedDate;
};

const isItemChecked = (studentId, itemId) => {
  if (itemId === 'attendance') return isAttended(studentId);
  return !!attendanceStore.records[studentId]?.[itemId];
};

const isAttended = (studentId) => {
  return attendedStudentIds.value.has(studentId);
};

// Touch Check Toggle with Haptic Feedback
const handleCheckToggle = async (studentId, itemId) => {
  if (!currentGroupId.value) return alert('선택한 연도에 반을 먼저 배정해주세요.');
  if (navigator.vibrate) {
    try { navigator.vibrate(25); } catch (e) {}
  }
  await saveCheck(studentId, itemId, !isItemChecked(studentId, itemId));
};

const handleDayChange = (studentId, itemId, days) => saveCheck(studentId, itemId, days);

async function saveCheck(studentId, itemId, value) {
  if (!currentGroupId.value) return alert('선택한 연도에 반을 먼저 배정해주세요.');
  try {
    await attendanceStore.setCheck(church.currentYear, currentGroupId.value, studentId, itemId, value);
  } catch (error) {
    if (!attendanceStore.failedChecks.length && attendanceStore.saveStatus !== 'saving') throw error;
  }
}

// Styling for Active Pill Buttons
const getActivePillClass = (itemId) => {
  if (itemId === 'attendance') return 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-200';
  if (itemId === 'bibleReading') return 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-200';
  if (itemId === 'prayer') return 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-200';
  return 'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-200';
};

// Mark all attended
const markAllAttendance = async (val) => {
  if (!currentGroupId.value) return alert('선택한 연도에 반을 먼저 배정해주세요.');
  if (navigator.vibrate) {
    try { navigator.vibrate(40); } catch (e) {}
  }
  await attendanceStore.setAllAttendance(church.currentYear, currentGroupId.value, groupStudents.value, val);
};

// Computed statistics
const todayAttendedCount = computed(() => {
  return groupStudents.value.filter(s => isAttended(s.id)).length;
});

const attendanceOnlyItems = computed(() => church.activeCheckItems.filter(item => item.id === 'attendance'));
const visibleCheckItems = attended => attended ? church.activeCheckItems : attendanceOnlyItems.value;
const tableCheckItems = computed(() => visibleCheckItems(todayAttendedCount.value > 0));

// Calculate talent for a single student today
const getStudentTodayTalents = (studentId) => {
  const checks = attendanceStore.records[studentId] || {};
  let sum = 0;
  church.activeCheckItems.forEach(item => {
    const value = item.id === 'attendance' ? isAttended(studentId) : checks[item.id];
    sum += checkCount(value) * (Number(item.points) || 0);
  });
  return sum;
};

// Total talents today
const totalTodayTalents = computed(() => {
  return groupStudents.value.reduce((acc, s) => acc + getStudentTodayTalents(s.id), 0);
});

const formatSubmittedTime = computed(() => {
  if (!attendanceStore.submission?.submittedAt) return '';
  const d = new Date(attendanceStore.submission.submittedAt);
  return `${d.getHours()}시 ${d.getMinutes()}분`;
});

// Submit Attendance
const openSubmitConfirm = () => {
  if (attendanceStore.failedChecks.length) {
    alert('저장하지 못한 체크를 재시도하거나 저장된 값을 유지한 뒤 제출해 주세요.');
    return;
  }
  showSubmitModal.value = true;
};

const executeSubmit = async () => {
  if (!currentGroupId.value) return alert('선택한 연도에 반을 먼저 배정해주세요.');
  submitting.value = true;
  try {
    await attendanceStore.submitCurrentGroup(
      church.currentYear,
      currentGroupId.value,
      auth.user,
      submissionNotes.value
    );
    showSubmitModal.value = false;

    // Confetti celebration
    try {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 }
      });
    } catch (e) {}
  } catch (err) {
    alert('제출 처리 중 오류가 발생하였습니다.');
  } finally {
    submitting.value = false;
  }
};
</script>

<style scoped>
.attendance-date-input::-webkit-calendar-picker-indicator {
  position: absolute;
  inset: 0;
  width: auto;
  height: auto;
  cursor: pointer;
}
</style>
