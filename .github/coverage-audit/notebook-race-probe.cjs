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
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const hint=page.getByRole('button',{name:'Reveal a letter',exact:true});
   await hint.click();
   assert.match(await page.locator('#letter-hint-panel-status').innerText(),/Assisted/);
   assert.equal(await page.getByRole('button',{name:'Letter hint used',exact:true}).isDisabled(),true);
   assert.equal(await page.locator('#board [data-inline-definition]').count(),0);
   await page.locator('#give-up').click();
   const other=await context.newPage();other.on('pageerror',e=>errors.push(e.message));
   await other.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await other.goto(origin);
   assert.equal(await other.getByRole('button',{name:'Letter hint used',exact:true}).isDisabled(),true);
   for(const char of 'ALLEY')await other.locator('#keyboard button[data-key="'+char+'"]').click();
   await other.locator('#keyboard button[data-key="↵"]').click();
   await other.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).waitFor();
   await page.locator('#confirm-give-up').click();
   await page.waitForFunction(()=>/changed while the dialog/i.test(document.querySelector('#message')?.textContent));
   assert.ok(await page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).isVisible());
   assert.equal(await page.locator('.revealed-definition').count(),0);
   fs.writeFileSync(path.join(work,'notebook-race-other-tab-counters.json'),JSON.stringify(await other.evaluate(()=>globalThis.__coverage__)));
   fs.writeFileSync(path.join(work,'notebook-race-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Hint is once-only without spending a guess; stale give-up cannot overwrite a second tab’s newer notebook.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
