import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(url.pathname.endsWith('_test'), 'Use a dedicated _test database');
const port = 19471;
let api;
async function start() {
  api = spawn(process.execPath, ['apps/api/dist/index.js'], {
    env: {...process.env, NODE_ENV:'test', PORT:String(port), SEED_DEMO:'true', DATABASE_URL:url.href},
    stdio:['ignore','ignore','inherit']
  });
  for (let i=0; i<100 && api.exitCode === null; i++) {
    await delay(100);
    if (await fetch('http://localhost:'+port+'/health').then(r=>r.ok).catch(()=>false)) return;
  }
  throw Error('API failed to start');
}
async function stop() {
  if (api?.exitCode === null) {
    const stopped = once(api,'exit');
    api.kill('SIGKILL');
    await stopped;
  }
}
async function call(path,token,body,method=body?'POST':'GET') {
  const r = await fetch('http://localhost:'+port+'/api/'+path, {
    method, headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(body)
  });
  const payload = await r.json();
  assert.ok(r.ok,path+' '+JSON.stringify(payload.error));
  return payload.data;
}
const login = (email,password)=>call('auth/login',null,{email,password}).then(data=>data.token);
try {
  await start();
  const admin = await login('admin@lela.sch.ke','Admin@123');
  const accountant = await login('accounts@lela.sch.ke','Accounts@123');
  const [a,b] = await Promise.all(['One','Two'].map(name =>
    call('students',admin,{name,className:'Grade 10'})));
  assert.notEqual(a.admissionNumber,b.admissionNumber);
  const studentId = a.id;
  const email = studentId+'@example.org';
  await call('teachers',admin,{email,name:'Test Teacher',password:'TestTeacher123',roleTitle:'Teacher'});
  const attendance = await call('attendance',admin,{studentId,status:'Late',date:'2026-01-02'});
  const mark = await call('academics',admin,{studentId,subject:'Math',assessment:'Test',score:70});
  await call('academics/'+mark.id,admin,{subject:'Math',assessment:'Test',score:81},'PUT');
  const payment = await call('finance/payments',accountant,{studentId,amount:500,method:'Cash'});
  const expense = await call('finance/expenses',accountant,{amount:50,description:'Paper',category:'Office',recordType:'Expense'});
  await stop();
  await start();
  await login(email,'TestTeacher123');
  for (const [path,id] of [['students',a.id],['students',b.id],['attendance',attendance.id],
      ['finance/payments',payment.id],['finance/expenses',expense.id]]) {
    assert.ok((await call(path,admin)).some(row=>row.id===id),path);
  }
  assert.equal((await call('academics',admin)).find(row=>row.id===mark.id).score,81);
  assert.equal((await call('finance',admin)).find(row=>row.studentId===studentId).paid,500);
  const profile={name:"Register Test",className:"Grade 11",stream:"Gold",guardian:"Test Guardian",guardianPhone:"0700000000"};
  await call("students/"+studentId,admin,profile,"PUT");
  const parentEmail="guardian-"+email;
  await call("students/"+studentId+"/parent",admin,{email:parentEmail,password:"ParentTesting123"});
  const parent=await login(parentEmail,"ParentTesting123");
  const account=(await call("finance",parent))[0];
  await call("finance/fees/"+account.id,accountant,{tuition:900,boarding:500,other:100},"PUT");
  const parentFees=await call("reports/finance",parent);
  assert.equal(parentFees.length,1);
  assert.equal(parentFees[0].balance,1000);
  const results=await call("academics",parent);
  assert.equal(results.length,1);
  assert.equal(results[0].grade,"A");
  const portal=await call("portal",parent);
  assert.equal(portal.length,1);
  assert.equal(portal[0].student,profile.name);
  assert.match(portal[0].notifications,/1000|1,000/);
  assert.equal((await call("dashboard",parent)).metrics[0].value,profile.name);
  assert.equal((await call("attendance",parent)).length,1);
  assert.ok(!(await call("search",parent)).some(r=>r.record.studentId===b.id));
  await assert.rejects(call("attendance",admin,{studentId,status:"Present",date:"2026-01-02"}),/Already marked/);
  await assert.rejects(call("students/"+studentId,parent,profile,"PUT"),/permission/);
  const mpesa={studentId,amount:30,method:"M-Pesa",reference:Date.now().toString().slice(-10)};
  await call("finance/payments",accountant,mpesa);
  await assert.rejects(call("finance/payments",accountant,mpesa),/already recorded/);
  assert.equal((await call("finance",parent))[0].balance,970);
  const staff=(await call("teachers",admin)).find(t=>t.email===email.toLowerCase());
  await call("teachers/"+staff.id,admin,{name:"New Name",role:"Teacher",classes:"Grade 11 Gold",subjects:"English, History"},"PUT");
  assert.deepEqual((await call("teachers",admin)).find(t=>t.id===staff.id).subjects,["English","History"]);
  const directory = await call('accounts',admin);
  assert.ok(!JSON.stringify(directory).includes('password'));
  await assert.rejects(call('accounts',accountant),/permission/);
  const credentials={name:'Permission Test',role:'TEACHER',email:'access-'+email,password:'TempPassword1234',permissions:['attendance']};
  const user = await call('accounts',admin,credentials);
  assert.ok(!('passwordHash' in user));
  await assert.rejects(call('accounts',admin,credentials),/already in use/);
  const restricted=await login(credentials.email,credentials.password);
  await assert.rejects(call('reports/attendance',restricted),/permission/);
  await assert.rejects(call('students',restricted,{name:"Rejected",className:"Grade 10"}),/permission/);
  await call("attendance",restricted,{studentId,status:"Present",date:"2026-01-03"});
  const path='accounts/'+user.id;
  const profileUpdate={name:'Updated user',role:'LIBRARIAN',email:user.email,permissions:['reports'],version:0};
  await assert.rejects(call(path,admin,{...profileUpdate,permissions:['finance']},'PUT'),/outside role/);
  await assert.rejects(call(path,admin,{...profileUpdate,role:'PARENT'},'PUT'),/linked student/);
  const updated=await call(path,admin,profileUpdate,'PUT');
  await assert.rejects(call('dashboard',restricted),/Access changed/);
  const second=await login(user.email,credentials.password);
  const reset=await call(path+'/password',admin,{version:updated.version,password:'Replacement123!'},'PUT');
  await assert.rejects(call('dashboard',second),/Access changed/);
  await assert.rejects(login(user.email,credentials.password),/Invalid email/);
  const third=await login(user.email,'Replacement123!');
  await call(path,admin,{...profileUpdate,disabled:true,version:reset.version},'PUT');
  await assert.rejects(call('dashboard',third),/Access changed/);
  await assert.rejects(login(user.email,'Replacement123!'),/Invalid email/);
  await assert.rejects(call('accounts/usr-admin',admin,{...profileUpdate,disabled:true},'PUT'),/another administrator/);
  await stop();await start();
  assert.ok((await call('accounts',admin)).find(u=>u.id===user.id).disabled);
  await call(path,admin,{...profileUpdate,disabled:false,version:reset.version+1},'PUT');
  await login(user.email,'Replacement123!');
  console.log('Persistence tests passed');
} finally { await stop(); }
