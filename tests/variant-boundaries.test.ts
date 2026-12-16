import assert from 'node:assert/strict';
import {test} from 'node:test';
import {changeLetrosoDifficulty,dailyHiddenLetroso,dailyLetroso,newLetroso,orderFeedback,restoreLetroso,submitLetroso} from '../src/letroso.ts';
import {analyzeSmashObservations,observedSmashClues} from '../src/smash-advice.ts';
import {changeSmashDifficulty,newSmashRun,practiceSmashPair,restoreSmashRun,smashStatus,submitSmash} from '../src/smashare.ts';

test('Letroso rejects corrupted saved rows or metadata without discarding valid completed rounds',()=>{
 const fresh=newLetroso('APPLE','en-US','normal');
 const win=submitLetroso(fresh,'APPLE').run;
 for(const saved of [null,{...fresh,dutchRules:9},{...fresh,guesses:[9]},{...fresh,guesses:['APPLE','ALLEY']},
  {...fresh,easiest:'unknown'},{...fresh,assisted:'yes'},{...fresh,roundId:7},{...fresh,roundId:'a'.repeat(101)},
  {...fresh,started:false,draft:'AP'},{...win,gaveUp:true},{...win,draft:'BOG'}]){
  assert.equal(restoreLetroso(saved,'en-US',5),undefined);
 }
 assert.deepEqual(restoreLetroso({...fresh,gaveUp:true,roundId:'round-1'},'en-US',5),{...fresh,gaveUp:true,roundId:'round-1'});
 assert.equal(restoreLetroso({...fresh,started:false,easiest:'strict'},'en-US',5)?.easiest,'normal');
 assert.deepEqual(restoreLetroso(win,'en-US',5),win);
 assert.strictEqual(submitLetroso(win,'ALLEY').run,win);
 assert.match(changeLetrosoDifficulty(win,'hard').error??'',/complete/);
 assert.throws(()=>dailyLetroso('bad date',5,'en-US'),/Invalid date/);
 assert.throws(()=>dailyHiddenLetroso('2026-02-30','en-US'),/Invalid date/);
 assert.deepEqual(orderFeedback('','A'),[{letter:'A',kind:'absent',joinPrevious:false,start:false,end:false}]);
});

test('Letroso Hard retains ordered blocks and strict guesses replay their exact clues',()=>{
 const run=submitLetroso(newLetroso('APPLE','en-US','hard'),'APPLY').run;
 const repeated=submitLetroso(run,'apply');
 assert.match(repeated.error??'',/Already noted/);
 assert.strictEqual(repeated.run,run);
 const rejected=submitLetroso(run,'CHAIR');
 assert.match(rejected.error??'',/preserve ordered blocks/);
 assert.strictEqual(rejected.run,run);
 assert.equal(submitLetroso(run,'APPLE').error,undefined);
 assert.equal(submitLetroso({...run,difficulty:'strict'},'APPLE').error,undefined);
});

test('Smashare save repair distinguishes a pending sixth guess from continued play and surrender',()=>{
 const pair=practiceSmashPair(5,'en-US',()=>0);
 const fresh=newSmashRun(pair,'en-US');
 const alternatives=analyzeSmashObservations(observedSmashClues(fresh),8).pairs.filter(p=>p.merged!==pair.merged).slice(0,6);
 assert.equal(alternatives.length,6);
 let run=fresh;
 for(const guess of alternatives){
  const result=submitSmash(run,guess.merged);assert.equal(result.error,undefined);run=result.run;
 }
 assert.equal(run.continuation,'pending');
 assert.match(submitSmash(run,pair.merged).error??'',/Choose Keep guessing/);
 assert.deepEqual(restoreSmashRun(run,'en-US',5,pair)?.guesses,run.guesses);
 const extended=submitSmash({...run,continuation:'unlimited'},pair.merged).run;
 assert.equal(smashStatus(extended),'won');
 assert.deepEqual(restoreSmashRun(extended,'en-US',5,pair)?.guesses,extended.guesses);
 assert.strictEqual(submitSmash(extended,alternatives[0].merged).run,extended);
 assert.match(changeSmashDifficulty(extended,'hard').error??'',/complete/);
 assert.equal(smashStatus(restoreSmashRun({...run,gaveUp:true},'en-US',5,pair)!), 'lost');
 assert.match(submitSmash(submitSmash(fresh,alternatives[0].merged).run,alternatives[0].merged).error??'',/Already noted/);
 for(const saved of [null,{...fresh,answer:null},{...fresh,dutchRules:9},{...fresh,language:'fr-FR'},
  {...fresh,guesses:[9]},{...fresh,guesses:['NOT A PAIR']},{...fresh,continuation:'unlimited'},
  {...fresh,continuation:'pending'},{...fresh,gaveUp:'yes'},{...fresh,easiest:'unknown'},
  {...fresh,assisted:'yes'},{...fresh,roundId:5},{...fresh,roundId:'a'.repeat(101)},
  {...extended,gaveUp:true},{...extended,draft:'A'}]){
  assert.equal(restoreSmashRun(saved,'en-US',5,pair),undefined);
 }
 assert.equal(restoreSmashRun(fresh,'en-US',5,alternatives[0]),undefined);
 assert.deepEqual(restoreSmashRun({...fresh,started:false},'en-US',5,pair)?.started,false);
 assert.equal(restoreSmashRun({...fresh,difficulty:'easy'},'en-US',5,pair)?.easiest,'easy');
});
