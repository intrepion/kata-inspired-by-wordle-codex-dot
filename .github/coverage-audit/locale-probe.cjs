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
   const family=page.getByRole('combobox',{name:'Language',exact:true});
   const variety=page.getByRole('combobox',{name:'Variety',exact:true});
   const labels=[['es','es-MX','PERRO'],['es','es-ES','PERRO'],['fr','fr-FR','FLEUR'],['fr','fr-CA','FLEUR'],['fil','fil-PH','BAHAY'],['nl','nl-NL','APPEL'],['de','de-DE','BLUME'],['pt','pt-BR','ABRIL'],['pt','pt-PT','LIVRO'],['ru','ru-RU','СЛОВО'],['it','it-IT','CARTA'],['sv','sv-SE','PÄRON'],['uk','uk-UA','СЛОВО'],['ro','ro-RO','CARTE']];
   const len=page.getByRole('combobox',{name:'Word length',exact:true});
   for(const [language,region,word] of labels){
     await family.selectOption(language);
     await variety.selectOption(region);
     assert.equal(await variety.inputValue(),region);
     await page.getByRole('button',{name:'How to play',exact:true}).click();
     assert.ok(await page.locator('#modal h2').isVisible());
     await page.locator('#close').click();
     await page.locator('#about').click();
     assert.match(await page.locator('#modal h2').innerText(),/word (and learning )?guide/i);
     assert.match(await page.locator('#modal').innerText(),/sources|license|bundled|meaning/i);
     await page.locator('#close').click();
     await len.selectOption('5');
     const startRound=page.locator('#start-puzzle');
     if(await startRound.isVisible())await startRound.click();
     for(const char of word) {
       const tile=page.locator('#keyboard button[data-key="'+char+'"]');
       if(await tile.count())await tile.click();
       else await page.keyboard.press(char);
     }
     await page.locator('#keyboard button[data-key="↵"]').click();
     const definition=page.locator('#board [data-inline-definition]').first();
     await definition.waitFor({state:'visible',timeout:10000});
     await page.waitForFunction(()=>{
       const e=document.querySelector('#board [data-inline-definition]');
       return e?.textContent.trim()&&!/^Loading/i.test(e.textContent);
     },null,{timeout:10000});
     console.log(region+': accepted native guess and local definition panel settled');
   }
   await family.selectOption('en');await variety.selectOption('en-US');
   assert.ok(await page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).isVisible());
   for(const region of ['en-GB','en-AU','en-US']){
     await variety.selectOption(region);
     await page.locator('#about').click();
     assert.match(await page.locator('#modal h2').innerText(),/independent field guide/i);
     const guide=await page.locator('#modal').innerText();
     assert.match(guide,/SCOWL/);
     assert.match(guide,new RegExp(({'en-GB':'British','en-AU':'Australian','en-US':'American'})[region]+' spelling','i'));
     await page.locator('#close').click();
   }
   fs.writeFileSync(path.join(work,'locale-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Regional word guides and definitions render across 17 varieties; US fieldnote stays separate.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
