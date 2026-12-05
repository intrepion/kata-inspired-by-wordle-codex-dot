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
   await context.addInitScript(()=>{
     Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Permission denied for test');}}});
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const word=(prefix,char)=>page.locator('button[data-'+prefix+'-key="'+char+'"]');
   const rule=page.getByRole('combobox',{name:'Rules',exact:true});
   async function pressGuess(prefix,text){
    for(const char of text)await word(prefix,char).click();
    await word(prefix,'↵').click();
   }
   await page.clock.setFixedTime(new Date('2026-12-05T17:00:00Z'));
   await page.goto(origin);
   await page.getByRole('combobox',{name:'Variety',exact:true}).selectOption('en-US');
   await rule.selectOption('letroso');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const letroso=page.locator('#letroso-panel');
   await pressGuess('letroso','ALLEY');
   await pressGuess('letroso','PLATE');
   const second=letroso.getByRole('group',{name:'Fieldnote 2: PLATE',exact:true});
   await second.waitFor({timeout:6000});
   const level=letroso.getByRole('combobox',{name:'Letroso difficulty',exact:true});
   await level.selectOption('strict');
   await letroso.getByText(/Earlier guess 2 conflicts with strict/).waitFor({timeout:6000});
   assert.equal(await level.inputValue(),'normal');
   assert.ok(await second.isVisible());
   await rule.selectOption('smashare');
   await page.locator('#start-difficulty').selectOption('strict');
   await page.locator('#start-puzzle').click();
   await rule.selectOption('letroso');
   assert.ok(await letroso.getByRole('button',{name:'Submit guess',exact:true}).isDisabled());
   assert.ok(await second.isVisible());
   await level.selectOption('normal');
   assert.ok(await letroso.getByRole('button',{name:'Submit guess',exact:true}).isEnabled());
   fs.writeFileSync(path.join(work,'variant-recovery-before-letroso-reload-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await page.reload();
   assert.ok(await second.isVisible());
   assert.equal(await level.inputValue(),'normal');
   await rule.selectOption('smashare');
   const smash=page.locator('#smash-panel');
   const smashLevel=smash.getByRole('combobox',{name:'Smashare difficulty',exact:true});
   assert.equal(await smashLevel.inputValue(),'normal');
   for(const [i,guess] of ['FRESHEEP','FISHYENA','APPLEARN','HOUSERUM','STONERVE','CRANERDY'].entries()){
     await pressGuess('smash',guess);
     await smash.getByRole('group',{name:`Fieldnote ${i+1}: ${guess}`,exact:true}).waitFor({timeout:6000});
   }
   const extend=smash.getByRole('button',{name:'Keep guessing',exact:true});
   await extend.waitFor({timeout:6000});
   assert.equal(await smash.locator('.fieldnote').count(),6);
   fs.writeFileSync(path.join(work,'variant-recovery-before-smashare-reload-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await page.reload();
   await extend.waitFor({timeout:6000});
   await extend.click();
   assert.equal(await smash.locator('.fieldnote').count(),6);
   await pressGuess('smash','COMETHIC');
   await smash.getByRole('group',{name:'Fieldnote 7: COMETHIC',exact:true}).waitFor({timeout:6000});
   async function shareFallback(panel,prefix,signature,guesses){
     await panel.getByRole('button',{name:'Give up',exact:true}).click();
     await page.locator('#'+prefix+'-confirm').click();
     await panel.getByRole('button',{name:'Copy spoiler-free result',exact:true}).click();
     await page.getByText('Copy unavailable; select and copy the text below.',{exact:true}).waitFor({timeout:6000});
     const text=await page.getByRole('textbox',{name:'Spoiler-free result',exact:true}).inputValue();
     assert.match(text,signature);
     for(const guess of guesses)assert.ok(!text.includes(guess),'Share text exposes a guess');
     await page.locator('#close').click();
   }
   await shareFallback(smash,'smash',/Smashare.+UTC[^\n]*\nX\/∞/,['FRESHEEP','COMETHIC']);
   await rule.selectOption('letroso');
   assert.ok(await second.isVisible());
   await shareFallback(letroso,'letroso',/Letroso.+UTC[^\n]*\nX guesses/,['ALLEY','PLATE']);
   fs.writeFileSync(path.join(work,'variant-recovery-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Verified Letroso difficulty recovery, Smashare extended play across reload, and manual spoiler-free sharing in both variants.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
