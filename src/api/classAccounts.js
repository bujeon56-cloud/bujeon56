import { auth, db, doc, runTransaction, createStaffAccount } from './firebase';
import { groupNumber } from '../utils/groupOrder.js';
import { classesForYear, classAccountIssue } from '../utils/classAccounts.js';

export function classProvisioner(groups, users) {
  return {
    async provision(row) {
      const expected = classesForYear([row], row.year)[0];
      if (row.code !== expected.code || row.email !== expected.email) {
        throw new Error('목장 아이디와 등록 연도가 다릅니다.');
      }
      const group = groups.find(g => g.id === row.id && String(g.year) === row.year);
      if (!group && !row.newGroup) throw new Error('목장 정보가 변경되었습니다. 창을 닫고 다시 준비해주세요.');
      if (group && (group.departmentId !== row.departmentId || groupNumber(group) !== row.order)) {
        throw new Error('목장 부서나 번호가 변경되었습니다. 다시 열어주세요.');
      }
      if (group?.teacherId) {
        const existing = users.find(user => user.id === group.teacherId);
        const issue = classAccountIssue({...row,teacherId:group.teacherId}, existing, groups);
        if (issue || existing.email?.toLowerCase() !== row.email) throw new Error(row.code + ' 배정된 교사 정보를 확인해주세요.');
        return 'existing';
      }
      const groupId = group?.id || row.id;
      const groupRef = doc(db, 'groups', groupId);
      const groupData = { id: groupId, year: row.year, departmentId: row.departmentId, departmentName: row.departmentName, name: row.name, order: row.order };
      async function assign(uid, name, profile, mergeProfile = false) {
        const assignment = { teacherId: uid, teacherName: name };
        await runTransaction(db, async transaction => {
          const year = await transaction.get(doc(db, 'years', row.year));
          if (!year.exists() || year.data().isCurrent !== true) {
            throw new Error('등록 연도가 활성 연도와 다릅니다. 설정을 확인해주세요.');
          }
          const snapshot = await transaction.get(groupRef);
          if (snapshot.exists()) {
            const current = snapshot.data();
            if (String(current.year) !== row.year || current.departmentId !== row.departmentId || groupNumber(current) !== row.order || current.teacherId) {
              throw new Error(`${row.departmentName} ${row.name}: 목장 또는 담당 선생님 정보가 변경됐습니다. 다시 시도해주세요.`);
            }
          } else if (group) {
            throw new Error('목장 정보가 변경되었습니다. 다시 시도해주세요.');
          }
          const userRef = doc(db, 'users', uid);
          if (mergeProfile) {
            const user = (await transaction.get(userRef)).data();
            if (!user || user.role !== 'teacher' || user.email?.toLowerCase() !== row.email ||
                user.name !== name || (user.year && String(user.year) !== row.year) ||
                (user.loginCode && String(user.loginCode) !== row.code)) {
              throw new Error(row.code + ' 계정 정보가 변경되었습니다. 다시 열어주세요.');
            }
            profile.removedYears = (user.removedYears || []).filter(year => String(year) !== row.year);
          }
          transaction.set(userRef, profile, { merge: mergeProfile });
          transaction.set(groupRef, snapshot.exists() ? assignment : { ...groupData, ...assignment }, { merge: true });
        });
        if (group) Object.assign(group, assignment);
        else groups.push({ ...groupData, ...assignment });
      }
      const existingAccount = users.find(user => user.email?.toLowerCase() === row.email);
      if (existingAccount) {
        const issue = classAccountIssue(row,existingAccount,groups);
        if (issue) throw new Error(issue);
        if (existingAccount.id !== row.reuseId || existingAccount.name !== row.teacherName) throw new Error('기존 계정을 다시 확인해주세요.');
        const profile = {year:row.year,groupId,groupName:row.departmentName+' '+row.name,departmentId:row.departmentId};
        await assign(existingAccount.id, existingAccount.name, profile, true);
        Object.assign(existingAccount,profile);
        return 'existing';
      }
      if (!auth.currentUser) throw new Error('관리자로 다시 로그인해주세요.');
      await createStaffAccount(row.email, row.password, async uid => {
        const teacher = {id:uid, role:'teacher', year:row.year, username:row.code, loginCode:row.code, accountType:'class', email:row.email, name:row.teacherName === '미정' ? '미정' : row.teacherName.replace(/\s*선생님$/, '') + ' 선생님', groupId, groupName:`${row.departmentName} ${row.name}`, departmentId:row.departmentId, createdAt:new Date().toISOString()};
        await assign(uid, teacher.name, teacher);
        users.push(teacher);
      });
      return 'created';
    }
  };
}
