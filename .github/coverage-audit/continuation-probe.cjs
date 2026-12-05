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
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async (text)=>{if(window.denyResultClipboard)throw new DOMException('Clipboard denied for this test','NotAllowedError');window.copiedResult=text;}}});
   });
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   async function guess(word){
     for(const char of word)await page.locator('#keyboard button[data-key="'+char+'"]').click();
     await page.locator('#keyboard button[data-key="↵"]').click();
   }
   for(const word of ['ALLEY','ADIEU','APPLE','LEMON','CRANE','ABOUT'])await guess(word);
   await page.locator('#keep-guessing').waitFor();
   assert.equal(await page.locator('.revealed-definition').count(),0);
   await page.locator('#keep-guessing').click();
   assert.match(await page.locator('#message').innerText(),/Extended play/);
   await guess('FLOSS');
   await page.getByLabel('Revealed answer FLOSS').waitFor();
   await page.getByRole('button',{name:'Copy spoiler-free result',exact:false}).click();
   const text=await page.evaluate(()=>window.copiedResult);
   assert.match(text,/Lexi Conquest/);
   assert.doesNotMatch(text,/FLOSS/i);
   await page.locator('#close').click();
   await page.evaluate(()=>{window.denyResultClipboard=true;});
   await page.getByRole('button',{name:'Copy spoiler-free result',exact:false}).click();
   await page.waitForFunction(()=>document.querySelector('#copy-status')?.textContent.includes('unavailable'));
   assert.equal(await page.getByRole('textbox',{name:'Spoiler-free result',exact:true}).inputValue(),text);
   await page.locator('#close').click();
   fs.writeFileSync(path.join(work,'continuation-after-copy-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await page.reload();
   await page.getByLabel('Revealed answer FLOSS').waitFor();
   await page.locator('#stats').click();
   const won=page.locator('#modal [data-stat="Won"]');
   assert.equal(await won.innerText(),'1');
   await page.locator('#stats-difficulty').selectOption('strict');
   assert.equal(await won.innerText(),'0');
   await page.locator('#stats-difficulty').selectOption('normal');
   assert.equal(await won.innerText(),'1');
   await page.locator('#stats-schedule').selectOption('practice');
   assert.equal(await won.innerText(),'0');
   await page.locator('#stats-schedule').selectOption('daily');
   assert.equal(await won.innerText(),'1');
   await page.locator('#close').click();
   assert.ok(await page.getByLabel('Revealed answer FLOSS').isVisible());
   fs.writeFileSync(path.join(work,'continuation-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Six guesses preserve a hidden answer, extended play wins, spoiler-free clipboard and denied clipboard fallback, reload, and statistics filtering verified.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
