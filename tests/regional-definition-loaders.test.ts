import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dutchDefinition} from '../src/dutch-definitions.ts';
import {frenchDefinition} from '../src/french-definitions.ts';
import {germanDefinition} from '../src/german-definitions.ts';
import {portugueseDefinition} from '../src/portuguese-definitions.ts';
import {spanishSpainDefinition} from '../src/spanish-spain-definitions.ts';

const cases=[
 {locale:'nl-NL',lookup:dutchDefinition,words:['AAD','AAGT','AAGJE','AAGJES','AAGTJES','AAIBAARS','AAGTAPPEL','AAGTAPPELS','AAIBAARDERE'],source:/#Dutch$/},
 {locale:'fr-FR',lookup:(word:string)=>frenchDefinition(word,'fr-FR'),words:['ABC','ABAT','ABBÉS','ABATTU','ABAISSE','ABAISSER','ABANDONNE','ABANDONNER','ABAISSEMENT'],source:/#French$/},
 {locale:'de-DE',lookup:germanDefinition,words:['AAL','ABER','AALEN','ABBILD','ABARTIG','AACHENER','ABBILDUNG','ABARBEITEN','ABBILDUNGEN'],source:/#German$/},
 {locale:'es-ES',lookup:spanishSpainDefinition,words:['ABC','ABAD','ABAJO','ABARCA','ABANICO','ABANDONA','ABANDONAN','ABANDONADA','ABANDONADOS'],source:/^https:\/\/es\.wiktionary\.org\/wiki\//},
 {locale:'pt-PT',lookup:(word:string)=>portugueseDefinition(word,'pt-PT'),words:['ABA','ABRA','ABADE','ABADIA','ABACATE','ABANDONO','ABANDONAR','ABSOLVICAO','ABRANGENCIA'],source:/#Portuguese$/},
 {locale:'pt-BR',lookup:(word:string)=>portugueseDefinition(word,'pt-BR'),words:['ABC','ACNE','ABRIL','ABAFAR','ABACATE','ABANDONO','ABANDONAR','ABOMINAVEL','ABRANGENCIA'],source:/#Portuguese$/},
] as const;

for(const {locale,lookup,words,source} of cases)test(`${locale} definitions reach the correct local bundle at every playable length`,async()=>{
 for(const [i,word] of words.entries()){
  assert.equal(word.length,i+3);
  const raw=word.toLocaleLowerCase(locale).normalize('NFD');
  const [first,second]=await Promise.all([lookup(raw),lookup(raw)]);
  assert.equal(first.word,word);
  assert.ok(first.entries.length>0,`${locale}: missing ${word}`);
  for(const entry of first.entries)assert.ok(entry.senses.some(Boolean));
  assert.match(first.sourceUrl,source);
  assert.deepEqual(first,second);
 }
 const missing=await lookup('ZZZZZZZZZZZZ');
 assert.deepEqual(missing.entries,[]);
 assert.match(missing.sourceUrl,/NOTICE\.txt$/);
});
