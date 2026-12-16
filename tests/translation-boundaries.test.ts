import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TranslationClient,translationUsage,translationPartOfSpeech} from '../src/translations.ts';
import {localDefinition} from '../src/local-definitions.ts';

test('Spanish extended local chunks provide documented meanings without leaking across varieties',async()=>{
 const client=new TranslationClient();
 for(const [word,meaning] of [['ACÁ','here'],['ABACERÍA','grocery'],['ABADERNAR','fasten'],['ABANDONADO','abandoned'],['ABANDONISMO','defeatism']]){
  const result=await client.lookup(word.normalize('NFD').toLocaleLowerCase('es-MX'),'es-MX');
  assert.equal(result.phase,'ready');
  if(result.phase!=='ready')throw Error('Missing bundled meaning: '+word);
  assert.equal(result.entry.word,word);
  assert.ok(result.entry.senses.some(sense=>sense.english.includes(meaning)));
  assert.match(result.entry.sourceUrl,/^https:\/\/es\.wiktionary\.org\/wiki\//);
  assert.deepEqual(await client.lookup(word,'es-ES'),{phase:'missing'});
 }
 assert.deepEqual(translationUsage(['dictionary gloss','automatically rendered','figurative','source use: utx']),['dictionary meaning','derived form','figurative']);
 assert.equal(translationPartOfSpeech('adv'),'adverb');
 assert.equal(translationPartOfSpeech('unclassified'),'unclassified');
});

test('an unavailable chunk does not hide an available meaning or masquerade as a definite miss',async()=>{
 const sense={english:['near'],partOfSpeech:'adv',senseIndex:'1',tags:['model-reviewed aligned lexical meaning'],
  sourceLinks:[{label:'WordNet',url:'https://example.test/wordnet'},{label:'WordNet duplicate',url:'https://example.test/wordnet'}]};
 const client=new TranslationClient(async()=>({sourced:{},derived:{},wordnet:{CERCA:[sense]},failed:true}));
 const known=await client.lookup('CERCA','es-MX');
 assert.equal(known.phase,'ready');
 if(known.phase!=='ready')throw Error('Known meaning was lost');
 assert.deepEqual(known.entry.sourceLinks,[{label:'WordNet duplicate',url:'https://example.test/wordnet'}]);
 assert.equal(known.entry.license,'CC-BY-SA-4.0 + CC-BY-3.0 + WordNet');
 assert.deepEqual(await client.lookup('ZZZZZ','es-MX'),{phase:'error'});
 assert.deepEqual((await localDefinition('ZZZZZZZZZZZZ','en-US')).entries,[]);
 assert.deepEqual((await localDefinition('ZZZZZZZZZZ','es-MX')).entries,[]);
});
