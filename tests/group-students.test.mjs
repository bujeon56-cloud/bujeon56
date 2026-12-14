import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ref,computed,watch,reactive,nextTick} from 'vue';
import * as fields from '../src/utils/studentFields.js';
import {checkCount} from '../src/utils/attendanceChecks.js';
import {excludeNewcomerAttendance} from '../src/utils/newcomers.js';

test('weekly admin stats batch the selected date and ignore an older response', async () => {
 const source = await readFile('src/stores/attendanceStore.js', 'utf8');
 const body = source.match(/async loadAllGroupsStatsForDate\(year, groups\) \{([\s\S]*?)\n    \},/)[1];
 const reads = [];
 const service = {
  isUsingCloud: () => true,
  getAll: (collection, filters) => new Promise(resolve => reads.push({collection, filters, resolve}))
 };
 const load = new Function('DBService', `return async function(year, groups){${body}}`)(service);
 const state = {selectedDate:'2026-11-08'};
 const old = load.call(state, '2026', [{id:'a'}, {id:'b'}]);
 state.selectedDate = '2026-11-15';
 const current = load.call(state, '2026', [{id:'a'}, {id:'b'}]);
 assert.deepEqual(reads.map(read => read.collection), ['attendances','submissions','attendances','submissions']);
 assert.deepEqual(reads[2].filters, [
  {field:'date',op:'==',value:'2026-11-15'},
  {field:'year',op:'==',value:'2026'}
 ]);
 const row = {id:'2026_2026-11-15_a',groupId:'a',records:{student:{attendance:true}}};
 const submission = {...row, submitted:true};
 reads[2].resolve([row,{...row,id:'2026_2026-11-15_other',groupId:'other'}]);
 reads[3].resolve([submission]);
 await current;
 reads[0].resolve([]);
 reads[1].resolve([]);
 await old;
 assert.deepEqual(state.allDateAttendances, {a:row.records});
 assert.deepEqual(state.allDateSubmissions, {a:submission});
 assert.equal(state.loading, false);
});

test('deleted talents stay excluded in every month even if a student is reactivated',async()=>{
 const source=await readFile('src/stores/attendanceStore.js','utf8');
 const body=source.match(/async calculateMonthlyTalents\(year, monthStr, groupId\) \{([\s\S]*?)\n    \}/)[1];
 const records={orphan:{attendance:true},removed:{attendance:true,prayer:true},kept:{attendance:true,prayer:true,qt:4}};
 const data=[{year:'2026',date:'2026-10-25',records},{year:'2026',date:'2026-11-01',records},{year:'2025',date:'2025-10-26',records}];
 const church={students:[{id:'removed',active:true,talentsDeleted:true},{id:'kept',active:true}],checkItems:[{id:'attendance',points:2},{id:'prayer',points:5},{id:'qt',points:3,maxDays:7}]};
 const calculate=new Function('useChurchStore','DBService','checkCount','excludeNewcomerAttendance',`return async function(year,monthStr,groupId){${body}}`)(()=>church,{getAll:async()=>data},checkCount,excludeNewcomerAttendance);
 for(const month of ['2026-10','2026-11']){
  const totals=await calculate('2026',month);assert.equal(totals.orphan,undefined);assert.equal(totals.removed,undefined);assert.equal(totals.kept.points,19);assert.equal(totals.kept.attendanceCount,1);assert.equal(totals.kept.itemCounts.qt,4);
 }
 assert.equal(records.removed.attendance,true);assert.equal(records.kept.prayer,true);
});

