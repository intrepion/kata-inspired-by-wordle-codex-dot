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
   const start=page.getByRole('button',{name:'Start puzzle',exact:true});if(await start.isVisible())await start.click();
   for(const letter of 'ALLEY')await page.locator('#keyboard button[data-key="'+letter+'"]').click();
   await page.locator('#keyboard button[data-key="↵"]').click();
   await page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).waitFor();
   const theme=page.getByRole('combobox',{name:'Theme',exact:true});
   await theme.selectOption('dark');
   const mode=page.getByRole('combobox',{name:'Rules',exact:true});
   const schedule=page.getByRole('combobox',{name:'Schedule',exact:true});
   async function startRound(){
     const startButton=page.getByRole('button',{name:'Start puzzle',exact:true});
     if(await startButton.isVisible())await startButton.click();
   }
   for(const rule of ['absurd','one','smashare','letroso','conquest']){
     await mode.selectOption(rule);
     for(const time of ['practice','daily']){
       await schedule.selectOption(time);
       await startRound();
       await page.getByRole('button',{name:'How to play',exact:true}).click();
       assert.ok(await page.locator('#modal h2').isVisible());
       await page.locator('#close').click();
       await page.getByRole('button',{name:'Statistics',exact:true}).click();
       assert.match(await page.locator('#modal h2').innerText(),/statistics/i);
       await page.locator('#close').click();
     }
   }
   await page.getByRole('button',{name:'Settings',exact:true}).click();
   await page.getByRole('combobox',{name:'Difficulty',exact:true}).selectOption('hard');
   await page.locator('#close').click();
   await page.getByRole('button',{name:'Settings',exact:true}).click();
   assert.equal(await page.getByRole('combobox',{name:'Difficulty',exact:true}).inputValue(),'hard');
   await page.locator('#close').click();
   assert.equal(await theme.inputValue(),'dark');
   fs.writeFileSync(path.join(work,'mode-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Theme persistence, all five rules in both schedules, help, statistics, and global difficulty verified.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
