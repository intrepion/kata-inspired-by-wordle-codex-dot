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
   const word=(prefix,char)=>page.locator('button[data-'+prefix+'-key="'+char+'"]');
   const rule=page.getByRole('combobox',{name:'Rules',exact:true});
   const schedule=page.getByRole('combobox',{name:'Schedule',exact:true});
   async function pressGuess(prefix,text){
    for(const char of text)await word(prefix,char).click();
    await word(prefix,'↵').click();
   }
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   await rule.selectOption('smashare');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const smash=page.locator('#smash-panel');
   await word('smash','A').click();await word('smash','⌫').click();await word('smash','↵').click();
   assert.match(await smash.innerText(),/Use two different 5-letter dictionary words/);assert.equal(await smash.locator('.fieldnote').count(),0);
   await pressGuess('smash','FRESHEEP');
   const note=page.getByRole('group',{name:'Fieldnote 1: FRESHEEP',exact:true});
   await note.waitFor();
   assert.equal(await smash.locator('.fieldnote').count(),1);
   await smash.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator('#smash-cancel').click();assert.ok(await note.isVisible());
   await smash.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator('#smash-confirm').click();
   assert.ok(await smash.getByRole('button',{name:'Copy spoiler-free result',exact:true}).isVisible());
   await page.locator('#stats').click();
   const lost=page.locator('#modal [data-stat="Lost"]');
   assert.equal(await lost.innerText(),'1');await page.locator('#close').click();
   fs.writeFileSync(path.join(work,'variant-smash-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await rule.selectOption('letroso');await schedule.selectOption('practice');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const letroso=page.locator('#letroso-panel');
   await pressGuess('letroso','ALLEY');
   const letrosoNote=page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true});
   await letrosoNote.waitFor();
   await letroso.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator('#letroso-cancel').click();assert.ok(await letrosoNote.isVisible());
   await letroso.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator('#letroso-confirm').click();
   await letroso.getByRole('button',{name:'New practice',exact:true}).click();
   assert.equal(await letrosoNote.count(),0);assert.ok(await page.locator('#start-puzzle').isVisible());
   fs.writeFileSync(path.join(work,'variant-letroso-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await rule.selectOption('smashare');await schedule.selectOption('daily');
   assert.ok(await note.isVisible());
   assert.ok(await smash.getByRole('button',{name:'Copy spoiler-free result',exact:true}).isVisible());
   console.log('Typed a valid combined pair; Smashare and Letroso cancel and confirm independently, and fresh practice preserves the daily result.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
