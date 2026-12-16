import assert from 'node:assert/strict';
import {test} from 'node:test';
import {continueGuessing,newRun,submit,status,type Run} from '../src/domain.ts';
import {decode,emptySave,encode,recordDaily} from '../src/persistence.ts';
import {previousEnglishDataset} from '../src/legacy-english.ts';

const date='2026-11-06';
test('future schedule schema, invalid continuation and bad Dutch metadata fail closed',()=>{
 const save=emptySave(date);
 const guessed=submit(save.practice,'ALLEY').run;
 const future=decode(JSON.stringify({...save,practice:guessed,dailyScheduleVersion:999}),date);
 assert.deepEqual(future.practice.guesses,[]);
 const badRuns=[
  {...guessed,dutchRules:3},
  {...guessed,continuation:'pending'},
  {...guessed,continuation:'unlimited'},
 ];
 for(const practice of badRuns){
  const restored=decode(JSON.stringify({...save,practice,settings:{contrast:true,hardMode:false}}),date);
  assert.deepEqual(restored.practice.guesses,[]);
  assert.equal(restored.settings.contrast,true);
 }
 const dutch=emptySave(date,false,5,'nl-NL');
 const run=submit(dutch.daily,dutch.daily.answer).run;
 recordDaily(dutch,date,{...run,dutchRules:undefined});
 assert.equal(dutch.history[date].dutchRules,2);
});

test('old partial saves preserve preferences without inventing dated history',()=>{
 const save=emptySave(date);
 const obsolete=previousEnglishDataset(5);
 assert.ok(obsolete);
 const older=decode(JSON.stringify({version:3,dataset:obsolete,date,dailyScheduleVersion:undefined,englishAnswerSchedules:{'2026-12-06':'previous','invalid':'previous'},
  settings:{contrast:true,hardMode:true}}),date);
 assert.equal(older.settings.contrast,true);
 assert.equal(older.settings.hardMode,true);
 assert.deepEqual(older.history,{});
 assert.deepEqual(older.daily.guesses,[]);
 assert.equal(older.englishAnswerSchedules,undefined);
 const legacy=decode(JSON.stringify({...save,date:'not a date',dailyDate:'not a date',daily:undefined,history:null,results:null,dailyScheduleVersion:undefined}),date);
 assert.equal(legacy.date,date);
 assert.deepEqual(legacy.daily.guesses,[]);
 assert.deepEqual(legacy.history,{});
});

test('restore keeps an extended-play win but drops incompatible Strict metadata',()=>{
 const save=emptySave(date,'strict');
 // Play a legitimate Normal history first, then inject incompatible Strict metadata.
 let run:Run=newRun(save.practice.answer,'normal');
 for(const guess of ['TIGER','CRANE','ALLEY','STARE','CHIME','SLATE']){
  const result=submit(run,guess);assert.equal(result.error,undefined);run=result.run;
 }
 run=continueGuessing(run);
 run=submit(run,run.answer).run;
 const restored=decode(encode({...save,practice:{...run,strictMode:true}}),date).practice;
 assert.equal(status(restored),'won');
 assert.equal(restored.continuation,'unlimited');
 assert.deepEqual(restored.guesses,run.guesses);
 assert.equal(restored.strictMode,undefined,'replay must not preserve incompatible fabricated strict metadata');
});
