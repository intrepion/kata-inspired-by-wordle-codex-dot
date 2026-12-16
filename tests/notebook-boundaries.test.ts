import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readNotebookStats,initializeNotebookStats,recordCompletion,beginStatsPuzzle,settleNotebookStats,startStatsRound} from '../src/notebook-statistics.ts';
import {emptySave} from '../src/persistence.ts';
import {submit,giveUp} from '../src/domain.ts';

test('stats import keeps verified completions and cannot turn corrupt history into a win',()=>{
 const today='2026-11-06';
 const good={mode:'daily',date:today,difficulty:'normal',won:true,turns:2,assisted:false,order:11};
 const trial={...good,mode:'practice',date:'2026-11-05'};
 const raw={version:1,active:{daily:'daily:'+today,practice:'practice:22',impossible:17,one:'one:bad'},nextId:0,nextOrder:-1,
  exposure:{daily:'strict',practice:null,one:'bogus'},setupPending:{daily:true,practice:'false'},
  records:{['daily:'+today]:good,'daily:2026-11-05':good,'daily:2026-11-04':{...good,date:null,difficulty:'legacy'},
   'practice:1':{...trial,targetMiss:true},'practice:2':{...trial,assisted:'yes'},'practice:3':{...trial,date:'2026-12-01'},
   'practice:4':{...trial,date:null},'practice:5':{...trial,won:false,turns:4},'practice:6':{...trial,won:false,turns:6,extended:true},
   'impossible:7':{...trial,mode:'impossible',won:false,turns:3,targetMiss:true,order:12},
   'practice:8':{...trial,date:null,difficulty:'legacy',order:13}}};
 const stats=readNotebookStats(raw,today)!;
 assert.deepEqual(Object.keys(stats.records),['daily:'+today,'impossible:7','practice:8']);
 assert.equal(stats.records['impossible:7'].targetMiss,true);
 assert.equal(stats.nextId,23);
 assert.equal(stats.nextOrder,14);
 assert.deepEqual(stats.setupPending,{daily:true});
 assert.deepEqual(stats.exposure,{daily:'strict',practice:null,impossible:'legacy',one:'legacy'});
 assert.deepEqual(stats.active,{daily:'daily:'+today,practice:'practice:22'});
});

test('legacy migration preserves assistance and surrender without inventing a completed date',()=>{
 const save=emptySave('2026-11-06','easy');
 save.daily=submit(save.daily,save.daily.answer).run;
 save.history['2026-12-06']={won:true,turns:1};
 save.practice=giveUp(save.practice);
 save.practice.continuation='unlimited';
 assert.equal(initializeNotebookStats(save),true);
 const stats=save.notebookStats!;
 assert.equal(stats.records['daily:'+save.date].assisted,true);
 assert.equal(stats.records['practice:1'].gaveUp,true);
 assert.equal(stats.records['practice:1'].extended,true);
 assert.equal(stats.records['daily:2026-12-06'],undefined);
});

test('active dates and missing active IDs are repaired without accepting a foreign completion',()=>{
 const save=emptySave('2026-11-06');
 initializeNotebookStats(save,true);
 save.notebookStats!.active.daily='daily:2026-11-05';
 save.notebookStats!.setupPending={daily:true};
 startStatsRound(save,'daily');
 assert.equal(save.notebookStats!.active.daily,'daily:2026-11-06');
 assert.equal(save.notebookStats!.setupPending?.daily,undefined);
 save.notebookStats!.active.daily='daily:2026-11-05';
 beginStatsPuzzle(save,'daily','normal');
 assert.equal(save.notebookStats!.active.daily,'daily:2026-11-06');
 const won=submit(save.daily,save.daily.answer).run;
 assert.equal(recordCompletion(save,'daily',save.date,{...won,language:'en-GB'}),false);
 assert.equal(recordCompletion(save,'daily',save.date,{...won,answer:'XXXXX',guesses:['XXXXX']}),false);
 delete (save.notebookStats!.active as {practice?:string}).practice;
 settleNotebookStats(save);
 assert.match(save.notebookStats!.active.practice,/^practice:\d+$/);
});
