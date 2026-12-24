import { defineStore } from 'pinia';
import { isProtectedAccount } from '../utils/protectedAccounts.js';
import { normalizeStudentFields, compareStudentNames } from '../utils/studentFields.js';
import { compareGroups, groupNumber } from '../utils/groupOrder.js';
import { collection } from '../api/firebase';
import { orderCheckItems } from '../utils/attendanceChecks.js';
import { isPastYear } from '../utils/sundays.js';
import { isInAttendanceStats, isOnAttendanceRoster, newcomerAttendanceUpdate, newcomerGraduationDate } from '../utils/newcomers.js';
import { DBService } from '../api/storage';
import { activeAttendanceYear, teachersForYear, yearRemovalPlan, teacherGroupForYear } from '../utils/teacherYears.js';
import { auth, db, doc, runTransaction, writeBatch, arrayUnion, createStaffAccount, EmailAuthProvider, reauthenticateWithCredential } from '../api/firebase';
import { useAuthStore } from './authStore';

export const useChurchStore = defineStore('church', {
  state: () => ({
    currentYear: new Date().getFullYear().toString(),
    years: [],
    groups: [],
    checkItems: [],
    loginManualEnabled: null,
    students: [],
    teachers: [],
    loading: false,
    initialized: false
  }),

  getters: {
    manualVisibility: state => {
      const settings = state.checkItems.find(item => item.id === 'attendance');
      return {
        admin: settings?.showAdminManual === true,
        teacher: settings?.showTeacherManual === true
      };
    },
    currentTeachers: state => teachersForYear(state.teachers, state.groups, state.currentYear, { useAssignmentName: true }),
    // Current year's groups
    currentGroups: (state) => {
      return state.groups.filter(g => g.year === state.currentYear).sort(compareGroups);
    },
    // Part 1 groups (sorted by order)
    part1Groups: (state) => {
      return state.groups
        .filter(g => g.year === state.currentYear && g.departmentId === 'part1')
        .sort(compareGroups);
    },
    // Part 2 groups (sorted by order)
    part2Groups: (state) => {
      return state.groups
        .filter(g => g.year === state.currentYear && g.departmentId === 'part2')
        .sort(compareGroups);
    },
    orderedCheckItems: (state) => {
      const attendance = state.checkItems.find(item => item.id === 'attendance');
      return orderCheckItems(state.checkItems, attendance?.customCheckItemOrder);
    },
    activeCheckItems: (state) => state.orderedCheckItems.filter(item => item.enabled !== false),
    // Get students for a specific group
    getStudentsByGroup: (state) => (groupId, date) => {
      return state.students.filter(s => s.groupId === groupId && s.year === state.currentYear && s.active !== false && isOnAttendanceRoster(s, date)).sort(compareStudentNames);
    },
    getAttendanceStatsStudentsByGroup: (state) => (groupId, date) => {
      return state.students.filter(s => s.groupId === groupId && s.year === state.currentYear && s.active !== false && isInAttendanceStats(s, date));
    },
    getNewcomersByGroup: (state) => (groupId) => {
      return state.students.filter(s => s.groupId === groupId && s.year === state.currentYear && s.active !== false && s.newcomerSince).sort(compareStudentNames);
    },
    getTeacherGroup: (state) => (teacherId) => {
      return teacherGroupForYear(state.groups, state.currentYear, teacherId);
    },
    // Group lookup by ID
    getGroupById: (state) => (groupId) => {
      return state.groups.find(g => g.id === groupId) || null;
    }
  },

  actions: {
    async initChurchData({ preserveSelectedYear = false } = {}) {
      const account = useAuthStore();
      const user = account.user;
      if (!user) { this.$reset(); return; }
      this.loading = true;
      try {
        const isAdmin = account.isAdmin;
        const scope = account.teacherScope?.uid === user.id ? account.teacherScope : null;
        const groupFilters = isAdmin ? [] : [{ field: 'teacherId', op: '==', value: user.id }];
        const groupsPromise = scope?.groups ?? DBService.getAll('groups', groupFilters);
        const studentsPromise = isAdmin
          ? DBService.getAll('students')
          : Promise.resolve(groupsPromise).then(groups => Promise.all(
            groups.map(group => DBService.getAll('students', [{ field: 'groupId', op: '==', value: group.id }]))
          ).then(lists => lists.flat()));
        const [groups, years, checkItems, students, users] = await Promise.all([
          groupsPromise,
          scope?.years ?? DBService.getAll('years'),
          DBService.getAll('checkItems'),
          studentsPromise,
          isAdmin ? DBService.getAll('users') : [user]
        ]);
        if (account.user !== user) return;

        if (isAdmin && !years.length) {
          const year = new Date().getFullYear().toString();
          const firstYear = { id: year, title: year + '년도', isCurrent: true };
          await DBService.set('years', year, firstYear);
          years.push(firstYear);
        }
        if (account.user !== user) return;
        if (isAdmin && !checkItems.some(item => item.id === 'attendance')) {
          const item = { id: 'attendance', label: '출석', points: 2, enabled: true, isDefault: true, color: 'emerald' };
          await DBService.set('checkItems', item.id, item);
          checkItems.push(item);
        }
        if (account.user !== user) return;
        this.years = years.length > 0 ? years : [{ id: this.currentYear, title: `${this.currentYear}년도`, isCurrent: true }];
        
        // Find current year
        const currentYearObj = activeAttendanceYear(this.years);
        if (currentYearObj && !(preserveSelectedYear && this.years.some(year => year.id === this.currentYear))) {
          this.currentYear = currentYearObj.id;
        }

        this.groups = groups;
        this.checkItems = checkItems;
        this.students = students;
        this.teachers = users;
        this.initialized = true;
      } finally {
        if (account.user === user) this.loading = false;
      }
    },

    // Set Current Year
    setYear(year) {
      this.currentYear = year;
    },

    async activateYear(yearId, password) {
      const admin = useAuthStore();
      const actor = auth.currentUser;
      if (!admin.isAdmin || admin.user?.id !== actor?.uid) throw new Error('관리자만 활성 연도를 변경할 수 있습니다.');
      if (isPastYear(yearId)) throw new Error('지난 학년도는 활성 연도로 전환할 수 없습니다.');
      if (!actor?.email || !password) throw new Error('관리자 비밀번호를 입력해 주세요.');
      await reauthenticateWithCredential(actor, EmailAuthProvider.credential(actor.email, password));
      if (!admin.isAdmin || admin.user?.id !== actor.uid || auth.currentUser?.uid !== actor.uid) {
        throw new Error('관리자 계정이 변경되었습니다. 다시 시도해 주세요.');
      }
      const years = await runTransaction(db, async transaction => {
        if (isPastYear(yearId)) throw new Error('지난 학년도는 활성 연도로 전환할 수 없습니다.');
        const registered = await DBService.getAll('years');
        const snapshots = await Promise.all(registered.map(year => transaction.get(doc(db, 'years', year.id))));
        const currentYears = snapshots.filter(snapshot => snapshot.exists());
        if (!currentYears.some(snapshot => snapshot.id === yearId)) throw new Error('전환할 연도를 찾을 수 없습니다.');

        return currentYears.map(snapshot => {
          const data = snapshot.data();
          const isCurrent = snapshot.id === yearId;
          if (Boolean(data.isCurrent) !== isCurrent) transaction.update(snapshot.ref, { isCurrent });
          return { ...data, id: snapshot.id, isCurrent };
        });
      });
      this.years = years;
      this.setYear(yearId);
    },

    // Add New Year
    async addNewYear(newYear, copyPreviousSettings = false) {
      const sourceYear = this.currentYear;
      const yearId = String(newYear).trim();
      if (!/^20\d{2}$/.test(yearId)) throw new Error('연도는 2000~2099 사이의 숫자 4자리로 입력해주세요.');
      const exists = this.years.some(y => String(y.id) === yearId);
      if (exists) {
        throw new Error('이미 존재하는 연도입니다.');
      }

      const yearObj = {
        id: yearId,
        title: `${yearId}년도`,
        isCurrent: true,
        createdAt: new Date().toISOString()
      };

      // Copy only the class structure. Account and assignment fields belong to the source year.
      const copies = copyPreviousSettings ? this.groups.filter(g => g.year === sourceYear)
        .map(({departmentId, departmentName, name, order}, index) => ({
          id: departmentId + '_' + yearId + '_copy' + (index + 1),
          year: yearId, departmentId, departmentName: departmentName || (departmentId === 'part1' ? '1부' : '2부'),
          name, order: order ?? index + 1, teacherId: null, teacherName: '미배정'
        })) : [];
      await runTransaction(db, async transaction => {
        const target = doc(db, 'years', yearId);
        const existing = await transaction.get(target);
        if (existing.exists()) throw new Error('이미 존재하는 연도입니다.');
        const source = await transaction.get(doc(db, 'years', sourceYear));
        if (!source.exists() || !source.data().isCurrent) throw new Error('활성 연도가 변경되었습니다. 새로고침 후 다시 시도해주세요.');
        const refs = copies.map(group => doc(db, 'groups', group.id));
        const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
        if (snapshots.some(snapshot => snapshot.exists())) throw new Error('새 연도의 목장 정보가 이미 존재합니다.');
        copies.forEach((group, index) => transaction.set(refs[index], group));
        for (const y of this.years) {
          if (y.isCurrent) transaction.set(doc(db, 'years', String(y.id)), {isCurrent:false}, {merge:true});
        }
        transaction.set(target, yearObj);
      });
      this.years.forEach(y => y.isCurrent = false);
      this.years.unshift(yearObj);
      this.currentYear = yearId;

      this.groups.push(...copies);

      return yearObj;
    },

    async deleteYear(yearId) {
      if (!useAuthStore().isAdmin) throw new Error('관리자만 연도별 출석부를 삭제할 수 있습니다.');
      const years = await DBService.getAll('years');
      if (!years.some(year => year.id === yearId)) throw new Error('삭제할 연도를 찾을 수 없습니다.');
      const remaining = years.filter(year => year.id !== yearId).sort((a, b) => b.id.localeCompare(a.id));
      const fallback = remaining.find(year => year.isCurrent) || remaining[0];
      if (!fallback) throw new Error('마지막 연도는 삭제할 수 없습니다.');

      const [groups, students, attendances, submissions, users] = await Promise.all([
        ...['groups', 'students', 'attendances', 'submissions'].map(collection =>
          DBService.getAll(collection, [{ field: 'year', op: '==', value: yearId }])
        ),
        DBService.getAll('users')
      ]);
      if (groups.length || students.length || attendances.length || submissions.length || teachersForYear(users, [], yearId).length) {
        throw new Error('목장, 학생, 교사 또는 출석 기록이 있는 연도는 삭제할 수 없습니다.');
      }

      const nextActive = await runTransaction(db, async transaction => {
        const target = doc(db, 'years', yearId);
        const replacement = doc(db, 'years', fallback.id);
        const [targetSnapshot, fallbackSnapshot] = await Promise.all([transaction.get(target), transaction.get(replacement)]);
        if (!targetSnapshot.exists() || !fallbackSnapshot.exists()) {
          throw new Error('연도 목록이 변경되었습니다. 새로고침한 뒤 다시 시도해주세요.');
        }
        const activateFallback = targetSnapshot.data().isCurrent === true;
        if (activateFallback) transaction.set(replacement, { isCurrent: true }, { merge: true });
        transaction.delete(target);
        return activateFallback;
      });

      this.years = remaining.map(year => nextActive ? { ...year, isCurrent: year.id === fallback.id } : year);
      if (this.currentYear === yearId) this.currentYear = fallback.id;
    },

    // --- Groups (목장) Management ---
    async addGroup({ departmentId, name, order, teacherId = null, teacherName = '미배정' }) {
      if (teacherId && !this.currentTeachers.some(t => t.id === teacherId)) throw new Error('선택한 연도의 선생님만 배정할 수 있습니다.');
      const deptName = departmentId === 'part1' ? '1부' : '2부';
      const count = this.groups.filter(g => g.departmentId === departmentId && g.year === this.currentYear).length;
      const calculatedOrder = order || count + 1;
      const id = `${departmentId}_${this.currentYear}_g${Date.now()}`;

      const groupData = {
        id,
        year: this.currentYear,
        departmentId,
        departmentName: deptName,
        name,
        order: calculatedOrder,
        teacherId,
        teacherName
      };

      await DBService.set('groups', id, groupData);
      this.groups.push(groupData);
      return groupData;
    },

    async updateGroup(id, updates) {
      if (!this.currentGroups.some(g => g.id === id)) throw new Error('선택한 연도의 목장을 확인해주세요.');
      if (updates.teacherId && !this.currentTeachers.some(t => t.id === updates.teacherId)) throw new Error('선택한 연도의 선생님만 배정할 수 있습니다.');
      await DBService.set('groups', id, updates);
      const idx = this.groups.findIndex(g => g.id === id);
      if (idx >= 0) {
        this.groups[idx] = { ...this.groups[idx], ...updates };
      }
    },

    async deleteGroup(id, year, password) {
      const admin = useAuthStore();
      const actor = auth.currentUser;
      if (!admin.isAdmin || admin.user?.id !== actor?.uid || !actor?.email || !password) {
        throw new Error('관리자 계정의 비밀번호를 다시 확인해 주세요.');
      }
      await reauthenticateWithCredential(actor, EmailAuthProvider.credential(actor.email, password));
      if (!admin.isAdmin || admin.user?.id !== actor.uid || auth.currentUser?.uid !== actor.uid || this.currentYear !== year) {
        throw new Error('계정 또는 선택한 연도가 변경되었습니다. 다시 시도해 주세요.');
      }
      if (!this.groups.some(group => group.id === id && group.year === year)) {
        throw new Error('선택한 연도에 삭제할 목장이 없습니다.');
      }
      const filters = [
        { field: 'groupId', op: '==', value: id },
        { field: 'year', op: '==', value: year }
      ];
      await runTransaction(db, async transaction => {
        const groupRef = doc(db, 'groups', id);
        const group = (await transaction.get(groupRef)).data();
        if (group?.year !== year) throw new Error('삭제할 목장을 다시 확인해주세요.');
        // Read inactive students and newcomers as well as the displayed roster.
        const targets = await Promise.all(['students', 'attendances', 'submissions'].map(async name => {
          const entries = await DBService.getAll(name, filters, { serverOnly: true });
          return entries.map(entry => doc(db, name, entry.id));
        }));
        const snapshots = await Promise.all(targets.flat().map(ref => transaction.get(ref)));
        if (!admin.isAdmin || admin.user?.id !== actor.uid || auth.currentUser?.uid !== actor.uid || this.currentYear !== year) {
          throw new Error('계정 또는 선택한 연도가 변경되었습니다. 다시 시도해 주세요.');
        }
        for (const snapshot of snapshots) {
          const data = snapshot.data();
          if (!data) continue;
          if (data.groupId !== id || data.year !== year) throw new Error('목장 자료가 변경되었습니다. 다시 확인해주세요.');
          transaction.delete(snapshot.ref);
        }
        transaction.delete(groupRef);
      });
      this.students = this.students.filter(student => student.groupId !== id || student.year !== year);
      this.groups = this.groups.filter(g => g.id !== id);
    },

    // --- Check Items & Talent Points Management ---
    async saveCheckItemOrder(ids) {
      await this.updateCheckItem('attendance', { customCheckItemOrder: ids });
    },

    async addCheckItem({ label, points = 2, color = 'blue', maxDays = 0 }) {
      const id = `item_${Date.now()}`;
      const item = {
        id,
        label,
        points: Number(points),
        maxDays,
        color,
        enabled: true,
        isDefault: false
      };
      await DBService.set('checkItems', id, item);
      if (!this.checkItems.some(existing => existing.id === id)) this.checkItems.push(item);
      return item;
    },

    async updateCheckItem(id, updates) {
      if (updates.points) updates.points = Number(updates.points);
      await DBService.set('checkItems', id, updates);
      const idx = this.checkItems.findIndex(c => c.id === id);
      if (idx >= 0) {
        this.checkItems[idx] = { ...this.checkItems[idx], ...updates };
      }
    },

    async deleteCheckItem(id) {
      await DBService.delete('checkItems', id);
      this.checkItems = this.checkItems.filter(c => c.id !== id);
    },

    // --- Teacher Management ---
    async addTeacher(teacherData) {
      const { password, ...profile } = teacherData;
      const year = this.currentYear;
      if (profile.groupId && !this.currentGroups.some(g => g.id === profile.groupId)) throw new Error('등록 연도와 목장이 다릅니다.');
      if (!profile.email || !password || password.length < 6) throw new Error('이메일과 6자 이상의 비밀번호가 필요합니다.');
      let newTeacher;
      await createStaffAccount(profile.email.trim(), password, async id => {
        if (this.currentYear !== year) throw new Error('등록 연도가 변경되었습니다.');
        newTeacher = { ...profile, year, id, role: profile.role || 'teacher', createdAt: new Date().toISOString() };
        await DBService.set('users', id, newTeacher);
      });
      this.teachers.push(newTeacher);
      if (newTeacher.groupId) await this.updateGroup(newTeacher.groupId, { teacherId: newTeacher.id, teacherName: newTeacher.name });
      return newTeacher;
    },

    async updateTeacher(id, updates) {
      if (updates.groupId && (!this.currentGroups.some(g => g.id === updates.groupId) || !this.currentTeachers.some(t => t.id === id))) {
        throw new Error('선생님과 목장의 연도가 다릅니다.');
      }
      const { password, ...safeUpdates } = updates;
      const previous = this.teachers.find(t => t.id === id);
      if (isProtectedAccount({ ...previous, id })) throw new Error('보호된 관리자 계정은 수정할 수 없습니다.');
      if (id === auth.currentUser?.uid && safeUpdates.role && safeUpdates.role !== previous?.role) throw new Error('현재 로그인한 관리자 역할은 변경할 수 없습니다.');
      if (safeUpdates.email && previous?.email !== safeUpdates.email) throw new Error('이메일 변경은 Firebase Authentication 콘솔에서 처리해주세요.');
      updates = safeUpdates;
      const assigned = this.getTeacherGroup(id);
      if (assigned && assigned.id === updates.groupId && updates.name && assigned.teacherName !== updates.name) {
        const groupRef = doc(db, 'groups', assigned.id);
        await runTransaction(db, async transaction => {
          const group = (await transaction.get(groupRef)).data();
          if (group?.teacherId !== id || group.year !== assigned.year) {
            throw new Error('담당 목장이 변경되었습니다. 새로고침 후 다시 시도해주세요.');
          }
          transaction.update(doc(db, 'users', id), updates);
          transaction.update(groupRef, { teacherName: updates.name });
        });
        Object.assign(previous, updates);
        assigned.teacherName = updates.name;
        return;
      }
      await DBService.set('users', id, updates);
      const idx = this.teachers.findIndex(t => t.id === id);
      if (idx >= 0) {
        const oldGroup = this.getTeacherGroup(id)?.id;
        this.teachers[idx] = { ...this.teachers[idx], ...updates };

        // If groupId changed, update group info
        if (Object.hasOwn(updates, 'groupId') && updates.groupId !== oldGroup) {
          if (oldGroup) await this.updateGroup(oldGroup, { teacherId: null, teacherName: '미배정' });
          if (updates.groupId) {
          await this.updateGroup(updates.groupId, {
            teacherId: id,
            teacherName: this.teachers[idx].name
          });
          }
        }
      }
    },

    async deleteTeachersForYear(ids, year, password) {
      const admin = useAuthStore();
      const actor = auth.currentUser;
      if (!admin.isAdmin || admin.user?.id !== actor?.uid || !actor?.email || !password) {
        throw new Error('관리자 계정의 비밀번호를 다시 확인해 주세요.');
      }
      await reauthenticateWithCredential(actor, EmailAuthProvider.credential(actor.email, password));
      if (!admin.isAdmin || admin.user?.id !== actor.uid || auth.currentUser?.uid !== actor.uid || this.currentYear !== year) {
        throw new Error('계정 또는 선택한 연도가 변경되었습니다. 다시 시도해 주세요.');
      }
      const plan = yearRemovalPlan(this.teachers, this.groups, year, ids, actor.uid);
      if (!plan.length) return;
      const batch = writeBatch(db);
      for (const entry of plan) {
        batch.update(doc(db, 'users', entry.teacher.id), { removedYears: arrayUnion(year) });
        for (const group of entry.groups) batch.update(doc(db, 'groups', group.id), { teacherId: null, teacherName: '미배정' });
      }
      await batch.commit();
      for (const entry of plan) {
        entry.teacher.removedYears = entry.removedYears;
        for (const group of entry.groups) Object.assign(group, { teacherId: null, teacherName: '미배정' });
      }
    },

    async deleteAdminAccount(id) {
      if (isProtectedAccount({ ...this.teachers.find(t => t.id === id), id })) throw new Error('보호된 관리자 계정은 삭제할 수 없습니다.');
      if (!useAuthStore().isAdmin) throw new Error('관리자만 계정을 삭제할 수 있습니다.');
      if (id === auth.currentUser?.uid) throw new Error('현재 로그인한 계정은 삭제할 수 없습니다.');
      if (!this.teachers.some(t => t.id === id && t.role === 'admin')) throw new Error('관리자 계정을 찾을 수 없습니다.');
      // Removing the staff profile revokes app and database access. Auth identity is retained.
      await DBService.delete('users', id);
      this.teachers = this.teachers.filter(t => t.id !== id);
    },

    // --- Students Management ---
    async setNewcomerAttendance(groupId, studentId, date, attended) {
      const account = useAuthStore();
      const year = this.currentYear;
      const group = this.currentGroups.find(group => group.id === groupId);
      if (!group || !account.user || (!account.isAdmin && group.teacherId !== account.user.id)) {
        throw new Error('이 반의 새친구 출석을 수정할 권한이 없습니다.');
      }

      const weeks = await runTransaction(db, async transaction => {
        const studentRef = doc(db, 'students', studentId);
        const snapshot = await transaction.get(studentRef);
        const student = snapshot.data();
        if (!student || student.groupId !== groupId || student.year !== year) throw new Error('이 반의 새친구를 찾을 수 없습니다.');
        const nextWeeks = newcomerAttendanceUpdate(student, date, attended);
        if (!account.isAdmin) {
          const submission = await transaction.get(doc(db, 'submissions', `${year}_${date}_${groupId}`));
          if (submission.exists()) throw new Error('제출된 출석부는 관리자만 수정할 수 있습니다.');
        }
        transaction.update(studentRef, { newcomerWeeks: nextWeeks });
        transaction.set(doc(db,'attendances',year+'_'+date+'_'+groupId),
          {year,date,groupId,newcomerPresence:{[studentId]:attended}}, {merge:true});
        return nextWeeks;
      });
      const student = this.students.find(student => student.id === studentId);
      if (student) student.newcomerWeeks = weeks;
    },

    async deleteNewcomer(groupId, studentId, date) {
      const account = useAuthStore();
      const year = this.currentYear;
      const group = this.currentGroups.find(group => group.id === groupId);
      if (!group || !account.user || (!account.isAdmin && group.teacherId !== account.user.id)) {
        throw new Error('이 반의 새친구를 삭제할 권한이 없습니다.');
      }
      if (!date.startsWith(`${year}-`)) throw new Error('선택한 연도의 출석 날짜를 확인해 주세요.');

      await runTransaction(db, async transaction => {
        const studentRef = doc(db, 'students', studentId);
        const snapshot = await transaction.get(studentRef);
        const student = snapshot.data();
        if (!student) return;
        if (student.groupId !== groupId || student.year !== year || !student.newcomerSince || student.active === false) {
          throw new Error('이 반의 새친구를 찾을 수 없습니다.');
        }
        if (newcomerGraduationDate(student)) throw new Error('이미 등반한 학생은 학생 관리에서 확인해 주세요.');
        if (!account.isAdmin) {
          const submission = await transaction.get(doc(db, 'submissions', `${year}_${date}_${groupId}`));
          if (submission.exists()) throw new Error('제출된 출석부는 관리자만 수정할 수 있습니다.');
        }
        if (student.newcomerWeeks?.includes(date)) {
          transaction.set(doc(db,'attendances',year+'_'+date+'_'+groupId),
            {year,date,groupId,newcomerPresence:{[studentId]:false}}, {merge:true});
        }
        transaction.delete(studentRef);
      });
      this.students = this.students.filter(student => student.id !== studentId);
    },

    async importGroupStudents({ group, isNew, names, grade, gender }) {
      const { year, departmentId, id: groupId } = group;
      const checkYear = () => {
        if (year !== this.currentYear) throw new Error('등록 연도가 변경되었습니다.');
      };
      checkYear();
      const groupRef = doc(db, 'groups', groupId);
      // Student creation rules require the group to exist before the student write.
      if (isNew) {
        await runTransaction(db, async transaction => {
          const snapshot = await transaction.get(groupRef);
          checkYear();
          if (snapshot.exists()) throw new Error('목장 정보가 변경되었습니다. 다시 시도해주세요.');
          transaction.set(groupRef, group);
        });
        this.groups.push(group);
      }
      const students = names.map(name => ({
        id: doc(collection(db, 'students')).id, name, groupId, departmentId, year, grade, gender,
        active: true, createdAt: new Date().toISOString()
      }));
      await runTransaction(db, async transaction => {
        const current = (await transaction.get(groupRef)).data();
        checkYear();
        if (current?.year !== year || current.departmentId !== departmentId || groupNumber(current) !== groupNumber(group)) {
          throw new Error('목장 정보가 변경되었습니다. 다시 확인해주세요.');
        }
        for (const student of students) transaction.set(doc(db, 'students', student.id), student);
      });
      this.students.push(...students);
    },

    async addNewcomers(groupId, date, drafts) {
      const group = this.currentGroups.find(g => g.id === groupId);
      const year = this.currentYear;
      if (!group || !date.startsWith(year + '-')) throw new Error('선택한 연도와 목장을 확인해주세요.');
      const timestamp = new Date().toISOString();
      const students = drafts.map(({ name, gender, grade }) => ({
        ...normalizeStudentFields({ name: name.trim(), gender, grade }),
        id: 's_' + crypto.randomUUID(),
        groupId, departmentId: group.departmentId, year, active: true,
        newcomerSince: date, newcomerWeeks: [], createdAt: timestamp, updatedAt: timestamp
      }));
      await DBService.createNewcomers(students);
      if (this.currentYear === year) this.students.push(...students);
    },

    async addStudent(studentData) {
      studentData = normalizeStudentFields(studentData);
      if (!this.currentGroups.some(g => g.id === studentData.groupId)) {
        throw new Error('선택한 연도에 배정된 반이 없습니다.');
      }
      const id = `s_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      const newStudent = {
        id,
        ...studentData,
        year: this.currentYear,
        active: true,
        createdAt: new Date().toISOString()
      };
      await DBService.set('students', id, newStudent);
      this.students.push(newStudent);
      return newStudent;
    },

    async updateStudent(id, updates) {
      updates = normalizeStudentFields(updates);
      await DBService.set('students', id, updates);
      const idx = this.students.findIndex(s => s.id === id);
      if (idx >= 0) {
        this.students[idx] = { ...this.students[idx], ...updates };
      }
    },

    async deleteStudent(id) {
      const account = useAuthStore();
      const student = this.students.find(s => s.id === id && s.year === this.currentYear);
      if (!student || (!account.isAdmin && this.getTeacherGroup(account.user?.id)?.id !== student.groupId)) {
        throw new Error('선택한 연도와 담당 목장을 확인해주세요.');
      }
      await this.updateStudent(id, {active:false, talentsDeleted:true});
    },
    async removeStudentWithTalents(id) {
      if (!useAuthStore().isAdmin) throw new Error('관리자만 학생과 달란트를 삭제할 수 있습니다.');
      const student = this.students.find(s => s.id === id && s.year === this.currentYear);
      if (!student) throw new Error('선택한 연도의 학생을 찾을 수 없습니다.');
      // Keep attendance history while permanently cancelling the student's earned talents.
      await this.updateStudent(id, {active:false, talentsDeleted:true});
    }
  }
});