test('class monthly talents can read their own dated records when listing is denied', async () => {
 const source = await readFile('src/stores/attendanceStore.js', 'utf8');
 const body = source.match(/async calculateMonthlyTalents\(year, monthStr, groupId\) \{([\s\S]*?)\n    \}/)[1];
 const denied = Object.assign(new Error('List denied'), {code:'permission-denied'});
 const reads = [];
 const church = {
  students: [{id:'student',groupId:'class-a',year:'2024'}],
  checkItems: [{id:'attendance',points:2}]
 };
 const service = {
  getAll: async () => { throw denied; },
  getGroupAttendance: async (year, date, groupId) => {
   reads.push({year,date,groupId});
   return date === '2024-02-29' ? {student:{attendance:true}} : {};
  }
 };
 const calculate = new Function('useChurchStore','DBService','checkCount','excludeNewcomerAttendance',
  `return async function(year, monthStr, groupId) {${body}}`)(() => church, service, checkCount, excludeNewcomerAttendance);
 const result = await calculate('2024', '2024-02', 'class-a');
 assert.equal(result.student.points, 2);
 assert.deepEqual(reads.map(read => read.date),
  Array.from({length:29}, (_, i) => `2024-02-${String(i+1).padStart(2, '0')}`));
 assert.ok(reads.every(read => read.year === '2024' && read.groupId === 'class-a'));
 await assert.rejects(calculate('2024', '2024-02'), {code:'permission-denied'});
 service.getGroupAttendance = async () => { throw denied; };
 await assert.rejects(calculate('2024', '2024-02', 'class-b'), {code:'permission-denied'});
});

test('student and talent removal requires an admin and the selected year',async()=>{
 const source=await readFile('src/stores/churchStore.js','utf8');
 const body=source.match(/async removeStudentWithTalents\(id\) \{([\s\S]*?)\n    \}/)[1];
 const permission={isAdmin:true},calls=[];
 const remove=new Function('useAuthStore',`return async function(id){${body}}`)(()=>permission);
 const state={currentYear:'2026',students:[{id:'new',year:'2026'},{id:'old',year:'2025'}],updateStudent:async(...args)=>calls.push(args)};
 await assert.rejects(remove.call(state,'old'));await assert.rejects(remove.call(state,'missing'));
 permission.isAdmin=false;await assert.rejects(remove.call(state,'new'));assert.equal(calls.length,0);
 permission.isAdmin=true;await remove.call(state,'new');assert.deepEqual(calls,[['new',{active:false,talentsDeleted:true}]]);
});

test('admin group student management scopes changes, preserves history and ignores stale completion',async()=>{
 const source=await readFile('src/components/GroupStudentsManager.vue','utf8');
 const script=source.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*;\r?\n/gm,'');
 const props=reactive({modelValue:true,groupId:'a'}),auth={isAdmin:true};
 const students=[{id:'one',groupId:'a',year:'2026',name:'학생',grade:'초5',gender:'남',notes:'기존 메모',active:true},{id:'two',groupId:'b',year:'2026',name:'다른 반'},{id:'old',groupId:'a',year:'2025',name:'이전 연도'}];
 let fail=false,finish;
 const church=reactive({currentYear:'2026',groups:[{id:'a',year:'2026',departmentId:'part1'},{id:'b',year:'2026',departmentId:'part2'}],students,
  get currentGroups(){return this.groups.filter(group=>group.year===this.currentYear);},
  getStudentsByGroup(id){return this.students.filter(student=>student.groupId===id && student.year===this.currentYear && student.active!==false);},
  async updateStudent(id,payload){if(fail)throw new Error('네트워크 오류');Object.assign(this.students.find(student=>student.id===id),fields.normalizeStudentFields(payload));},
  async removeStudentWithTalents(id){await this.updateStudent(id,{active:false,talentsDeleted:true});},
  async addStudent(payload){await new Promise(resolve=>{finish=resolve;});this.students.push({...payload,id:'new',year:'2026',active:true});}
 });
 const names=['ref','computed','watch','defineProps','defineEmits','useChurchStore','useAuthStore','authErrorMessage','confirm',...Object.keys(fields)];
 const values=[ref,computed,watch,()=>props,()=>()=>{},()=>church,()=>auth,error=>error.message,()=>true,...Object.values(fields)];
 const ui=new Function(...names,script+';return {students,form,editing,editingId,error,notice,busy,openForm,save,remove};')(...values);
 assert.deepEqual(ui.students.value.map(student=>student.id),['one']);
 ui.openForm(church.students[0]);ui.form.value.name='수정 학생';await ui.save();
 assert.equal(church.students[0].name,'수정 학생');assert.equal(church.students[0].notes,'기존 메모');
 assert.equal(church.students[1].name,'다른 반');assert.equal(church.students[2].name,'이전 연도');
 ui.openForm(church.students[0]);fail=true;ui.form.value.name='저장 실패';await ui.save();
 assert.equal(ui.editing.value,true);assert.equal(ui.error.value,'네트워크 오류');assert.equal(church.students[0].name,'수정 학생');fail=false;
 await ui.remove(church.students[0]);assert.equal(church.students[0].active,false);assert.equal(church.students[0].talentsDeleted,true);assert.equal(church.students[0].notes,'기존 메모');assert.equal(ui.students.value.length,0);
 ui.openForm();ui.form.value.name='새 학생';const pending=ui.save();
 church.currentYear='2027';await nextTick();finish();await pending;
 assert.equal(ui.notice.value,'');assert.equal(ui.students.value.length,0);assert.equal(ui.busy.value,false);
});

