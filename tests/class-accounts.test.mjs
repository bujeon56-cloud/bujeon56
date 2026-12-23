import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {groupNumber} from '../src/utils/groupOrder.js';
import {classAccountIssue,validateRosterBatch} from '../src/utils/classAccounts.js';
import {classes2026,classesForYear,classLoginEmail,initialPassword,credentialCsv,provisionClasses,parseTeacherRoster} from '../src/utils/classAccounts.js';

test('year preparation uses only that year and its actual classes in numeric order',()=>{
 const groups=[{id:'old',year:'2026',departmentId:'part1',name:'1목장',order:1},
  {id:'b',year:'2027',departmentId:'part2',name:'3목장',order:1},
  {id:'a',year:'2027',departmentId:'part1',name:'10목장',order:1},
  {id:'c',year:'2027',departmentId:'part1',name:'2목장',order:99}];
 const rows=classesForYear(groups,'2027');
 assert.deepEqual(rows.map(r=>r.code),['270102','270110','270203']);
 assert.deepEqual(rows.map(r=>r.id),['c','a','b']);
 assert.equal(classLoginEmail('20270110'),rows[1].email);
 assert.equal(initialPassword(rows[0].code),'@270102#');
 assert.equal(parseTeacherRoster('2,3,새 선생님',rows).get('270203'),'새 선생님');
 assert.throws(()=>parseTeacherRoster('1,1,없는 목장',rows));
 assert.deepEqual(classesForYear(groups,'2028'),[]);
 assert.ok(credentialCsv(rows).includes('"2027"'));
 assert.equal(groups[0].year,'2026');
});

test('duplicate or unsupported class numbers cannot create colliding yearly accounts',()=>{
 const group={id:'a',year:'2027',departmentId:'part1',name:'1목장',order:1};
 assert.throws(()=>classesForYear([group,{...group,id:'b'}],'2027'),/중복/);
 assert.throws(()=>classesForYear([{...group,name:'100목장'}],'2027'));
 assert.throws(()=>classesForYear([{...group,departmentId:'other'}],'2027'));
});
test('2026 accounts use the requested 260101, 260114, 260201 through 260208 format',()=>{
 const rows=classes2026();assert.equal(rows.length,22);assert.equal(new Set(rows.map(r=>r.code)).size,22);
 assert.equal(rows.filter(r=>r.departmentId==='part1').length,14);assert.equal(rows.filter(r=>r.departmentId==='part2').length,8);
 assert.equal(rows[0].code,'260101');assert.equal(rows[13].code,'260114');assert.equal(rows[14].code,'260201');assert.equal(rows[21].code,'260208');
 assert.equal(classLoginEmail(' 260114 '),'260114@accounts.bujeon56.invalid');assert.equal(classLoginEmail('admin@example.com'),'admin@example.com');
});
test('initial passwords use @ and # and the CSV exports the same credentials',()=>{
 const rows=classes2026().map(row=>({...row,password:initialPassword(row.code)}));
 assert.equal(new Set(rows.map(r=>r.password)).size,22);
 for(const row of rows)assert.equal(row.password,`@${row.code}#`);
 assert.equal(initialPassword('270101'),'@270101#');
 const csv=credentialCsv(rows);assert.ok(csv.startsWith('\uFEFF'));assert.equal(csv.split('\r\n').length,23);assert.ok(csv.includes(rows[0].password));assert.ok(csv.includes('"260114"'));
});
test('batch failure preserves completed credentials and resumes only remaining rows',async()=>{
 const rows=classes2026().slice(0,3).map(row=>({...row,password:initialPassword(row.code),status:'pending'}));
 const calls=[];let fail=true;
 const services={provision:async row=>{calls.push(row.code);if(row.code==='260102'&&fail)throw new Error('network');return 'created';}};
 const report=(code,status,message)=>Object.assign(rows.find(r=>r.code===code),{status,error:message});
 await provisionClasses(rows,services,report);
 assert.deepEqual(rows.map(r=>r.status),['created','failed','pending']);
 fail=false;await provisionClasses(rows,services,report);
 assert.deepEqual(calls,['260101','260102','260102','260103']);assert.ok(rows.every(r=>r.status==='created'));
});

test('teacher roster validates class numbers and preserves the provided names',()=>{
 const rows=classes2026();
 const roster=parseTeacherRoster('1,1,교사 가\n2,5,미정\n2,8,교사 나',rows);
 assert.equal(roster.get('260101'),'교사 가');assert.equal(roster.get('260205'),'미정');
 assert.throws(()=>parseTeacherRoster('2,9,교사',rows),/1행: 2026년 2부 9목장이 목록에 없습니다/);
 assert.throws(()=>parseTeacherRoster('1,1,교사\n1,1,다른교사',rows),/2행: 1부 1목장이 1행에도 입력/);
});

