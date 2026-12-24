import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPinia, setActivePinia } from 'pinia';

test('Firebase Auth identity controls login and session restoration; demo credentials cannot bypass it', async () => {
 const source = await readFile('src/stores/authStore.js', 'utf8');
 const stored = new Map([['bujeon_user_session', JSON.stringify({id:'fake', role:'admin'})]]);
 globalThis.localStorage={removeItem:key=>stored.delete(key),getItem:key=>stored.get(key)};
 let signedOut=0; let denyLogin=false; let expectedEmail='teacher@example.com';
 const persistenceChanges=[];
 const fakeAuth={currentUser:null,app:{options:{projectId:'test-project'}}};
 let profile={role:'teacher', name:'교사', id:'firebase-uid'};
 let profileError;
 let activeYear='2026';
 const assignedGroups=[{year:'2026',teacherId:'firebase-uid',id:'g1'}];
 const db={
   getOne:async (col,id)=>{assert.equal(col,'users');assert.equal(id,'firebase-uid');if(profileError) throw profileError;return profile;},
   getAll:async (col,filters,options)=>{
     assert.deepEqual(options,{serverOnly:true});
     if(col==='years') return [{id:'2026',isCurrent:activeYear==='2026'},{id:'2027',isCurrent:activeYear==='2027'}];
     assert.equal(col,'groups');
     assert.deepEqual(filters,[{field:'teacherId',op:'==',value:'firebase-uid'}]);
     return assignedGroups;
   }
 };
 globalThis.__authTest={DBService:db,formatTeacherName:name=>name,auth:fakeAuth,authReady:Promise.resolve(),
   setLoginPersistence:async remember=>{persistenceChanges.push(remember);},
   signInWithEmailAndPassword:async (auth,email,password)=>{
     assert.equal(email,expectedEmail);
     if(denyLogin) throw Object.assign(new Error('denied'),{code:'auth/invalid-credential'});
     auth.currentUser={uid:'firebase-uid'};
   },
   signOut:async auth=>{signedOut++;auth.currentUser=null;},sendPasswordResetEmail:async()=>{}};
 const transformed=source.replace(/import \{ DBService[^\n]+\n/,'').replace(/import \{ auth,[^\n]+\n/,`const {DBService,formatTeacherName,auth,authReady,setLoginPersistence,signInWithEmailAndPassword,signOut,sendPasswordResetEmail}=globalThis.__authTest;\n`);
 // Relative Pinia import is resolved by an absolute file URL in the in-memory module.
 const code=transformed.replace("from 'pinia'",`from '${import.meta.resolve('pinia')}'`)
   .replace("from '../utils/classAccounts.js'",`from '${import.meta.resolve('../src/utils/classAccounts.js')}'`)
   .replace("from '../utils/teacherYears.js'",`from '${import.meta.resolve('../src/utils/teacherYears.js')}'`);
 const {useAuthStore}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 setActivePinia(createPinia()); const store=useAuthStore();
 await store.initAuth(); assert.equal(store.user,null); assert.equal(stored.has('bujeon_user_session'),false);
 const user=await store.login('teacher@example.com','proper-password'); assert.equal(user.id,'firebase-uid'); assert.equal(store.isAdmin,false);
 assert.deepEqual(persistenceChanges.splice(0),[false]);
 const restoredStore=useAuthStore(createPinia());
 profileError=Object.assign(new Error('offline'),{code:'unavailable'});
 await restoredStore.initAuth();
 assert.equal(restoredStore.isAuthenticated,false);
 assert.equal(fakeAuth.currentUser.uid,'firebase-uid');
 profileError=undefined;
 await restoredStore.initAuth();
 assert.equal(restoredStore.user.id,'firebase-uid');
 assert.equal(restoredStore.error,null);
 expectedEmail='260114@accounts.bujeon56.invalid';
 await store.login('20260114','proper-password');
 await store.login('260114','proper-password');
 assert.equal(store.user.id,'firebase-uid');
 expectedEmail='bujeon56@accounts.bujeon56.invalid';
 await store.login('bujeon56','proper-password');
 assert.equal(store.isAdmin,false);
 activeYear='2027';
 await restoredStore.initAuth();
 assert.equal(restoredStore.user,null);
 assert.equal(fakeAuth.currentUser,null);
 assert.match(restoredStore.error,/2027년도에 배정된 반이 없습니다/);
 await assert.rejects(store.login('bujeon56','proper-password'),/2027년도에 배정된 반이 없습니다/);
 assert.equal(fakeAuth.currentUser,null);
 profile={...profile,role:'admin'};
 persistenceChanges.length=0;
 await store.login('bujeon56','proper-password',true);
 assert.equal(store.isAdmin,true);
 assert.deepEqual(persistenceChanges.splice(0),[false,false]);
 profile={...profile,role:'teacher'};
 expectedEmail='teacher@example.com';
 assignedGroups.push({year:'2027',teacherId:'firebase-uid',id:'g2'});
 await store.login('teacher@example.com','proper-password',true);
 assert.equal(store.isTeacher,true);
 assert.deepEqual(persistenceChanges.splice(0),[false,true]);
 const removeItem = localStorage.removeItem;
 localStorage.removeItem = () => { throw new Error('Browser storage blocked'); };
 await store.logout();
 localStorage.removeItem = removeItem;
 assert.equal(store.user,null);
 assert.equal(store.teacherScope,null);
 assert.equal(fakeAuth.currentUser,null);
 await restoredStore.initAuth(); assert.equal(restoredStore.user,null);
 denyLogin=true;
 await assert.rejects(store.login('teacher@example.com','admin1234'));
 assert.equal(store.isAuthenticated,false);
 denyLogin=false; profile=null;
 await assert.rejects(store.login('teacher@example.com','proper-password'),/교직원 문서가 없습니다.*test-project.*users\/firebase-uid/);
 profile={role:'Admin'};
 await assert.rejects(store.login('teacher@example.com','proper-password'),/role.*Admin/);
 assert.equal(store.isAuthenticated,false);
 assert.equal(fakeAuth.currentUser,null); assert.ok(signedOut>=3);
 delete globalThis.__authTest;
});

test('cloud failures never fall back to local storage or return success',async()=>{
 let source=await readFile('src/api/storage.js','utf8');
 source=source.replace(/import \{\s*db,[\s\S]+?\} from '\.\/firebase';/,`const {db,isFirebaseConfigured,collection,doc,setDoc,getDoc,getDocs,updateDoc,deleteDoc,query,where,orderBy,onSnapshot,runTransaction}=globalThis.__dbTest;`);
 source=source.replace("from '../utils/studentFields.js'",`from '${import.meta.resolve('../src/utils/studentFields.js')}'`).replace("from '../utils/attendanceChecks.js'",`from '${import.meta.resolve('../src/utils/attendanceChecks.js')}'`);
 const failure=Object.assign(new Error('denied'),{code:'permission-denied'});
 const fail=async()=>{throw failure;};
 globalThis.__dbTest={db:{},isFirebaseConfigured:true,collection:()=>({}),doc:()=>({}),setDoc:fail,getDoc:fail,getDocs:fail,deleteDoc:fail,runTransaction:fail};
 globalThis.localStorage={getItem:()=>{throw new Error('LOCAL FALLBACK USED');},setItem:()=>{throw new Error('LOCAL FALLBACK USED');}};
 const {DBService}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const operations=[()=>DBService.getAll('students'),()=>DBService.getOne('users','u'),()=>DBService.set('students','s',{}),()=>DBService.delete('students','s'),()=>DBService.getGroupAttendance('2026','2026-10-25','g'),()=>DBService.saveStudentAttendance('2026','2026-10-25','g','s',{}),()=>DBService.getSubmissionStatus('2026','2026-10-25','g'),()=>DBService.submitAttendance('2026','2026-10-25','g',{id:'t',name:'교사'}),()=>DBService.unlockAttendance('2026','2026-10-25','g')];
 for(const operation of operations) await assert.rejects(operation,error=>error===failure);
 delete globalThis.__dbTest;
});

import { recoverRoute } from '../src/router/recoverRoute.js';

test('stale login chunks update the worker and reload once without losing in-progress edits', async()=>{
  const calls=[], storage=new Map();
  const worker=new EventTarget();
  worker.controller={};
  worker.getRegistration=async()=>({
    installing:{},
    update:async()=>{calls.push('update');worker.dispatchEvent(new Event('controllerchange'));}
  });
  const browser={
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    navigator:{serviceWorker:worker,onLine:true},
    location:{reload:()=>calls.push('reload')},
    dispatchEvent:e=>calls.push(e.type)
  };
  const error=new TypeError('Failed to fetch dynamically imported module: https://example.org/assets/AdminLayout-old.js');
  const login={matched:[{}],name:'Login'};
  assert.equal(await recoverRoute(new Error('invalid credentials'),login,browser),false);
  assert.equal(await recoverRoute(error,{matched:[{}],name:'AdminSettings'},browser),false);
  assert.equal(await recoverRoute(error,login,browser),true);
  assert.equal(await recoverRoute(error,{matched:[]},browser),false);
  assert.deepEqual(calls,['bujeon-error','update','reload','bujeon-error']);
});

test('manual popups wait for confirmed settings and follow each role independently', async () => {
  const {watch,ref,reactive,nextTick,effectScope}=await import('vue');
  const store=await readFile('src/stores/churchStore.js','utf8');
  const header=await readFile('src/components/AppHeader.vue','utf8');
  const storage=await readFile('src/api/storage.js','utf8');
  const visibility=new Function('return '+store.split('manualVisibility: ')[1].split(',\n    currentTeachers:')[0].split(',\r\n    currentTeachers:')[0])();
  const subscribe=new Function('onSnapshot','collection','db','return function '+storage.slice(storage.indexOf('watchCheckItems('),storage.indexOf('async getOne(')).trim().slice(0,-1));
  const attach=new Function('watch','ref','auth','church','DBService',header.slice(header.indexOf('const manualOpen ='),header.indexOf('const router ='))+'\nreturn onManualVisibility');
  for(const role of ['admin','teacher']){
    const key=role==='admin'?'showAdminManual':'showTeacherManual';
    const other=role==='admin'?'showTeacherManual':'showAdminManual';
    const auth=reactive({user:{id:role,role}});
    const church=reactive({initialized:true,loginManualEnabled:null,checkItems:[],get manualVisibility(){return visibility(this)}});
    assert.equal(church.manualVisibility[role],false);
    let notify;
    const api={isUsingCloud:()=>true,watchCheckItems:subscribe((_,opts,callback)=>{
      assert.equal(opts.includeMetadataChanges,true);
      notify=(data,metadata={})=>callback({metadata,docs:[{id:'attendance',data:()=>data}]});
      return ()=>{};
    },()=>{},null)};
    const scope=effectScope();
    const visible=scope.run(()=>attach(watch,ref,auth,church,api));
    notify({[key]:true},{fromCache:true});
    notify({[key]:true},{hasPendingWrites:true});
    assert.equal(church.loginManualEnabled,null);
    notify({[key]:false,[other]:true});
    assert.equal(church.loginManualEnabled,false);
    notify({[key]:true});
    assert.equal(church.loginManualEnabled,false);
    auth.user=null;
    await nextTick();
    church.loginManualEnabled=null;
    auth.user={id:role,role};
    await nextTick();
    notify({[key]:true,[other]:false});
    assert.equal(church.loginManualEnabled,true);
    visible(true);
    visible(false);
    notify({[key]:true});
    assert.equal(church.loginManualEnabled,false);
    scope.stop();
  }
});
