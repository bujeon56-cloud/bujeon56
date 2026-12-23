import {compareGroups} from '../src/utils/groupOrder.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {activeAttendanceYear,teacherGroupForYear,teachersForYear,yearRemovalPlan} from '../src/utils/teacherYears.js';
import {isPastYear} from '../src/utils/sundays.js';
const teachers=[{id:'admin',role:'admin'},{id:'shared',role:'teacher'},{id:'old',role:'teacher',year:'2025'},{id:'unassigned',role:'teacher',year:'2026'},{id:'class',role:'teacher',loginCode:'260208'}];
const groups=[{id:'a',year:'2025',teacherId:'shared'},{id:'b',year:'2026',teacherId:'shared'}];

test('switching years displays the assigned name without mutating the account or removal target',()=>{
 const staff=[
   {id:'old',loginCode:'260106',name:'최근 이름'},
   {id:'new',loginCode:'270106',name:'최근 이름'},
   {id:'shared',name:'공용 계정'},
   {id:'free',year:'2026',name:'배정 대기'},
 ];
 const classes=[
   {year:'2026',teacherId:'old',order:6,teacherName:'이전 담당'},
   {year:'2027',teacherId:'new',order:6,teacherName:'최근 이름'},
   {year:'2026',teacherId:'shared',order:7,teacherName:'첫해 담당'},
   {year:'2027',teacherId:'shared',order:7,teacherName:'다음해 담당'}
 ];
 const names=year=>teachersForYear(staff,classes,year,{useAssignmentName:true}).map(t=>t.name);
 assert.deepEqual(names('2026'),['이전 담당','첫해 담당','배정 대기']);
 assert.deepEqual(names('2027'),['최근 이름','다음해 담당']);
 assert.deepEqual(names('2026'),['이전 담당','첫해 담당','배정 대기']);
 assert.equal(staff[0].name,'최근 이름');
 assert.equal(yearRemovalPlan(staff,classes,'2026',['old'],'admin')[0].teacher,staff[0]);
});

test('a stale 2027 assignment cannot bring 2026 teachers into the roster',()=>{
 const staff=[{id:'a',loginCode:'260101'},{id:'b',year:'2026'},{id:'c',loginCode:'270101'}];
 const stale=staff.slice(0,2).map(t=>({year:'2027',teacherId:t.id}));
 assert.deepEqual(teachersForYear(staff,stale,'2027').map(t=>t.id),['c']);
 assert.deepEqual(teachersForYear(staff,stale,'2026').map(t=>t.id),['a','b']);
});

