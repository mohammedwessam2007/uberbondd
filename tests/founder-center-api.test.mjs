import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, FREE_MODEL, startEconomicOutcomeMission } from '../api/founder-center.mjs';

function invoke(handler,{method='GET',body=null,headers={}}={}){
  return new Promise((resolve,reject)=>{
    const req={method,body,headers:method==='POST'&&!('authorization' in headers)?{...headers,authorization:'Bearer test-admin'}:headers};
    const res={statusCode:200,status(n){this.statusCode=n;return this},json(payload){resolve({status:this.statusCode,payload});}};
    Promise.resolve(handler(req,res)).catch(reject);
  });
}

test('status reports server-backed free-only model, relay and economic mission readiness without secrets',async()=>{
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',VERCEL_OIDC_TOKEN:'test-oidc-status',GITHUB_TOKEN:'test-gh-status',GITHUB_REPOSITORY:'o/r',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_ENV:'preview',DATABASE_URL:'test-db-status'}});
  const r=await invoke(h);
  assert.equal(r.status,200); assert.equal(r.payload.model,FREE_MODEL); assert.equal(r.payload.modelPricing,'FREE_ONLY_NO_PAID_FALLBACK'); assert.equal(r.payload.modelReady,true); assert.equal(r.payload.relayReady,true); assert.equal(r.payload.economicMissionReady,true); assert.doesNotMatch(JSON.stringify(r.payload),/test-oidc-status|test-gh-status|test-db-status/);
});

test('ordinary chat still uses Vercel OIDC against the fixed free model',async()=>{
  let seen;
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',VERCEL_OIDC_TOKEN:'test-oidc-token',VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},root:'/definitely/missing',fetch:async(url,init)=>{seen={url,init,body:JSON.parse(init.body)};return {ok:true,status:200,text:async()=>JSON.stringify({choices:[{message:{content:'server answer'}}],usage:{total_tokens:12}})};}});
  const r=await invoke(h,{method:'POST',headers:{host:'center.test',origin:'https://center.test'},body:{action:'chat',message:'hello',history:[{role:'user',content:'prior'}]}});
  assert.equal(r.status,200); assert.equal(r.payload.answer,'server answer'); assert.equal(seen.url,'https://ai-gateway.vercel.sh/v1/chat/completions'); assert.equal(seen.init.headers.authorization,'Bearer test-oidc-token'); assert.equal(seen.body.model,FREE_MODEL); assert.equal(seen.body.stream,false);
});

test('economic founder command is intercepted before conversational model and becomes mission state',async()=>{
  let modelCalled=false;
  let seenMessage='';
  const h=createHandler({
    env:{ADMIN_TOKEN:'test-admin',VERCEL_OIDC_TOKEN:'test-outcome-token'},
    fetch:async()=>{modelCalled=true;throw new Error('economic command must not reach model')},
    startOutcomeMission:async message=>{seenMessage=message;return {recognized:true,ok:true,status:'FOUNDER_OUTCOME_MISSION_ACTIVE',missionId:'mission-1',deadlineAt:'2026-09-11T09:00:00.000Z',terminal:false,answer:'Mission ACTIVE'};}
  });
  const message='Make me as much money as possible legally before 12:00 PM today. PayPal.me/Sarawessam';
  const r=await invoke(h,{method:'POST',headers:{host:'center.test',origin:'https://center.test'},body:{action:'chat',message}});
  assert.equal(r.status,200);
  assert.equal(r.payload.status,'FOUNDER_OUTCOME_MISSION_ACTIVE');
  assert.equal(r.payload.terminal,false);
  assert.equal(seenMessage,message);
  assert.equal(modelCalled,false);
});

test('economic bridge persists normalized mission without raw founder chat and dispatches durable jobs',async()=>{
  const logs=[]; const jobs=[];
  const privateText='Make me as much money as possible legally until 12:00 PM today while I sleep. New spend ceiling is $0. PayPal.me/Sarawessam PRIVATE CHAT MARKER';
  const result=await startEconomicOutcomeMission({
    env:{ADMIN_TOKEN:'test-admin',DATABASE_URL:'test-db',VERCEL_GIT_COMMIT_SHA:'d'.repeat(40)},
    message:privateText,
    now:new Date('2026-09-10T23:32:00.000Z'),
    getEconomicContext:async()=>({
      store:{log:async(type,detail)=>{logs.push({type,detail});return {id:`log-${logs.length}`};}},
      queue:{enqueue:async(type,payload,options)=>{jobs.push({type,payload,options});return {id:`job-${jobs.length}`};}},
      cfg:{}
    })
  });
  assert.equal(result.recognized,true);
  assert.equal(result.ok,true);
  assert.equal(result.status,'FOUNDER_OUTCOME_MISSION_ACTIVE');
  assert.equal(result.terminal,false);
  assert.equal(result.deadlineAt,'2026-09-11T09:00:00.000Z');
  assert.ok(jobs.some(job=>job.type==='prometheus.commercial.catalog'));
  assert.ok(jobs.some(job=>job.type==='payment.reconciliation.tick'));
  const supervisor=jobs.find(job=>job.type==='founder.outcome.mission.pulse');
  assert.ok(supervisor);
  assert.equal(supervisor.options.priority,110);
  assert.ok(supervisor.options.runAt instanceof Date);
  assert.ok(result.supervisorJobId);
  assert.doesNotMatch(JSON.stringify(logs),/PRIVATE CHAT MARKER/);
  assert.equal(logs[0].detail.rawFounderTextPersisted,false);
});

