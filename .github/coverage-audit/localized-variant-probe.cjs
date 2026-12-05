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
   const length=page.getByRole('combobox',{name:'Word length',exact:true});
   const rule=page.getByRole('combobox',{name:'Rules',exact:true});
   const cases=[
     ['es','es-MX','PERRO'],['es','es-ES','PERRO'],
     ['fr','fr-FR','FLEUR'],['fr','fr-CA','FLEUR'],
     ['nl','nl-NL','APPEL'],['de','de-DE','BLUME'],
     ['fil','fil-PH','BAHAY'],['pt','pt-BR','ABRIL'],['pt','pt-PT','LIVRO'],
     ['ru','ru-RU','СЛОВО'],['uk','uk-UA','СЛОВО'],
     ['ro','ro-RO','CARTE'],['it','it-IT','CARTA'],['sv','sv-SE','PÄRON']
   ];
   async function start(){
     const button=page.locator('#start-puzzle');
     if(await button.isVisible()){
       await page.locator('#start-difficulty').selectOption('normal');
       await button.click();
     }
   }
   for(const [language,region,guess] of cases){
     await family.selectOption(language);
     await variety.selectOption(region);
     await rule.selectOption('smashare');
     await length.selectOption('5');
     await start();
     assert.equal(await variety.inputValue(),region);
     const smash=page.locator('#smash-panel');
     await smash.getByRole('group',{name:'Letter keyboard',exact:true}).waitFor();
     assert.match(await page.locator('#word-length-help').innerText(),/merged guess has 8/);
     assert.equal(await smash.locator('.board').getAttribute('lang'),region);
     assert.equal(await smash.locator('.board-row.active .tile').count(),8);
     if(region==='fil-PH')assert.deepEqual(await length.locator('option').evaluateAll(opts=>opts.map(o=>o.value)),['5']);
     await rule.selectOption('letroso');
     await start();
     const letroso=page.locator('#letroso-panel');
     for(const char of guess){
       const key=letroso.locator('button[data-letroso-key="'+char+'"]');
       if(await key.count())await key.click();
       else await page.keyboard.press(char);
     }
     await letroso.getByRole('button',{name:'Submit guess',exact:true}).click();
     await letroso.getByRole('group',{name:'Fieldnote 1: '+guess,exact:true}).waitFor({timeout:10000});
     assert.equal(await letroso.getByRole('group',{name:'Letter keyboard',exact:true}).getAttribute('lang'),region);
     await rule.selectOption('smashare');
     assert.equal(await smash.locator('.fieldnote').count(),0);
     await rule.selectOption('letroso');
     assert.ok(await letroso.getByRole('group',{name:'Fieldnote 1: '+guess,exact:true}).isVisible());
     console.log(region+': native Letroso guess saved separately from Smashare');
   }
   fs.writeFileSync(path.join(work,'localized-variant-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