test('2027 roster matches displayed class names for spreadsheet and comma-separated input', () => {
 const rows = classesForYear([
   { id: 'old', year: '2026', departmentId: 'part1', name: '1목장', order: 1 },
   { id: 'a', year: '2027', departmentId: 'part1', name: '３반', order: 1 },
   { id: 'b', year: '2027', departmentId: 'part2', name: '목장 5', order: 1 },
 ], '2027');
 assert.deepEqual(rows.map(row => row.code), ['270103', '270205']);
 assert.deepEqual([...parseTeacherRoster('１부\t０３반\t교사 가\n2부，목장 5，교사 나', rows)], [
   ['270103', '교사 가'], ['270205', '교사 나'],
 ]);
 assert.throws(() => parseTeacherRoster('1,1,교사', rows), /2027년 1부 1목장이 목록에 없습니다/);
 assert.throws(() => parseTeacherRoster('1,3,교사 가\n1부,03반,교사 나', rows), /2행: 1부 3목장이 1행에도 입력/);
 const issues = [];
 const pasted = '부서,목장번호,선생님\n1부 3반 교사 가\n260103,다른 연도\n270205,교사 나\n1,3,중복 이름';
 assert.deepEqual([...parseTeacherRoster(pasted, rows, { onInvalid: issue => issues.push(issue) })], [
   ['270103', '교사 가'], ['270205', '교사 나'],
 ]);
 assert.match(issues[0], /3행: 2027년 아이디 260103/);
 assert.match(issues[1], /5행: 1부 3목장이 2행/);
});

test('full year IDs and pasted phone number forms resolve to the existing six-digit account',()=>{
 for(const input of ['20260114','260114','２０２６０１１４','2026-01-14',' 2026 01 14 ','20260114\u200B']) assert.equal(classLoginEmail(input),'260114@accounts.bujeon56.invalid');
 assert.equal(classLoginEmail('20260208'),'260208@accounts.bujeon56.invalid');
});

test('roster can plan new groups in an empty selected year without accepting a different year code', () => {
 const newGroups = [];
 const errors = [];
 const result = parseTeacherRoster('1부,2목장,교사 가\n270205,교사 나\n260103,다른 연도\n270102,중복', [], {
   year:'2027', onNewGroup:group=>newGroups.push(group), onInvalid:error=>errors.push(error),
 });
 assert.deepEqual([...result], [['270102','교사 가'], ['270205','교사 나']]);
 assert.deepEqual(newGroups.map(group=>[group.id,group.year,group.newGroup]), [
   ['part1_2027_g2','2027',true], ['part2_2027_g5','2027',true],
 ]);
 assert.match(errors[0], /2027년 아이디 260103/);
 assert.match(errors[1], /4행: 아이디 270102이 1행에도 입력/);
});

test('registering a new group writes its teacher and group together and preserves state on failure', async () => {
 const source = (await readFile('src/api/classAccounts.js','utf8')).replace(/^import .*\r?\n/gm,'').replace('export function','function');
 const groups = [], users = [], persisted = new Map();
 let rejectCommit = true;
 const provisioner = new Function('auth','db','doc','runTransaction','createStaffAccount','groupNumber','classesForYear','classAccountIssue',
   `${source}\nreturn classProvisioner;`)(
   {currentUser:{uid:'admin'}}, {}, (_,collection,id)=>`${collection}/${id}`,
   async (_, callback) => {
     const writes = [];
     await callback({
       get: async ref=>({exists:()=>persisted.has(ref),data:()=>persisted.get(ref)}),
       set: (ref, data)=>writes.push([ref,data]),
     });
     if (rejectCommit) throw new Error('저장 실패');
     for (const [ref,data] of writes) persisted.set(ref,data);
   }, async (_, __, saveProfile)=>saveProfile('new-teacher'), groupNumber,classesForYear,classAccountIssue,
 );
 const row = {id:'part1_2027_g2',year:'2027',departmentId:'part1',departmentName:'1부',
   name:'2목장',order:2,code:'270102',email:classLoginEmail('270102'),teacherName:'샘플',password:'270102',newGroup:true};
 await assert.rejects(provisioner(groups,users).provision({...row,code:'260102'}),/등록 연도/);
 await assert.rejects(provisioner(groups,[{email:row.email,role:'teacher',year:'2026'}]).provision(row),/기존 계정/);
 persisted.set('years/2027',{isCurrent:false});
 await assert.rejects(provisioner(groups,users).provision(row),/활성 연도/);
 persisted.set('years/2027',{isCurrent:true});
 await assert.rejects(provisioner(groups,users).provision(row),/저장 실패/);
 assert.equal(persisted.size,1);
 assert.deepEqual(groups,[]);
 assert.deepEqual(users,[]);
 rejectCommit = false;
 assert.equal(await provisioner(groups,users).provision(row),'created');
 assert.equal(persisted.get('groups/part1_2027_g2').teacherId,'new-teacher');
 assert.equal(persisted.get('users/new-teacher').groupId,'part1_2027_g2');
 assert.equal(persisted.get('users/new-teacher').year,'2027');
 assert.equal(persisted.get('groups/part1_2027_g2').year,'2027');
 assert.equal(groups.length,1);
 assert.equal(users.length,1);
 const previous=structuredClone(persisted.get('groups/part1_2027_g2'));
 const next={...row,id:'part1_2028_copy2',year:'2028',newGroup:false,code:'280102',email:classLoginEmail('280102')};
 const stale={...next,teacherId:'new-teacher'};
 await assert.rejects(provisioner([...groups,stale],users).provision(next),/배정된 교사/);
 const copy={...next,teacherId:null};
 persisted.set('years/2028',{isCurrent:true});
 persisted.set('groups/'+copy.id,copy);
 groups.push(copy);
 const reuse={id:'2028-account',role:'teacher',year:'2028',name:next.teacherName,email:next.email,loginCode:next.code,removedYears:['2027','2028']};
 users.push(reuse);
 persisted.set('users/'+reuse.id,reuse);
 next.reuseId=reuse.id;
 const service=provisioner(groups,users);
 persisted.set('users/'+reuse.id,{...reuse,year:'2027'});
 await assert.rejects(service.provision(next),/계정 정보/);
 assert.equal(copy.teacherId,null);
 persisted.set('users/'+reuse.id,reuse);
 assert.equal(await service.provision(next),'existing');
 assert.equal(copy.teacherId,reuse.id);
 assert.deepEqual(reuse.removedYears,['2027']);
 assert.equal(reuse.groupId,copy.id);
 assert.deepEqual(persisted.get('groups/part1_2027_g2'),previous);
});

