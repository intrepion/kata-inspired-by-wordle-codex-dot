const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('../../coverage-tools/node_modules/playwright');
const root=path.resolve(__dirname,'../..'), work=process.env.LEXI_COVERAGE_WORK;
const port=process.env.LEXI_COVERAGE_PORT,origin='http://127.0.0.1:'+port;
const tasks=['evil-advice','letroso-advice','smash-advice'].map(kind=>{
  const matches=fs.readdirSync(path.join(work,'instrumented-dist/assets')).filter(f=>f.startsWith(kind+'.worker-'));
  assert.equal(matches.length,1,kind);
  const obs={language:'en-US',guesses:[],feedback:[],finished:true};
  const request={key:'finished-'+kind,observations:kind==='smash-advice'?{...obs,length:5}:kind==='evil-advice'?{...obs,wordLength:5}:obs,...(kind==='evil-advice'?{kind:'suboptimal'}:{})};
  return {kind,url:'/assets/'+matches[0],request};
});
(async()=>{
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','.github/coverage-audit/vite.config.mjs','--host','127.0.0.1','--port',port,'--strictPort'],{cwd:root,stdio:['ignore','inherit','inherit']});
 let browser;
 try{
   let ready=false;
   for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('Vite exited before localhost was ready');try{ready=(await fetch(origin,{signal:AbortSignal.timeout(300)})).ok;}catch{}if(ready)break;await delay(250);}
   assert.ok(ready);
   browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
   const context=await browser.newContext({locale:'en-US',timezoneId:'UTC'});
   await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   const start=page.getByRole('button',{name:'Start puzzle',exact:true});if(await start.isVisible())await start.click();
   for(const letter of 'ALLEY')await page.locator('#keyboard button[data-key="'+letter+'"]').click();
   await page.locator('#keyboard button[data-key="↵"]').click();
   await page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).waitFor();
   const unit=await page.evaluate(()=>globalThis.__coverage__);
   assert.ok(unit['src/main.ts']);
   fs.writeFileSync(path.join(work,'page-counters.json'),JSON.stringify(unit));
   for(const task of tasks){
     const replies=await page.evaluate(async ({url,request})=>{
       const worker=new Worker(url,{type:'module'});
       try {
         const ask=msg=>new Promise((resolve,reject)=>{const stop=setTimeout(()=>reject(Error('No terminal reply')),15000);worker.onmessage=event=>{clearTimeout(stop);resolve(event.data);};worker.onerror=event=>{clearTimeout(stop);reject(Error(event.message));};worker.postMessage(msg);});
         const success=await ask(request);
         const failure=await ask({...request,key:'invalid',observations:null});
         return {success,failure};
       }finally{worker.terminate();}
     },task);
     assert.equal(replies.success.key,task.request.key);
     assert.ok('result' in replies.success,task.kind+' valid result');
     assert.equal(replies.failure.key,'invalid');
     assert.equal(typeof replies.failure.error,'string');
     const raw=replies.failure.__privateCoverage;
     assert.ok(Object.values(raw['src/'+task.kind+'.worker.ts'].s).some(n=>n>0),task.kind+' authored counters');
     fs.writeFileSync(path.join(work,task.kind+'-counters.json'),JSON.stringify(raw));
     console.log(task.kind+': success/failure replies and authorship counters verified before termination');
   }
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