test('activating an existing year is persisted and applied to the next teacher login', async () => {
 const source = await readFile('src/stores/churchStore.js', 'utf8');
 const activateBody = source.match(/async activateYear\(yearId, password\) \{([\s\S]*?)\n    \},/)[1];
 const initBody = source.match(/async initChurchData\(\{ preserveSelectedYear = false \} = \{\}\) \{([\s\S]*?)\n    \},/)[1];
 const years = new Map([['2025',{isCurrent:false}],['2026',{isCurrent:true}]]);
 const account = {isAdmin:true,user:{id:'admin'}};
 const reads = [];
 const dbService = {getAll:async collection=>{
   reads.push(collection);
   if (collection === 'years') return [...years].map(([id,data])=>({id,...data}));
   if (collection === 'groups') return groups;
   if (collection === 'checkItems') return [{id:'attendance'}];
   return [];
 }};
 let rejectWrite = true;
 const runTransaction = async (_, fn) => {
   const writes = [];
   const result = await fn({
     get:async id=>({id,ref:id,exists:()=>years.has(id),data:()=>years.get(id)}),
     update:(id,fields)=>writes.push([id,fields])
   });
   if (rejectWrite) throw new Error('network');
   for (const [id,fields] of writes) years.set(id,{...years.get(id),...fields});
   return result;
 };
 const actor = {uid:'admin',email:'admin@example.test'};
 const activate = new Function('DBService','db','doc','runTransaction','useAuthStore','auth','EmailAuthProvider','reauthenticateWithCredential','isPastYear',
   `return async function(yearId,password){${activateBody}}`)(
   dbService,{},(_db,_collection,id)=>id,runTransaction,()=>account,{currentUser:actor},
   {credential:(email,password)=>({email,password})}, async (user, credential) => {
     assert.equal(user,actor);
     assert.equal(credential.email,actor.email);
     if (credential.password !== 'confirmed') throw new Error('invalid password');
   }, year=>isPastYear(year,new Date('2025-01-01T00:00:00+09:00')),
 );
 const init = new Function('DBService','useAuthStore','activeAttendanceYear',`return async function({preserveSelectedYear=false}={}){${initBody}}`)(dbService,()=>account,activeAttendanceYear);
 const admin = {years:[{id:'2025',isCurrent:false},{id:'2026',isCurrent:true}],currentYear:'2026',setYear(year){this.currentYear=year;}};
 await assert.rejects(activate.call(admin,'2024','confirmed'),/지난 학년도/);
 assert.equal(isPastYear('2025',new Date('2025-12-31T14:59:59Z')),false);
 assert.equal(isPastYear('2025',new Date('2025-12-31T15:00:00Z')),true);
 await assert.rejects(activate.call(admin,'2025'),/비밀번호/);
 await assert.rejects(activate.call(admin,'2025','wrong'),/invalid password/);
 assert.deepEqual(reads,[]);
 await assert.rejects(activate.call(admin,'2025','confirmed'),/network/);
 assert.equal(admin.currentYear,'2026');
 assert.equal(years.get('2026').isCurrent,true);
 rejectWrite = false;
 await assert.rejects(activate.call(admin,'2027','confirmed'),/찾을 수 없습니다/);
 await activate.call(admin,'2025','confirmed');
 assert.equal(admin.currentYear,'2025');
 assert.equal(years.get('2026').isCurrent,false);
 admin.setYear('2026');
 await init.call(admin, {preserveSelectedYear:true});
 assert.equal(admin.currentYear,'2026');
 account.isAdmin = false;
 account.user = {id:'shared'};
 await assert.rejects(activate.call({},'2026'),/관리자만/);
 const teacher = {};
 account.teacherScope = {uid:'shared',years:await dbService.getAll('years'),groups};
 reads.length = 0;
 await init.call(teacher);
 assert.deepEqual(reads.sort(),['checkItems','students','students']);
 assert.equal(teacher.currentYear,'2025');
 assert.equal(teacherGroupForYear(teacher.groups,teacher.currentYear,account.user.id).id,'a');
});

test('teacher removal requires the current administrator password and the same selected year', async () => {
 const source = await readFile('src/stores/churchStore.js', 'utf8');
 const body = source.match(/async deleteTeachersForYear\(ids, year, password\) \{([\s\S]*?)\n    \},/)[1];
 const actor = {uid:'admin',email:'admin@example.test'};
 const auth = {currentUser:actor};
 const admin = {isAdmin:true,user:{id:actor.uid}};
 const state = {currentYear:'2026',teachers:structuredClone(teachers),groups:structuredClone(groups)};
 const batches = [];
 let switchYear = false;
 const reauthenticate = async (user, credential) => {
   assert.equal(user, actor);
   assert.equal(credential.email, actor.email);
   if (credential.password !== 'confirmed') throw new Error('invalid password');
   if (switchYear) state.currentYear = '2025';
 };
 const remove = new Function('useAuthStore','auth','EmailAuthProvider','reauthenticateWithCredential','yearRemovalPlan','writeBatch','db','doc','arrayUnion',
   `return async function(ids,year,password){${body}}`)(
   () => admin, auth, {credential:(email,password)=>({email,password})}, reauthenticate, yearRemovalPlan,
   () => {
     const writes = [];
     return {update:(...args)=>writes.push(args),commit:async()=>batches.push(writes)};
   }, {}, (_,collection,id)=>`${collection}/${id}`, year=>[year],
 );
 await assert.rejects(remove.call(state,['shared'],'2026',''),/비밀번호/);
 await assert.rejects(remove.call(state,['shared'],'2026','wrong'),/invalid password/);
 switchYear = true;
 await assert.rejects(remove.call(state,['shared'],'2026','confirmed'),/연도가 변경/);
 assert.equal(batches.length,0);
 switchYear = false;
 state.currentYear = '2026';
 await remove.call(state,['shared'],'2026','confirmed');
 assert.equal(batches.length,1);
 assert.equal(state.groups.find(group=>group.year==='2025').teacherId,'shared');
 assert.equal(state.groups.find(group=>group.year==='2026').teacherId,null);
});

