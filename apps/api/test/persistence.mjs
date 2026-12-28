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
  console.log('Persistence tests passed');
} finally { await stop(); }
