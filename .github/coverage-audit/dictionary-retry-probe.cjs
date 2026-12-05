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
   let blocked=0;
   const chunks=/\/assets\/5-[^/]+\.js$/;
   const deny=route=>{blocked++;return route.abort('failed')};
   await page.route(chunks,deny);
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   await page.locator('#start-puzzle').click();
   for(const char of 'ALLEY')await page.locator('#keyboard button[data-key="'+char+'"]').click();
   await page.locator('#keyboard button[data-key="↵"]').click();
   const fieldnote=page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true});
   const meaning=page.locator('[data-inline-definition="ALLEY"] .definition-meaning');
   await page.waitForFunction(()=>document.querySelector('[data-inline-definition="ALLEY"] .definition-meaning')?.textContent.includes('could not load'));
   assert.ok(blocked>0);
   assert.match(await meaning.innerText(),/Reload to retry/);
   assert.ok(await fieldnote.isVisible());
   fs.writeFileSync(path.join(work,'dictionary-failed-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await page.unroute(chunks,deny);
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('[data-inline-definition="ALLEY"] .definition-meaning')?.textContent.includes('small street'));
   assert.ok(await fieldnote.isVisible());
   fs.writeFileSync(path.join(work,'dictionary-recovered-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('A failed local definition does not discard a valid guess; reload restores the same note and retrieves its bundled meaning.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