import { planGroupRoster } from '../src/utils/groupRoster.js';

test('목장 명단에서 학년 숫자와 한 글자 성별을 전체 표기와 동일하게 처리한다', () => {
  const parse = input => planGroupRoster(input, '2027', [], []);
  const short = parse('1,1,김아무개,이아무개,5,남\n1,2,박아무개, 6, 여');
  assert.deepEqual(short.issues, []);
  assert.deepEqual(short.rows.map(row => [fields.gradeLabel(row.grade), row.gender]), [['5학년','남'],['6학년','여']]);
  assert.deepEqual(short, parse('1,1,김아무개,이아무개,5학년,남자\n1,2,박아무개,6학년,여자'));
});

test('목장별 학생 명단은 마지막 학년과 성별을 모두에게 적용하고 기존 목장을 재사용한다', () => {
  const group = {id:'original', year:'2027', departmentId:'part1', name:'1목장'};
  const input = '1,1, 김두한, 박아무개, 김아무개, 홍아무개, 5학년, 남자\r\n1,2, 김석, 박석, 6학년, 여자';
  const plan = planGroupRoster(input, '2027', [group], [{year:'2027', groupId:'original', name:'김두한'}]);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.count, 5);
  assert.equal(plan.rows[0].group, group);
  assert.equal(plan.rows[0].skipped, 1);
  assert.deepEqual(plan.rows.map(r => [r.grade, r.gender, r.isNew]), [['초5','남',false],['초6','여',true]]);
  assert.equal(plan.rows[1].group.id, 'part1_2027_g2');
});

test('같은 부의 중복 목장과 잘못된 행을 표시하고 다른 부의 같은 번호는 허용한다', () => {
  const input = '1,1,가,가,5,남\n1부,01목장,나,6,여\n2,1,다,6,여\n1,3,,5,남\n1,4,라,오류,여';
  const plan = planGroupRoster(input, '2028', [], []);
  assert.equal(plan.count, 2);
  assert.deepEqual(plan.issues.map(issue => issue.slice(0,2)), ['2행','4행','5행']);
});

import { planClassStudents } from '../src/utils/groupRoster.js';

test('반별 등록은 선택한 목장과 학년·성별을 사용하고 해당 목장의 중복만 제외한다', () => {
  const group = {id:'g1', departmentName:'1부', name:'1목장', teacherId:'t1', year:'2027'};
  const students = [{name:'김두한', groupId:'g1', year:'2027'}, {name:'김석', groupId:'g2', year:'2027'}];
  const plan = planClassStudents('김두한, 김석\r\n박석\n김석', group, students, '초6', '여');
  assert.equal(plan.count, 2);
  assert.deepEqual(plan.rows[0], {group, label:'1부 1목장', names:['김석','박석'], skipped:2, grade:'초6', gender:'여', isNew:false});
  for (const args of [[group,'','여'], [group,'초5',''], [null,'초5','남']]) {
    const result = planClassStudents('학생', args[0], students, args[1], args[2]);
    assert.equal(result.count, 0);
    assert.ok(result.issues.length);
  }
});

import { planClassDrafts } from '../src/utils/groupRoster.js';