test('year creation rejects local and database duplicates before writing or changing selected year',async()=>{
 const source=await readFile('src/stores/churchStore.js','utf8');
 const body=source.match(/async addNewYear\(newYear, copyPreviousSettings = false\) \{([\s\S]*?)\n    \},/)[1];
 const remote=new Set(['2026','2027']),writes=[];
 const transaction={get:async id=>({exists:()=>remote.has(id),data:()=>({isCurrent:id==='2026'})}),set:(...args)=>writes.push(args)};
 const add=new Function('db','doc','runTransaction',`return async function(newYear,copyPreviousSettings=false){${body}}`)({},(_db,_collection,id)=>id,async(_db,fn)=>fn(transaction));
 const state={years:[{id:2026,isCurrent:true}],currentYear:'2026',groups:[]};
 await assert.rejects(add.call(state,'2026'),/이미 존재/);
 await assert.rejects(add.call(state,'2027'),/이미 존재/);
 for(const input of ['',2027.5,'twenty','20270'])await assert.rejects(add.call(state,input),/숫자 4자리/);
 assert.deepEqual(writes,[]);assert.equal(state.currentYear,'2026');assert.equal(state.years[0].isCurrent,true);
 await add.call(state,'2028');
 assert.equal(state.currentYear,'2028');assert.equal(state.years.length,2);
 assert.deepEqual(writes.map(w=>w[0]),['2026','2028']);
 await assert.rejects(add.call(state,'2028'),/이미 존재/);
 assert.equal(writes.length,2);
});
test('2028 copies only class structure in the same transaction as year activation',async()=>{
 const source=await readFile('src/stores/churchStore.js','utf8');
 const body=source.match(/async addNewYear\(newYear, copyPreviousSettings = false\) \{([\s\S]*?)\n    \},/)[1];
 const writes=new Map();
 let active=false;
 const tx={get:async ref=>({exists:()=>ref==='years/2027',data:()=>({isCurrent:active})}),set:(ref,data)=>writes.set(ref,data)};
 const add=new Function('db','doc','runTransaction',`return async function(newYear,copyPreviousSettings=false){${body}}`)({},(_,c,id)=>c+'/'+id,(_,fn)=>fn(tx));
 const old={id:'part1_2026_g1_2027',year:'2027',departmentId:'part1',name:'1목장',order:1,teacherId:'old',teacherName:'이전',loginCode:'270101',email:'old'};
 const state={years:[{id:'2027',isCurrent:true}],currentYear:'2027',groups:[old]};
 await assert.rejects(add.call(state,'2028',true),/활성 연도/);
 assert.equal(writes.size,0);
 active=true;
 await add.call(state,'2028',true);
 const copy=state.groups[1];
 assert.equal(writes.get('groups/'+copy.id),copy);
 assert.equal(copy.year,'2028');
 assert.equal(copy.teacherId,null);
 assert.equal(copy.teacherName,'미배정');
 assert.equal(copy.loginCode,undefined);
 assert.equal(copy.email,undefined);
 assert.equal(old.teacherId,'old');
 assert.equal(writes.size,3);
});
test('year list includes assigned, unassigned and legacy class accounts but excludes other years',()=>{
 assert.deepEqual(teachersForYear(teachers,groups,'2026').map(t=>t.id),['shared','unassigned','class']);
 assert.deepEqual(teachersForYear(teachers,groups,'2025').map(t=>t.id),['shared','old']);
});

