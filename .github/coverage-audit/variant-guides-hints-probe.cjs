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
   const family=page.getByRole('combobox',{name:'Language',exact:true});
   const variety=page.getByRole('combobox',{name:'Variety',exact:true});
   const rule=page.getByRole('combobox',{name:'Rules',exact:true});
   const cases=[
     ['es','es-MX','PERRO'],['es','es-ES','PERRO'],
     ['fr','fr-FR','FLEUR'],['fr','fr-CA','FLEUR'],
     ['nl','nl-NL','APPEL'],['de','de-DE','BLUME'],
     ['fil','fil-PH','BAHAY'],['pt','pt-BR','ABRIL'],['pt','pt-PT','LIVRO'],
     ['ru','ru-RU','СЛОВО'],['uk','uk-UA','СЛОВО'],
     ['ro','ro-RO','CARTE'],['it','it-IT','CARTA'],['sv','sv-SE','PÄRON']
   ];
   const regionalRules={
     'fil-PH':/Ñ stays distinct and NG uses two tiles/,
     'nl-NL':/IJ uses two tiles/,
     'fr-FR':/Œ\/OE and Æ\/AE each use two tiles/,
     'fr-CA':/Œ\/OE and Æ\/AE each use two tiles/,
     'es-MX':/Accents and Ñ remain distinct/
   };
   for(const [language,region] of cases){
     await family.selectOption(language);
     await variety.selectOption(region);
     await rule.selectOption('letroso');
     await page.getByRole('button',{name:'How to play',exact:true}).click();
     const dialog=page.locator('#modal');
     assert.match(await dialog.locator('h2').innerText(),/Letroso field guide/);
     const text=await dialog.innerText();
     assert.match(text,/unlimited dictionary guesses/);
     assert.match(text,/Strict requires every earlier clue/);
     if(regionalRules[region])assert.match(text,regionalRules[region]);
     if(region==='fil-PH') assert.match(text,/hidden answer of 5 letters/);
     await dialog.getByRole('button',{name:'Close guide',exact:true}).click();
     assert.ok(!await dialog.isVisible());
     assert.equal(await variety.inputValue(),region);
     assert.equal(await rule.inputValue(),'letroso');
     console.log(region+': Letroso guide preserves regional rules and notebook selection');
   }
   await family.selectOption('en');
   await variety.selectOption('en-US');
   await rule.selectOption('smashare');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const smash=page.locator('#smash-panel');
   const key=smash.locator('button[data-smash-key="F"]');
   await key.click();
   const draft=smash.locator('.board-row.active');
   assert.equal(await draft.locator('.tile').first().innerText(),'F');
   await smash.getByRole('button',{name:'Reveal a letter',exact:true}).click();
   assert.match(await page.locator('#smash-letter-hint-status').innerText(),/Position [1-8] is [A-Z].+Assisted.+No guess was used/);
   assert.equal(await draft.locator('.tile').first().innerText(),'F');
   assert.equal(await smash.locator('.fieldnote').count(),0);
   const used=smash.getByRole('button',{name:'Letter hint used',exact:true});
   assert.ok(await used.isDisabled());
   fs.writeFileSync(path.join(work,'variant-guides-hints-before-reload-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   await page.reload();
   assert.ok(await used.isDisabled());
   assert.equal(await draft.locator('.tile').first().innerText(),'F');
   await smash.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator('#smash-confirm').click();
   await page.locator('#stats').click();
   const lost=page.locator('#modal [data-stat="Lost"]');
   assert.equal(await lost.innerText(),'1');
   await page.locator('#stats-letter-hints').selectOption('without');
   assert.equal(await lost.innerText(),'0');
   await page.locator('#stats-letter-hints').selectOption('with');
   assert.equal(await lost.innerText(),'1');
   await page.locator('#stats-assistance').selectOption('unassisted');
   assert.equal(await lost.innerText(),'0');
   await page.locator('#stats-assistance').selectOption('assisted');
   assert.equal(await lost.innerText(),'1');
   await page.locator('#close').click();
   console.log('Smashare letter hint persists without spending a guess and is tracked separately in statistics.');
   await rule.selectOption('conquest');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   async function conquestGuess(guess){
     for(const char of guess)await page.locator('#keyboard button[data-key="'+char+'"]').click();
     await page.locator('#keyboard button[data-key="↵"]').click();
   }
   await conquestGuess('ALLEY');
   await conquestGuess('ADIEU');
   const played=page.getByRole('group',{name:'Fieldnote 2: ADIEU',exact:true});
   await played.waitFor({timeout:6000});
   await page.getByRole('button',{name:'Settings',exact:true}).click();
   await page.getByRole('combobox',{name:'Difficulty',exact:true}).selectOption('strict');
   await page.locator('#close').click();
   const restart=page.locator('#restart-for-difficulty');
   await restart.waitFor({timeout:6000});
   assert.ok(await played.isVisible());
   await restart.click();
   assert.equal(await played.count(),0);
   assert.equal(await page.locator('#start-difficulty').inputValue(),'strict');
   await page.locator('#start-puzzle').click();
   assert.match(await page.locator('#mode-label').innerText(),/STRICT.*ASSISTED/i);
   await rule.selectOption('smashare');
   await page.locator('#stats').click();
   assert.equal(await lost.innerText(),'1');
   await page.locator('#close').click();
   console.log('Explicit restart handles an incompatible strict setting without changing the other notebook.');
   await rule.selectOption('letroso');
   await page.locator('#start-difficulty').selectOption('normal');
   await page.locator('#start-puzzle').click();
   const letroso=page.locator('#letroso-panel');
   await page.locator('#letroso-draft').focus();
   await page.keyboard.press('Backspace');
   await page.keyboard.type('ZZZZZ');
   assert.match(await page.locator('#letroso-draft').getAttribute('aria-label'),/not in dictionary/i);
   await page.keyboard.press('Enter');
   await letroso.getByText(/Use an accepted dictionary word/).waitFor({timeout:6000});
   assert.equal(await letroso.locator('.fieldnote').count(),0);
   for(let j=0;j<5;j++)await page.keyboard.press('Backspace');
   await page.keyboard.type('ALLEY');
   await page.keyboard.press('Enter');
   await letroso.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).waitFor({timeout:6000});
   await page.keyboard.type('ALLEY');
   await page.keyboard.press('Enter');
   await letroso.getByText(/Already noted/).waitFor({timeout:6000});
   assert.equal(await letroso.locator('.fieldnote').count(),1);
   console.log('Physical keyboard recovery accepts a corrected guess and rejects a duplicate.');
   fs.writeFileSync(path.join(work,'variant-guides-hints-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
