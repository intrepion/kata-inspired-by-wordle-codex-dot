const fs=require('node:fs'),path=require('node:path');
const {registerHooks}=require('node:module');
const {fileURLToPath}=require('node:url');
const {createInstrumenter}=require('istanbul-lib-instrument');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..'), work=process.env.LEXI_COVERAGE_WORK;
const scope=new Map();
for(const f of fs.readdirSync(path.join(root,'src')).filter(f=>f.endsWith('.ts')&&!f.endsWith('.d.ts')))scope.set(path.join(root,'src',f),'src/'+f);
const options={esModules:true,parserPlugins:['typescript'],compact:false,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false};
registerHooks({load(url,ctx,next){
 if(!url.startsWith('file:'))return next(url,ctx);
 const file=fileURLToPath(url), relative=scope.get(file);
 if(!relative)return next(url,ctx);
 const marked=createInstrumenter(options).instrumentSync(fs.readFileSync(file,'utf8'),relative);
 return {format:'module',source:ts.transpileModule(marked,{fileName:relative,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,shortCircuit:true};
}});
process.on('exit',()=>fs.writeFileSync(path.join(work,'unit-counters',process.pid+'.json'),JSON.stringify(globalThis.__coverage__??{})));
