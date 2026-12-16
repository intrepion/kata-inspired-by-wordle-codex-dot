import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'vite';
import coverage from 'istanbul-lib-coverage';
import {chromium} from 'playwright';
import {instrumentApplicationSource,isApplicationSource,root} from './instrument.mjs';

const entry=resolve(root,'src/main.ts');
const {name:filename,coverage:initial}=instrumentApplicationSource(entry);
const expected=new Map([[filename,initial]]);
const map=coverage.createCoverageMap({[filename]:initial});
const server=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,watch:null},
 plugins:[{name:'lexi-entry-coverage',enforce:'pre',transform(source,id){
  if(!isApplicationSource(id))return;
  assert.equal(source,readFileSync(id,'utf8'));
  const instrumented=instrumentApplicationSource(id);
  expected.set(instrumented.name,instrumented.coverage);
  return {code:instrumented.code,map:null};
 }}]});
let browser;
try{
 await server.listen();
 const address=server.httpServer.address();
 assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
 const origin=`http://127.0.0.1:${address.port}`;
 browser=await chromium.launch(process.env.LEXI_SANDBOXED_CHROMIUM==='1'?{chromiumSandbox:true}:{});
 async function scenario(name,callback,setup,options={},initialTime='2026-11-06T12:00:00Z'){
  const context=await browser.newContext({locale:'en-US',timezoneId:'UTC',...options});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.addInitScript(()=>{Math.random=()=>.42});
  if(setup)await context.addInitScript(setup);
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  async function capture(){
   const raw=await page.evaluate(()=>globalThis.__coverage__);
   assert.ok(raw?.[filename],'instrumented entrypoint ran');
   for(const [file,data] of Object.entries(JSON.parse(JSON.stringify(raw)))){
    const source=expected.get(file);
    assert.ok(source,'unrecognized browser source '+file);
    for(const field of ['statementMap','fnMap','branchMap'])assert.deepEqual(data[field],source[field]);
    map.addFileCoverage(data);
   }
  }
  const start=async(difficulty='normal')=>{
   const button=page.locator('#start-puzzle');
   if(await button.isVisible()){
    await page.locator('#start-difficulty').selectOption(difficulty);
    await button.click();
   }
  };
  const key=value=>page.locator('#keyboard button[data-key="'+value+'"]');
  const enter=async(word,submit=true)=>{
   for(const letter of word)await key(letter).click();
   if(submit)await key('↵').click();
  };
  try{
   await page.clock.setFixedTime(new Date(initialTime));
   await page.goto(origin);await page.locator('#variety').waitFor();
   await callback({page,start,key,enter,capture});
   assert.deepEqual(errors,[]);
   await capture();
   console.log('PASS: '+name);
  }finally{await context.close();}
 }

 await scenario('separate US and UK Daily notebooks survive reload',async({page,start,enter,capture})=>{
  const variety=page.getByRole('combobox',{name:'Variety',exact:true});
  const row=word=>page.getByRole('group',{name:'Fieldnote 1: '+word,exact:true});
  await variety.selectOption('en-US');await start();await enter('ALLEY');await row('ALLEY').waitFor();
  await variety.selectOption('en-GB');await start();
  assert.equal(await row('ALLEY').count(),0);await enter('APPLE');await row('APPLE').waitFor();
  await variety.selectOption('en-US');await row('ALLEY').waitFor();
  assert.equal(await row('APPLE').count(),0);
  await capture();await page.reload();await row('ALLEY').waitFor();
  assert.equal(await variety.inputValue(),'en-US');
  await variety.selectOption('en-GB');await row('APPLE').waitFor();
  assert.equal(await row('ALLEY').count(),0);
 });

 await scenario('invalid guesses, canceled give-up, spoiler-free export, and real statistics',async({page,start,enter})=>{
  await start('hard');
  await enter('Z');
  assert.match(await page.locator('#message').textContent(),/five letters/i);
  await page.keyboard.press('Backspace');
  await enter('ALLEY');
  await page.getByRole('group',{name:/Fieldnote 1: ALLEY/}).waitFor();
  await page.locator('#give-up').click();
  await page.locator('#cancel-give-up').click();
  assert.equal(await page.locator('#modal').isVisible(),false);
  await page.locator('#give-up').click();
  await page.locator('#confirm-give-up').click();
  assert.match(await page.locator('#message').textContent(),/You gave up/);
  await page.getByRole('button',{name:/Copy spoiler-free result/}).click();
  const share=await page.locator('#share-text').inputValue();
  assert.match(share,/Gave up/);
  assert.doesNotMatch(share,/ALLEY/);
  await page.locator('#close').click();
  await page.locator('#stats').click();
  assert.match(await page.locator('#statistics-results').textContent(),/Completed rounds|No recorded/);
  await page.locator('#stats-mode').selectOption('absurd');
  assert.match(await page.locator('#statistics-results').textContent(),/Absurd/);
  await page.locator('#close').click();
 });

 await scenario('theme, guide, all five rules and distinct notebook selections',async({page,start,capture})=>{
  await page.locator('#theme-select').selectOption('dark');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.locator('#help').click();
  await page.locator('#modal-content h2').waitFor();
  await page.locator('#close').click();
  for(const rules of ['conquest','absurd','one','smashare','letroso']){
   await page.locator('#mode-select').selectOption(rules);
   await page.locator('#schedule-select').selectOption('practice');
   await start();
   assert.equal(await page.locator('#mode-select').inputValue(),rules);
   assert.equal(await page.locator('#schedule-select').inputValue(),'practice');
   await page.locator('#help').click();
   await page.locator('#modal-content h2').waitFor();
   await page.locator('#close').click();
  }
  await capture();
  await page.reload();
  await page.locator('#theme-select').waitFor();
  assert.equal(await page.locator('#theme-select').inputValue(),'dark');
 });

 await scenario('letter hint survives reload and the seventh guess can still win',async({page,start,enter,capture})=>{
  await page.locator('#schedule-select').selectOption('practice');
  await start();
  const hint=page.locator('#letter-hint-panel');
  await hint.getByRole('button',{name:'Reveal a letter'}).click();
  const hintText=await hint.locator('p').textContent();
  assert.match(hintText,/Assisted.*No guess was used/);
  await capture();await page.reload();
  await hint.getByRole('button',{name:'Letter hint used'}).waitFor();
  assert.equal(await hint.locator('p').textContent(),hintText);
  for(const word of ['TIGER','CRANE','ALLEY','STARE','CHIME','SLATE'])await enter(word);
  await page.locator('#keep-guessing').click();
  assert.match(await page.locator('#message').textContent(),/Extended play/);
  await enter('APPLE');
  assert.match(await page.locator('#message').textContent(),/A little discovery: APPLE/);
  await page.getByRole('button',{name:/Fresh practice/}).click();
  assert.equal(await page.getByRole('group',{name:/Fieldnote 7: APPLE/}).count(),0);
 });

 await scenario('Easy workers deliver playable clues and options in adaptive and ordered modes',async({page,start,enter})=>{
  await page.locator('#language').selectOption('fil');
  for(const rules of ['absurd','smashare','letroso']){
   await page.locator('#mode-select').selectOption(rules);
   await page.locator('#schedule-select').selectOption('practice');
   await start('easy');
   assert.match(await page.locator('#mode-label').textContent(),/ASSISTED/i);
   if(rules==='absurd'){
    const suggestion=page.locator('#optimal-list>li>strong').first();
    await suggestion.waitFor();
    const word=await suggestion.textContent();
    assert.ok(word);
    await enter(word);
    await page.getByRole('group',{name:new RegExp('Fieldnote 1: '+word)}).waitFor();
    continue;
   }
   const panel=page.locator('#'+(rules==='smashare'?'smash':'letroso')+'-panel');
   const suggestion=panel.locator(rules==='smashare'?'[data-smash-suggestion]':'[data-letroso-suggestion]').first();
   await suggestion.waitFor();
   await suggestion.click();await page.keyboard.press('Enter');
   assert.equal(await panel.locator('.fieldnote').count(),1);
   const give=panel.getByRole('button',{name:'Give up',exact:true});
   if(await give.isVisible()){
    await give.click();await page.locator(rules==='smashare'?'#smash-confirm':'#letroso-confirm').click();
   }
   assert.equal(await panel.getByRole('button',{name:'Give up',exact:true}).count(),0);
  }
 });

 await scenario('regional keyboard and guides follow each language without losing the current notebook',async({page,start})=>{
  for(const [family,variety] of [
   ['es','es-ES'],['fr','fr-CA'],['nl','nl-NL'],['de','de-DE'],['pt','pt-PT'],['ru','ru-RU'],['it','it-IT'],['sv','sv-SE'],['uk','uk-UA'],['ro','ro-RO'],
  ]){
   await page.locator('#language').selectOption(family);
   await page.locator('#variety').selectOption(variety);await start();
   assert.equal(await page.locator('#keyboard').getAttribute('lang'),variety);
   assert.ok((await page.locator('#language-help').textContent())?.length);
   await page.locator('#about').click();await page.locator('#modal-content h2').waitFor();
   await page.locator('#close').click();
  }
  await page.locator('#variety').selectOption('ro-RO');
  await page.locator('#word-length').selectOption('3');
  await start();
  assert.match(await page.locator('#word-length-help').textContent(),/3|length/i);
  await page.locator('#settings').click();await page.locator('#difficulty').selectOption('strict');
  assert.equal(await page.locator('#difficulty').inputValue(),'strict');
  await page.locator('#close').click();
 });

 await scenario('Daily One possibility preserves independent rounds and rolls over at UTC midnight',async({page,start})=>{
  await page.locator('#word-length').selectOption('3');
  await page.locator('#mode-select').selectOption('one');
  await start();
  const rounds=page.locator('#daily-rounds button');
  assert.equal(await rounds.count(),5);
  const originalClue=await page.locator('#board .board-row').first().getAttribute('aria-label');
  await rounds.nth(1).click();await start();
  assert.equal(await rounds.nth(1).getAttribute('aria-pressed'),'true');
  await page.locator('#give-up').click();await page.locator('#confirm-give-up').click();
  await page.getByRole('button',{name:/Copy spoiler-free result/}).click();
  assert.match(await page.locator('#share-text').inputValue(),/One possibility · Daily 2\/5/);
  await page.locator('#close').click();
  await rounds.first().click();
  assert.equal(await page.locator('#board .board-row').first().getAttribute('aria-label'),originalClue);
  await page.clock.setFixedTime(new Date('2026-11-07T00:00:02Z'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await start();
  assert.equal(await rounds.count(),5);
  assert.equal(await page.locator('#message').textContent().then(s=>s.includes('gave up')),false);
 });

 await scenario('a Pacific notebook keeps round two at local midnight and resets it at UTC midnight',async({page,start})=>{
  const rounds=page.locator('#daily-rounds button');
  await page.locator('#word-length').selectOption('3');
  await page.locator('#mode-select').selectOption('one');
  await start();
  await rounds.nth(1).click();await start();
  await page.locator('#give-up').click();await page.locator('#confirm-give-up').click();
  const roundTwoClosed=async()=>{
   assert.match(await rounds.nth(1).getAttribute('aria-label'),/closed/);
   assert.equal(await rounds.nth(1).getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#give-up').count(),0);
  };
  const advance=async(time)=>{
   await page.clock.setFixedTime(new Date(time));
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  };
  await roundTwoClosed();
  await advance('2026-11-06T08:01:00Z'); // Pacific Nov 6, UTC is still Nov 6.
  await roundTwoClosed();
  await advance('2026-11-06T23:59:00Z');await roundTwoClosed();
  await advance('2026-11-07T00:01:00Z'); // UTC Nov 7, Pacific is still Nov 6.
  await rounds.nth(1).click();await start();
  assert.equal(await rounds.nth(1).getAttribute('aria-label'),'Daily round 2 of 5');
  assert.equal(await rounds.nth(1).getAttribute('aria-pressed'),'true');
  await page.locator('#give-up').waitFor();
 },undefined,{timezoneId:'America/Los_Angeles'},'2026-11-06T07:59:00Z');

 await scenario('changing the theme in a second tab keeps prior fieldnotes',async({page,start,enter})=>{
  await start();
  await enter('ALLEY');
  const row=page.getByRole('group',{name:/Fieldnote 1: ALLEY/});
  await row.waitFor();
  const other=await page.context().newPage();
  await other.clock.setFixedTime(new Date('2026-11-06T12:00:00Z'));
  await other.goto(origin);await other.locator('#theme-select').selectOption('dark');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await row.waitFor();
  await other.close();
 });

 await scenario('Smashare and Letroso reveal daily results and show mode-specific filters',async({page,start})=>{
  for(const rules of ['smashare','letroso']){
   await page.locator('#mode-select').selectOption(rules);await start();
   const panel=page.locator('#'+(rules==='smashare'?'smash':'letroso')+'-panel');
   const keyboardKey=(key)=>panel.locator(rules==='smashare'
    ? `[data-smash-key="${key}"]` : `[data-letroso-key="${key}"]`);
   await keyboardKey('A').click();await keyboardKey('⌫').click();await keyboardKey('↵').click();
   if(rules==='smashare'){
    await panel.getByRole('button',{name:'Reveal a letter'}).click();
    assert.match(await panel.locator('#smash-letter-hint-status').textContent(),/Assisted/);
    await panel.getByRole('button',{name:'Give up',exact:true}).click();
    await page.locator('#smash-cancel').click();
   }else{
    await panel.getByRole('button',{name:'Give up',exact:true}).click();
    await page.locator('#letroso-cancel').click();
   }
   await panel.getByRole('button',{name:'Give up',exact:true}).click();
   await page.locator(rules==='smashare'?'#smash-confirm':'#letroso-confirm').click();
   await page.locator('#stats').click();
   await page.locator('[data-stat="Lost"]').waitFor();
   assert.match(await page.locator('#statistics-results').textContent(),rules==='smashare'?/Smashare/:/Letroso/);
   assert.equal(await panel.getByRole('button',{name:'Give up',exact:true}).count(),0);
   await page.locator('#stats-difficulty').selectOption('easy');
   assert.equal(await page.locator('[data-stat="Lost"]').textContent(),'0');
   await page.locator('#stats-assistance').selectOption('assisted');
   await page.locator('#stats-letter-hints').selectOption('with');
   await page.locator('#stats-language').selectOption('fr');
   await page.locator('#stats-variety').selectOption('fr-CA');
   await page.locator('#stats-length').selectOption('6');
   assert.match(await page.locator('#statistics-results').textContent(),/Français \(Canada\).*6 letters/);
   assert.equal(await page.locator('#variety').inputValue(),'en-US');
   await page.locator('#close').click();
  }
 });

 await scenario('Spanish teaching and local dictionary meanings stay within their selected variety',async({page,start,enter})=>{
  await page.locator('#language').selectOption('es');
  await page.locator('#variety').selectOption('es-MX');await start();
  await enter('TENER');
  const mexico=page.locator('[data-inline-definition="TENER"]');
  await mexico.locator('.dictionary-translation,.learning-material').first().waitFor();
  assert.match(await mexico.textContent(),/Possible answer/);
  await page.locator('#variety').selectOption('es-ES');await start();
  assert.equal(await mexico.count(),0);
  await enter('TENER');
  const spain=page.locator('[data-inline-definition="TENER"]');
  await spain.locator('.definition-source').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-inline-definition="TENER"] .definition-meaning')?.textContent?.includes('Loading')===false);
  assert.equal(await spain.getAttribute('lang'),'es');
  assert.equal(await spain.locator('.dictionary-translation').count(),0);
  const details=spain.locator('summary.definition-meanings');
  if(await details.count()){await details.click();await details.filter({hasText:/Fewer/}).waitFor();await details.click()}
 });

 await scenario('declined Web Workers leave manual play available',async({page,start,enter})=>{
  await page.locator('#language').selectOption('fil');
  for(const rules of ['absurd','smashare','letroso']){
   await page.locator('#mode-select').selectOption(rules);
   await page.locator('#schedule-select').selectOption('practice');await start('easy');
   const status=page.getByText(/(Analysis|Suggestions|Ranking) unavailable/).first();
   await status.waitFor();
   if(rules==='absurd'){
    await page.locator('#give-up').click();
    await page.locator('#cancel-give-up').click();
   }else{
    const key=page.locator(rules==='smashare'?'[data-smash-key="A"]':'[data-letroso-key="A"]');
    assert.equal(await key.isEnabled(),true);await key.click();
   }
  }
 },()=>{window.Worker=class {constructor(){throw new DOMException('Test worker blocked','SecurityError')}}});

 await scenario('mode-specific regional guides expose the right keyboard and keep practice separate',async({page,start})=>{
  const regions=[['fr','fr-FR'],['es','es-ES'],['pt','pt-BR'],['nl','nl-NL'],['de','de-DE'],['it','it-IT'],['sv','sv-SE'],['ru','ru-RU'],['uk','uk-UA'],['ro','ro-RO']];
  for(const rules of ['smashare','letroso']){
   await page.locator('#mode-select').selectOption(rules);
   await page.locator('#schedule-select').selectOption('practice');
   const panel=page.locator('#'+(rules==='smashare'?'smash':'letroso')+'-panel');
   for(const [family,variety] of regions){
    await page.locator('#language').selectOption(family);
    await page.locator('#variety').selectOption(variety);
    await start();
    assert.equal(await panel.locator('div.keyboard').getAttribute('lang'),variety);
    await page.locator('#help').click();
    assert.match(await page.locator('#modal-content h2').textContent(),rules==='smashare'?/A little field guide/:/Letroso field guide/);
    await page.locator('#close').click();
   }
  }
 });

 await scenario('an incompatible global rule can restart only the current assisted notebook',async({page,start,enter})=>{
  await start();await enter('CRANE');
  await page.locator('#schedule-select').selectOption('practice');await start();
  await enter('ALLEY');await enter('TIGER');
  const practiceRow=page.getByRole('group',{name:/Fieldnote 2: TIGER/});
  await practiceRow.waitFor();
  await page.getByRole('button',{name:/Fresh practice/}).click();
  await page.locator('#keep-practice').click();await practiceRow.waitFor();
  await page.locator('#settings').click();await page.locator('#difficulty').selectOption('strict');
  await page.locator('#close').click();
  await page.locator('#restart-for-difficulty').click();
  await start('strict');
  assert.equal(await practiceRow.count(),0);
  assert.match(await page.locator('#mode-label').textContent(),/ASSISTED/);
  await page.locator('#schedule-select').selectOption('daily');
  await page.getByRole('group',{name:/Fieldnote 1: CRANE/}).waitFor();
 });

 await scenario('an unfinished Absurd round can be kept or replaced without writing a loss',async({page,start,enter})=>{
  await page.locator('#mode-select').selectOption('absurd');
  await page.locator('#schedule-select').selectOption('practice');
  await start();await enter('ALLEY');
  const row=page.getByRole('group',{name:/Fieldnote 1: ALLEY/});await row.waitFor();
  const next=page.getByRole('button',{name:/New Absurd round/});
  await next.click();await page.locator('#keep-impossible').click();await row.waitFor();
  await next.click();await page.locator('#next-impossible').click();
  assert.equal(await row.count(),0);
  await page.locator('#stats').click();
  assert.equal(await page.locator('[data-stat="Lost"]').textContent(),'0');
 });

 await scenario('an extended Mexican word uses the bundled fallback translation and not an external service',async({page,start,enter})=>{
  await page.locator('#language').selectOption('es');await page.locator('#variety').selectOption('es-MX');
  await page.locator('#word-length').selectOption('10');await start();await enter('ABANDONADO');
  const word=page.locator('[data-inline-definition="ABANDONADO"]');
  const translation=word.locator('.dictionary-translation').filter({hasText:/abandoned/});
  await translation.waitFor();
  assert.match(await translation.textContent(),/dictionary|Wiktionary/i);
  assert.equal(await word.locator('.learning-material').count(),0);
 });

 await scenario('a read error in one mode’s stats leaves the current game usable',async({page,start,enter})=>{
  await start();await enter('ALLEY');
  await page.evaluate(()=>{
   const read=Storage.prototype.getItem;
   Storage.prototype.getItem=function(key){
    if(key.includes('.smashare-stats.'))throw new DOMException('Test storage error','SecurityError');
    return read.call(this,key);
   };
  });
  await page.locator('#stats').click();await page.locator('#stats-mode').selectOption('smashare');
  await page.getByRole('heading',{name:'Statistics unavailable.'}).waitFor();
  await page.locator('#close').click();
  await page.getByRole('group',{name:/Fieldnote 1: ALLEY/}).waitFor();
 });

 await scenario('storage failure preserves playable input on a mobile viewport',async({page,start,enter})=>{
  await start();
  await enter('ALLEY');
  await page.getByRole('group',{name:/Fieldnote 1: ALLEY/}).waitFor();
  assert.match(await page.locator('#message').textContent(),/Saving is unavailable/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 },()=>{Storage.prototype.setItem=()=>{throw new DOMException('Test quota','QuotaExceededError')};},
 {viewport:{width:390,height:844}});

 const {lines,branches}=map.fileCoverageFor(filename).toSummary().toJSON();
 for(const [label,stat] of [['lines',lines],['branches',branches]]){
  console.log(`Browser entrypoint ${label} (${filename}): ${stat.covered}/${stat.total} (${(100*stat.covered/stat.total).toFixed(2)}%)`);
 }
 if(process.env.LEXI_BROWSER_COVERAGE_JSON)writeFileSync(process.env.LEXI_BROWSER_COVERAGE_JSON,JSON.stringify(map.toJSON()));
}finally{
 await browser?.close();
 await server.close();
}