test('economic founder command without durable database is execution-blocked, never terminal zero',async()=>{
  const result=await startEconomicOutcomeMission({
    env:{ADMIN_TOKEN:'test-admin',VERCEL_GIT_COMMIT_SHA:'e'.repeat(40)},
    message:'Make me as much money as possible legally until 12:00 PM today. PayPal.me/Sarawessam',
    now:new Date('2026-09-10T23:32:00.000Z'),
    getEconomicContext:async()=>{throw Object.assign(new Error('missing-db'),{code:'ECONOMIC_DATABASE_NOT_CONFIGURED'});}
  });
  assert.equal(result.recognized,true);
  assert.equal(result.status,'FOUNDER_OUTCOME_MISSION_EXECUTION_BLOCKED');
  assert.equal(result.terminal,false);
  assert.equal(result.terminalResultAllowed,false);
  assert.equal(result.currentClearedContributionProfit,'UNKNOWN');
});

test('chat fails closed when no Gateway credential exists',async()=>{
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',},root:'/missing',fetch:async()=>{throw new Error('must not call')}});
  const r=await invoke(h,{method:'POST',headers:{host:'c.test',origin:'https://c.test'},body:{action:'chat',message:'hello'}});
  assert.equal(r.status,503); assert.equal(r.payload.status,'MODEL_AUTH_UNAVAILABLE');
});

test('keep-working refuses honestly when GitHub runtime credential is absent',async()=>{
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',VERCEL_GIT_REPO_OWNER:'o',VERCEL_GIT_REPO_SLUG:'r'}});
  const r=await invoke(h,{method:'POST',headers:{host:'c.test',origin:'https://c.test'},body:{action:'keep-working'}});
  assert.equal(r.status,409); assert.equal(r.payload.status,'RELAY_NOT_CONFIGURED');
});

test('keep-working compiles a generic privacy-preserving relay task',async()=>{
  let call;
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',GITHUB_TOKEN:'test-gh-token',GITHUB_REPOSITORY:'o/r',VERCEL_GIT_COMMIT_SHA:'c'.repeat(40)},fetch:async()=>{throw new Error('client should not execute in injected relay')},createRelayTask:async args=>{call=args;return {ok:true,status:'QUEUED',taskId:args.input.taskId,issueNumber:7,issueUrl:'https://github.test/7'}}});
  const r=await invoke(h,{method:'POST',headers:{host:'c.test',origin:'https://c.test'},body:{action:'keep-working',message:'PRIVATE FOUNDER SECRET'}});
  assert.equal(r.status,200); assert.equal(r.payload.status,'QUEUED');
  const serialized=JSON.stringify(call.input);
  assert.doesNotMatch(serialized,/PRIVATE FOUNDER SECRET/);
  assert.match(call.input.objective,/exact-current self-completion/);
  assert.equal(call.input.targetAgent,'claude-code');
  assert.equal(call.input.consequenceClass,'LOCAL_PREPARATION');
  assert.equal(call.input.budget.maxCostCents,0);
});

test('cross-origin POST is refused before model, mission or relay work',async()=>{
  let outcomeCalled=false;
  const h=createHandler({env:{ADMIN_TOKEN:'test-admin',VERCEL_OIDC_TOKEN:'test-cross-origin'},fetch:async()=>{throw new Error('must not call')},startOutcomeMission:async()=>{outcomeCalled=true;return {recognized:true}}});
  const r=await invoke(h,{method:'POST',headers:{host:'good.test',origin:'https://evil.test'},body:{action:'chat',message:'make money'}});
  assert.equal(r.status,403); assert.equal(r.payload.status,'CROSS_ORIGIN_REFUSED'); assert.equal(outcomeCalled,false);
});

test('POST actions are refused without the admin token, even with no Origin header', async () => {
  let spent = false;
  const deps = { fetch: async () => { spent = true; throw new Error('must not reach model'); }, createRelayTask: async () => { spent = true; throw new Error('must not create relay task'); }, startOutcomeMission: async () => { spent = true; return { recognized: false }; } };
  const unconfigured = createHandler({ env: { VERCEL_OIDC_TOKEN: 't', GITHUB_TOKEN: 'g', GITHUB_REPOSITORY: 'o/r' }, ...deps });
  const r0 = await invoke(unconfigured, { method: 'POST', headers: { authorization: 'Bearer anything' }, body: { action: 'chat', message: 'hi' } });
  assert.equal(r0.status, 503); assert.equal(r0.payload.status, 'FOUNDER_CENTER_ADMIN_AUTH_NOT_CONFIGURED');
  const h = createHandler({ env: { ADMIN_TOKEN: 'right-token', VERCEL_OIDC_TOKEN: 't', GITHUB_TOKEN: 'g', GITHUB_REPOSITORY: 'o/r' }, ...deps });
  for (const authorization of ['', 'Bearer wrong-token', 'right-token', 'Bearer right-token ']) {
    for (const action of ['chat', 'keep-working']) {
      const r = await invoke(h, { method: 'POST', headers: { authorization }, body: { action, message: 'hi' } });
      assert.equal(r.status, 401, `${action} with "${authorization}"`); assert.equal(r.payload.status, 'UNAUTHORIZED');
    }
  }
  assert.equal(spent, false);
});

test('GET status stays readable without a token and exposes no secret values', async () => {
  const h = createHandler({ env: { ADMIN_TOKEN: 'secret-admin-value', VERCEL_OIDC_TOKEN: 'secret-oidc-value', GITHUB_TOKEN: 'secret-gh-value', GITHUB_REPOSITORY: 'o/r' } });
  const r = await invoke(h);
  assert.equal(r.status, 200);
  const text = JSON.stringify(r.payload);
  for (const secret of ['secret-admin-value', 'secret-oidc-value', 'secret-gh-value']) assert.equal(text.includes(secret), false);
});
