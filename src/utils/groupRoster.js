import { groupNumber } from './groupOrder.js';
import { studentGrade, STUDENT_GRADES } from './studentFields.js';

function rosterRow(group, students, names, grade, gender, isNew = false) {
  const existing = new Set(students.filter(s => s.groupId === group.id && s.year === group.year && s.active !== false)
    .map(s => String(s.name).normalize('NFKC').trim()));
  const pending = [...new Set(names)].filter(name => !existing.has(name));
  return { label: group.departmentName + ' ' + group.name, group, isNew, grade, gender,
    names: pending, skipped: names.length - pending.length };
}

export function planClassStudents(input, group, students, grade, gender) {
  const names = input.normalize('NFKC').split(/[,\r\n\t]+/).map(name => name.trim()).filter(Boolean);
  const issues = [];
  if (!group) issues.push('선택한 목장을 찾을 수 없습니다.');
  if (names.length && (!STUDENT_GRADES.some(item => item.value === grade) || !['남', '여'].includes(gender))) {
    issues.push('학년과 성별을 모두 선택해주세요.');
  }
  if (issues.length || !names.length) return { rows: [], issues, count: 0 };
  const row = rosterRow(group, students, names, grade, gender);
  return { rows: [row], issues, count: row.names.length };
}

export function planGroupRoster(input, year, groups, students) {
  const rows = [];
  const seen = new Map();
  const issues = [];
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const fields = line.normalize('NFKC').split(',').map(field => field.trim());
    const part = fields[0].match(/^0?([12])\s*부?$/)?.[1];
    const order = Number(fields[1]?.match(/^(\d{1,2})\s*(?:목장|반)?$/)?.[1]);
    const names = fields.slice(2, -2);
    const grade = studentGrade(fields.at(-2));
    const gender = fields.at(-1).match(/^([남여])(?:자|학생)?$/)?.[1];
    const issue = message => issues.push(`${index + 1}행: ${message}`);
    if (!part || !order || !names.length || names.includes('') || !gender ||
        (grade === '기타' && fields.at(-2) !== '기타')) {
      issue('부(1·2), 목장(1~99), 학생 이름, 학년(5·6·기타), 성별(남·여)을 확인해주세요.');
      continue;
    }
    const label = `${part}부 ${order}목장`;
    if (seen.has(label)) {
      issue(`${label}은 ${seen.get(label)}행과 중복됩니다. 한 줄에 합쳐주세요.`);
      continue;
    }
    seen.set(label, index + 1);
    const departmentId = 'part' + part;
    const matches = groups.filter(g => g.year === year && g.departmentId === departmentId && groupNumber(g) === order);
    if (matches.length > 1) {
      issue(label + '이 여러 개입니다. 목장 번호를 확인해주세요.');
      continue;
    }
    const group = matches[0] || {
      id: `${departmentId}_${year}_g${order}`, year, departmentId, departmentName: part + '부',
      name: order + '목장', order, teacherId: null, teacherName: ''
    };
    rows.push(rosterRow(group, students, names, grade, gender, !matches.length));
  }
  return { rows, issues, count: rows.reduce((sum, row) => sum + row.names.length, 0) };
}

export function planClassDrafts(drafts, groups, students) {
  const rows = [];
  const issues = [];
  const feedback = new Map();
  for (const draft of drafts) {
    if (!draft.names.trim()) continue;
    const group = groups.find(item => item.id === draft.id);
    const result = planClassStudents(draft.names, group, students, draft.grade, draft.gender);
    if (!result.rows.length && !result.issues.length) result.issues.push('학생 이름을 입력해주세요.');
    feedback.set(draft.id, { issue: result.issues[0], count: result.count, skipped: result.rows[0]?.skipped || 0 });
    rows.push(...result.rows);
    issues.push(...result.issues.map(issue => draft.label + ' · ' + issue));
  }
  return { rows, issues, feedback, count: rows.reduce((sum, row) => sum + row.names.length, 0) };
}
