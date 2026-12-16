import assert from 'node:assert/strict';
import {test} from 'node:test';
import {continueGuessing,giveUp} from '../src/domain.ts';
import {dailyAbsurdTarget,dailyOneMix} from '../src/daily-variants.ts';
import {impossibleShare,impossibleSnapshot,impossibleStatus,largestBucket,newImpossible,restoreImpossible,submitImpossible} from '../src/impossible.ts';
import {displaySpelling,isLetter,normalizeSpelling,usesAccentEquivalence,validLetters,varietiesFor} from '../src/language.ts';

test('adaptive sixth-guess snapshots distinguish an old completed round from a pending or extended one',()=>{
 let run=newImpossible();
 for(const word of ['AUDIO','ENTRY','BEACH','VALVE','GAFFE','MAKES']){
  const result=submitImpossible(run,word);
  assert.equal(result.error,undefined);run=result.run;
 }
 const snapshot=impossibleSnapshot(run);
 assert.equal(snapshot.continuation,'pending');
 const {continuation,...legacy}=snapshot;
 assert.equal(impossibleStatus(restoreImpossible(legacy)!), 'lost');
 const continued=continueGuessing(run);
 assert.deepEqual(restoreImpossible(impossibleSnapshot(continued)),continued);
 const next=submitImpossible(continued,'PAPER');
 assert.equal(next.error,undefined);
 assert.deepEqual(restoreImpossible(impossibleSnapshot(next.run)),next.run);
 const surrendered=giveUp(continued);
 assert.match(impossibleShare(surrendered),/Gave up.*Extended play/);
 for(const wrong of [{...snapshot,dutchRules:3},{...snapshot,wordLength:12},
  {...snapshot,guesses:[],continuation:'pending'},{...snapshot,guesses:[],continuation:'unlimited'}]){
  assert.equal(restoreImpossible(wrong),null);
 }
 assert.equal(restoreImpossible({...snapshot,draft:18})?.draft,'');
 assert.throws(()=>largestBucket([],'ALLEY'),/at least one candidate/);
});

test('Dutch adaptive answers preserve rule-specific snapshots and cached One rounds are not shared by reference',()=>{
 const date='2026-11-06';
 const mixed=dailyOneMix(date,5,'nl-NL',1);
 const original={...mixed[0]};
 mixed[0].answer='STALE';
 assert.deepEqual(dailyOneMix(date,5,'nl-NL',1)[0],original);
 const current=dailyOneMix(date,5,'nl-NL',2);
 assert.equal(current.length,5);
 const target=dailyAbsurdTarget(date,5,'nl-NL',2);
 let run=newImpossible('normal',5,'nl-NL',2);
 for(const guess of target.witness){
  if(run.continuation==='pending')run=continueGuessing(run);
  run=submitImpossible(run,guess).run;
 }
 assert.equal(run.answer,target.target);
 assert.match(impossibleShare(run),/Nederlands[\s\S]*answer remains/);
 const {dutchRules,...legacy}=impossibleSnapshot(newImpossible('normal',5,'nl-NL',2));
 assert.equal(restoreImpossible(legacy)?.dutchRules,1);
 assert.equal(impossibleSnapshot({...run,dutchRules:undefined}).dutchRules,2);
 assert.throws(()=>dailyAbsurdTarget('incomplete',5,'nl-NL'),/Invalid UTC date/);
});

test('generic language inputs resolve safely without changing regional spellings',()=>{
 assert.deepEqual(varietiesFor('unknown family'),[]);
 assert.equal(usesAccentEquivalence(),false);
 assert.equal(normalizeSpelling('cafe\u0301'),'CAFÉ');
 assert.equal(isLetter('A'),true);
 assert.equal(validLetters('CAFÉ'),false);
 assert.equal(displaySpelling('ZEBRA','de-DE'),'Zebra');
 assert.equal(displaySpelling('ZZZZZ','de-DE'),'ZZZZZ');
});
