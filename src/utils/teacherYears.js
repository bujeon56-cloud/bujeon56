import { compareGroups } from './groupOrder.js';

export function activeAttendanceYear(years) {
  return years.find(year => year.isCurrent) || years[0];
}

export function teacherGroupForYear(groups, year, teacherId) {
  return groups.filter(group => group.year === year && group.teacherId === teacherId).sort(compareGroups)[0] || null;
}

export function teachersForYear(teachers, groups, year, { useAssignmentName = false } = {}) {
  const assignments = new Map();
  for (const group of groups.filter(group => group.year === year).sort(compareGroups)) {
    if (group.teacherId && !assignments.has(group.teacherId)) assignments.set(group.teacherId, group);
  }
  const visible = teachers.filter(teacher => {
    if (teacher.role === 'admin') return false;
    const code = String(teacher.loginCode || teacher.email?.split('@')[0] || '');
    if (/^\d{6}$/.test(code) && '20' + code.slice(0, 2) !== String(year)) return false;
    if (teacher.year && String(teacher.year) !== String(year)) return false;
    if (assignments.has(teacher.id)) return true;
    if ((teacher.removedYears || []).includes(year)) return false;
    const profileGroup = groups.find(group => group.id === teacher.groupId);
    return !!teacher.year || profileGroup?.year === year || /^\d{6}$/.test(code);
  }).sort((a, b) => {
    const left = assignments.get(a.id), right = assignments.get(b.id);
    if (!left) return right ? 1 : 0;
    if (!right) return -1;
    return compareGroups(left, right);
  });
  // Keep the original profiles for account operations such as removing a year's assignment.
  if (!useAssignmentName) return visible;
  return visible.map(teacher => {
    const name = assignments.get(teacher.id)?.teacherName?.trim();
    return name && name !== '미배정' && name !== teacher.name ? { ...teacher, name } : teacher;
  });
}

export function yearRemovalPlan(teachers, groups, year, ids, currentUserId) {
  const unique = [...new Set(ids)];
  const visible = teachersForYear(teachers, groups, year);
  const selected = unique.map(id => visible.find(teacher => teacher.id === id));
  if (selected.some(teacher => !teacher || teacher.role === 'admin' || teacher.id === currentUserId)) {
    throw new Error('선택한 연도의 반 선생님만 삭제할 수 있습니다. 관리자 계정은 제외해주세요.');
  }
  return selected.map(teacher => ({
    teacher,
    removedYears: [...new Set([...(teacher.removedYears || []), year])],
    groups: groups.filter(group => group.year === year && group.teacherId === teacher.id)
  }));
}