test('a 2028 batch checks every row before registration and isolates identical numbers across years',async()=>{
 const years=['2026','2027','2028'].map(id=>({id,isCurrent:id==='2028'}));
 const groups=years.flatMap(({id:year})=>['part1','part2'].flatMap(departmentId=>
   Array.from({length:12},(_,i)=>({year,departmentId,id:departmentId+'_'+year+'_g'+(i+1),name:(i+1)+'목장',order:i+1,teacherId:year==='2028'?null:'old'}))));
 const rows=classesForYear(groups,'2028');
 assert.equal(rows.length,24);
 assert.equal(rows[0].code,'280101');
 assert.equal(rows.at(-1).code,'280212');
 const check=(batch,users=[],active=years)=>validateRosterBatch(batch,groups,users,active,'2028');
 check(rows);
 assert.throws(()=>check([...rows,rows[0]]),/아이디/);
 assert.throws(()=>check([...rows.slice(0,-1),{...rows.at(-1),email:classLoginEmail('270212')}]),/아이디/);
 assert.throws(()=>check(rows,[],[...years,{id:'2029',isCurrent:true}]),/활성 연도/);
 assert.throws(()=>check(rows,[{role:'teacher',year:'2027',email:rows[0].email}]),/기존 계정/);
 groups.at(-1).teacherId='old';
 assert.throws(()=>check(rows),/280212/);
 groups.at(-1).teacherId=null;
 const prior=structuredClone(groups.filter(g=>g.year!=='2028'));
 const users=[];
 const docs=new Map(groups.map(g=>['groups/'+g.id,{...g}]));
 const active={isCurrent:true};
 docs.set('years/2028',active);
 const src=(await readFile('src/api/classAccounts.js','utf8')).replace(/^import .*\r?\n/gm,'').replace('export function','function');
 const factory=new Function('auth','db','doc','runTransaction','createStaffAccount','groupNumber','classesForYear','classAccountIssue',
   src+'\nreturn classProvisioner;')({currentUser:{uid:'admin'}},{},(_,c,id)=>c+'/'+id,async(_,fn)=>{
     await fn({
       get:async key=>({exists:()=>docs.has(key),data:()=>docs.get(key)}),
       set:(key,value)=>docs.set(key,{...docs.get(key),...value}),
     });
   },async(email,password,save)=>save(email.split('@')[0]),groupNumber,classesForYear,classAccountIssue);
 const service=factory(groups,users);
 const report=(code,status)=>{rows.find(r=>r.code===code).status=status;};
 for(const row of rows)row.teacherName='담당'+row.code;
 await provisionClasses(rows,service,(code,status)=>{
   report(code,status);
   if(code==='280106' && status==='created')active.isCurrent=false;
 });
 assert.equal(users.length,6);
 assert.equal(rows[6].status,'failed');
 assert.equal(docs.has('users/280107'),false);
 active.isCurrent=true;
 check(rows.slice(6),users);
 await provisionClasses(rows,service,report);
 assert.equal(users.length,24);
 for(const row of rows){
   assert.equal(docs.get('groups/'+row.id).teacherId,row.code);
   assert.equal(docs.get('users/'+row.code).year,'2028');
   assert.equal(docs.get('users/'+row.code).groupId,row.id);
 }
 for(const g of prior)assert.deepEqual(docs.get('groups/'+g.id),g);
});

test('administrator alias resolves to a separate Auth account without changing email login',()=>{
 assert.equal(classLoginEmail(' bujeon56 '),'bujeon56@accounts.bujeon56.invalid');
 assert.equal(classLoginEmail('BUJEON56'),'bujeon56@accounts.bujeon56.invalid');
 assert.equal(classLoginEmail('bujeon56@gmail.com'),'bujeon56@gmail.com');
});
