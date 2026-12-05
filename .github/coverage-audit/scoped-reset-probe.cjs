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
   const language=page.getByRole('combobox',{name:'Language',exact:true});
   const variety=page.getByRole('combobox',{name:'Variety',exact:true});
   async function guess(word){
    const start=page.locator('#start-puzzle');
    if(await start.isVisible())await start.click();
    for(const char of word)await page.locator('#keyboard button[data-key="'+char+'"]').click();
    await page.locator('#keyboard button[data-key="↵"]').click();
    await page.getByRole('group',{name:'Fieldnote 1: '+word,exact:true}).waitFor();
   }
   await variety.selectOption('en-US');
   await guess('ALLEY');
   await language.selectOption('es');await variety.selectOption('es-ES');
   await guess('PERRO');
   const settings=page.getByRole('button',{name:'Settings',exact:true});
   await settings.click();await page.locator('#reset').click();
   assert.match(await page.locator('#modal').innerText(),/Erase your notebook/);
   await page.locator('#cancel-reset').click();await page.locator('#close').click();
   assert.ok(await page.getByRole('group',{name:'Fieldnote 1: PERRO',exact:true}).isVisible());
   await settings.click();await page.locator('#reset').click();await page.locator('#confirm-reset').click();
   assert.equal(await page.getByRole('group',{name:'Fieldnote 1: PERRO',exact:true}).count(),0);
   assert.ok(await page.locator('#start-puzzle').isVisible());
   await language.selectOption('en');await variety.selectOption('en-US');
   assert.ok(await page.getByRole('group',{name:'Fieldnote 1: ALLEY',exact:true}).isVisible());
   await language.selectOption('es');await variety.selectOption('es-ES');
   assert.ok(await page.locator('#start-puzzle').isVisible());
   fs.writeFileSync(path.join(work,'scoped-reset-counters.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
   console.log('Cancel keeps the current notebook; confirmed reset clears just that variety, preserving the independent US notebook.');
   assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill();await stop;}}
})().catch(e=>{console.error(e);process.exitCode=1});
