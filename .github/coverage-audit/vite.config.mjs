import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url);
const {createInstrumenter}=require('istanbul-lib-instrument');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const work=process.env.LEXI_COVERAGE_WORK;
const scope=new Set(fs.readdirSync(path.join(root,'src')).filter(f=>f.endsWith('.ts')&&!f.endsWith('.d.ts')).map(f=>'src/'+f));
function counters(){
 return {name:'lexi-private-authored-coverage',enforce:'pre',transform(code,id){
   const rel=path.relative(root,id.split('?')[0]).split(path.sep).join('/');
   if(!scope.has(rel))return;
   let result=createInstrumenter({esModules:true,parserPlugins:['typescript'],compact:false,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false}).instrumentSync(code,rel);
   if(rel.endsWith('.worker.ts')) result+=`
const __coveragePost = self.postMessage.bind(self);
self.postMessage = (reply) => __coveragePost({...reply, __privateCoverage: globalThis.__coverage__});
`;
   return {code:result,map:null};
 }};
}
export default {root,json:{namedExports:false,stringify:true},plugins:[counters()],worker:{plugins:()=>[counters()]},build:{outDir:path.join(work,'instrumented-dist'),emptyOutDir:false}};
