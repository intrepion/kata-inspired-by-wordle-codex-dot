import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:4173/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{cwd,stdio:['ignore','inherit','inherit']});
let browser;
try {
  let ready=false;
  for(let i=0;i<80;i++){
    if(server.exitCode!==null) throw Error('Vite preview exited before test');
    try {
      const response=await fetch(origin,{signal:AbortSignal.timeout(500)});
      ready=response.ok&&(await response.text()).includes('Lexi Conquest');
    } catch {}
    if(ready) break;
    await delay(250);
  }
  assert.ok(ready&&server.exitCode===null,'local Vite preview did not start');
  browser=await chromium.launch();
  const context=await browser.newContext({locale:'en-US',timezoneId:'UTC'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():route.abort());
  const page=await context.newPage(); const errors=[];
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-11-06T12:00:00Z'));
  await page.goto(origin);
  const variety=page.getByRole('combobox',{name:'Variety',exact:true});
  const row=word=>page.getByRole('group',{name:'Fieldnote 1: '+word,exact:true});
  const start=async()=>{const button=page.getByRole('button',{name:'Start puzzle',exact:true});if(await button.isVisible())await button.click();};
  const key=value=>page.locator('#keyboard button[data-key="'+value+'"]');
  const enter=async word=>{for(const letter of word)await key(letter).click();await key('↵').click();await row(word).waitFor();};
  await variety.selectOption('en-US');await start();await enter('ALLEY');
  await variety.selectOption('en-GB');await start();assert.equal(await row('ALLEY').count(),0);await enter('APPLE');
  await variety.selectOption('en-US');await row('ALLEY').waitFor();assert.equal(await row('APPLE').count(),0);
  await page.reload();assert.equal(await variety.inputValue(),'en-US');await row('ALLEY').waitFor();
  await variety.selectOption('en-GB');await row('APPLE').waitFor();assert.equal(await row('ALLEY').count(),0);
  assert.deepEqual(errors,[]);console.log('Separate US and UK fieldnotes verified through reload.');
} finally {
  try { await browser?.close(); }
  finally { if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;} }
}