test('year deletion protects existing records and activates the newest remaining year', async () => {
 const source = await readFile('src/stores/churchStore.js', 'utf8');
 const body = source.match(/async deleteYear\(yearId\) \{([\s\S]*?)\n    \},/)[1];
 const years = [{id:'2025'},{id:'2026'},{id:'2027',isCurrent:true}];
 const related = {};
 const writes = [];
 const account = {isAdmin:false};
 const transaction = {
   get:async id => ({exists:()=>years.some(year=>year.id===id),data:()=>years.find(year=>year.id===id)}),
   set:(id,fields)=>writes.push([id,fields]), delete:id=>writes.push(id)
 };
 const remove = new Function('DBService','db','doc','runTransaction','useAuthStore','teachersForYear',
   `return async function(yearId){${body}}`)(
   {getAll:async collection=>collection==='years'?years:related[collection]||[]},
   {},(_db,_col,id)=>id,async(_db,fn)=>fn(transaction),()=>account,teachersForYear
 );
 const state = {years:[...years],currentYear:'2027'};
 await assert.rejects(remove.call(state,'2027'),/관리자만/);
 account.isAdmin = true;
 related.attendances = [{year:'2027'}];
 await assert.rejects(remove.call(state,'2027'),/출석 기록/);
 assert.deepEqual(writes,[]);
 assert.equal(state.currentYear,'2027');
 delete related.attendances;
 await remove.call(state,'2027');
 assert.deepEqual(writes,[['2026',{isCurrent:true}],'2027']);
 assert.deepEqual(state.years.map(year=>year.id),['2026','2025']);
 assert.equal(state.currentYear,'2026');
 years.splice(0,years.length,{id:'2026',isCurrent:true});
 await assert.rejects(remove.call(state,'2026'),/마지막 연도/);
 assert.equal(writes.length,2);
});
test('bulk removal affects only selected-year assignments and retains other-year membership',()=>{
 const plan=yearRemovalPlan(teachers,groups,'2026',['shared','class','shared'],'admin');
 assert.equal(plan.length,2);assert.deepEqual(plan[0].groups.map(g=>g.id),['b']);
 const updatedTeachers=teachers.map(t=>({...t,removedYears:plan.find(p=>p.teacher.id===t.id)?.removedYears}));
 const updatedGroups=groups.map(g=>g.id==='b'?{...g,teacherId:null}:g);
 assert.equal(teachersForYear(updatedTeachers,updatedGroups,'2026').some(t=>t.id==='class'||t.id==='shared'),false);
 assert.equal(teachersForYear(updatedTeachers,updatedGroups,'2025').some(t=>t.id==='shared'),true);
 assert.equal(groups[0].teacherId,'shared');
});
test('admin, own account and stale selections cannot be bulk removed',()=>{
 for(const ids of [['admin'],['missing'],['old']])assert.throws(()=>yearRemovalPlan(teachers,groups,'2026',ids,'admin'));
 assert.throws(()=>yearRemovalPlan(teachers,groups,'2026',['shared'],'shared'));
});

test('teachers are sorted by department and numeric class order; admins never appear',()=>{
 const staff=[{id:'admin',role:'admin',year:'2026'},...['p2','g14','g2','g1','none'].map(id=>({id,role:'teacher',year:'2026'}))];
 const classes=[{id:'x',teacherId:'g14',year:'2026',departmentId:'part1',order:14},{id:'y',teacherId:'g2',year:'2026',departmentId:'part1',order:'2'},{id:'z',teacherId:'g1',year:'2026',departmentId:'part1',order:1},{id:'w',teacherId:'p2',year:'2026',departmentId:'part2',order:1}];
 assert.deepEqual(teachersForYear(staff,classes,'2026').map(t=>t.id),['g1','g2','g14','p2','none']);
 assert.deepEqual(staff.map(t=>t.id),['admin','p2','g14','g2','g1','none']);
});

test('all group views use department then visible class number, including inconsistent stored order',()=>{
 const groups=[{departmentId:'part2',name:'2목장',order:1},{departmentId:'part1',name:'10목장',order:1},{departmentId:'part2',name:'1목장',order:99},{departmentId:'part1',name:'2목장',order:99},{departmentId:'part1',name:'1목장',order:8}];
 assert.deepEqual([...groups].sort(compareGroups).map(g=>g.departmentId+':'+g.name),['part1:1목장','part1:2목장','part1:10목장','part2:1목장','part2:2목장']);
 const staff=groups.map((g,i)=>({id:String(i),role:'teacher',year:'2026'}));
 const assigned=groups.map((g,i)=>({...g,year:'2026',teacherId:String(i)}));
 assert.deepEqual(teachersForYear(staff,assigned,'2026').map(t=>t.id),['4','3','1','2','0']);
});
