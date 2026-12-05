const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('../../coverage-tools/node_modules/playwright');
const root=path.resolve(__dirname,'../..'), work=process.env.LEXI_COVERAGE_WORK;
const port=process.env.LEXI_COVERAGE_PORT,origin='http://127.0.0.1:'+port;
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
   await page.addInitScript(()=>{
     globalThis.workerProof={};
     const NativeWorker=globalThis.Worker;
     globalThis.Worker=class extends NativeWorker {
       constructor(url,options){super(url,options);
         this.addEventListener('message',event=>{
           if(event.data?.result && event.data.__privateCoverage){
             for(const name of ['evil-advice','letroso-advice','smash-advice']){
               if(String(url).includes(name+'.worker-'))globalThis.workerProof[name]=event.data.__privateCoverage;
             }
           }
         });
       }
     };
   });
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   const mode=page.getByRole('combobox',{name:'Rules',exact:true});
   await page.getByRole('combobox',{name:'Schedule',exact:true}).selectOption('practice');
   for(const [rule,worker,status] of [['absurd','evil-advice','#optimal-status'],['smashare','smash-advice','#smash-advice-status'],['letroso','letroso-advice','#letroso-advice-status']]){
     await mode.selectOption(rule);
     const pick=page.locator('#start-difficulty');
     if(await pick.isVisible())await pick.selectOption('easy');
     const start=page.locator('#start-puzzle');if(await start.isVisible())await start.click();
     await page.waitForFunction(name=>Boolean(globalThis.workerProof[name]),worker,{timeout:45000});
     await page.locator(status).waitFor({state:'visible',timeout:10000});
     assert.match(await page.locator(status).innerText(),/fits|fit|Checked|possible/i);
     console.log(worker+' app-integrated successful advice rendered');
   }
   const proof=await page.evaluate(()=>({page:globalThis.__coverage__,workers:globalThis.workerProof}));
   fs.writeFileSync(path.join(work,'ui-advice-counters.json'),JSON.stringify(proof.page));
   for(const [name,counters] of Object.entries(proof.workers))fs.writeFileSync(path.join(work,name+'-ui-counters.json'),JSON.stringify(counters));
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