test('목장별 입력은 각 목장의 학년과 성별을 따로 적용하고 빈 목장은 건너뛴다', () => {
  const groups = ['1','2','3'].map(id => ({id, name:id+'목장', departmentName:'1부', year:'2027'}));
  const drafts = [
    {id:'1',names:'가, 나',grade:'초5',gender:'남'},
    {id:'2',names:'다',grade:'초6',gender:'여'},
    {id:'3',names:''}
  ];
  const plan = planClassDrafts(drafts, groups, []);
  assert.equal(plan.count, 3);
  assert.equal(plan.feedback.size, 2);
  assert.equal(plan.feedback.get('1').count, 2);
  assert.equal(plan.feedback.has('3'), false);
  const incomplete = planClassDrafts([{...drafts[0], gender:''}], groups, []);
  assert.match(incomplete.feedback.get('1').issue, /성별/);
  assert.deepEqual(plan.issues, []);
  assert.deepEqual(plan.rows.map(row => [row.group.id,row.grade,row.gender]), [['1','초5','남'],['2','초6','여']]);
});

test('목장 삭제는 선택한 연도와 목장의 전체 자료만 한 번에 지우고 실패 시 화면을 유지한다', async () => {
  const source = await readFile('src/stores/churchStore.js','utf8');
  const body = source.match(/async deleteGroup\(id, year, password\) \{([\s\S]*?)\n    \}/)[1];
  const admin = {isAdmin:true,user:{id:'admin'}};
  const auth = {currentUser:{uid:'admin',email:'demo@example.invalid'}};
  const target = {groupId:'a',year:'2027'};
  const students = [{...target,id:'active'}, {...target,id:'inactive',active:false}, {...target,id:'new',newcomerSince:'2027-01-03'},
    {...target,id:'other',groupId:'b'}, {...target,id:'old',year:'2026'}];
  const groups = [{id:'a',year:'2027'}, {id:'b',year:'2027'}];
  const data = {groups,students,attendances:[{...target,id:'day'}],submissions:[{...target,id:'submitted'}]};
  const state = {currentYear:'2027',groups,students};
  let fail = true;
  const deleted = [];
  const transaction = async (_, run) => {
    const pending = [];
    await run({
      get: async ref => ({ref,data:()=>data[ref.name].find(row=>row.id===ref.id)}),
      delete: ref => pending.push(ref.id)
    });
    if (fail) throw new Error('commit failed');
    deleted.push(...pending);
  };
  const service = {getAll:async (name, filters, options) => {
    assert.equal(options.serverOnly,true);
    return data[name].filter(row=>filters.every(filter=>row[filter.field]===filter.value));
  }};
  const remove = new Function('useAuthStore','auth','reauthenticateWithCredential','EmailAuthProvider','runTransaction','db','doc','DBService',
    'return async function(id,year,password){'+body+'}')(()=>admin,auth,async()=>{}, {credential:()=>({})}, transaction,{},(_,name,id)=>({name,id}),service);
  await assert.rejects(remove.call(state,'a','2027','test'),/commit failed/);
  assert.equal(state.students.length,5);
  assert.equal(state.groups.length,2);
  fail=false;
  await remove.call(state,'a','2027','test');
  assert.deepEqual(deleted.sort(),['a','active','day','inactive','new','submitted']);
  assert.deepEqual(state.students.map(s=>s.id),['other','old']);
  assert.deepEqual(state.groups.map(g=>g.id),['b']);
});

test('담당 교사는 자신의 반 학생만 삭제하고 모든 달의 달란트를 취소한다', async () => {
  const source = await readFile('src/stores/churchStore.js','utf8');
  const body = source.match(/async deleteStudent\(id\) \{([\s\S]*?)\n    \}/)[1];
  const remove = new Function('useAuthStore','return async function(id){'+body+'}')(()=>({user:{id:'teacher'}}));
  const state = {currentYear:'2027',getTeacherGroup:()=>({id:'a'}),
    students:[{id:'one',year:'2027',groupId:'a'},{id:'two',year:'2027',groupId:'b'}],
    updateStudent:async(id,data)=>{assert.equal(id,'one');assert.deepEqual(data,{active:false,talentsDeleted:true});}};
  await remove.call(state,'one');
  await assert.rejects(remove.call(state,'two'));
});
