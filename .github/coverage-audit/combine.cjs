const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'), work=process.env.LEXI_COVERAGE_WORK;
const {createCoverageMap}=require('istanbul-lib-coverage');
const {createInstrumenter}=require('istanbul-lib-instrument');
const map=createCoverageMap({});
const names=fs.readdirSync(path.join(root,'src')).filter(f=>f.endsWith('.ts')&&!f.endsWith('.d.ts')).map(f=>'src/'+f);
for(const n of names){
 const i=createInstrumenter({esModules:true,parserPlugins:['typescript'],compact:false,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false});
 i.instrumentSync(fs.readFileSync(path.join(root,n),'utf8'),n);
 map.addFileCoverage(i.lastFileCoverage());
}
const inputs=[...fs.readdirSync(path.join(work,'unit-counters')).map(f=>'unit-counters/'+f),...fs.readdirSync(work).filter(f=>f.endsWith('-counters.json')&&f!=='combined-counters.json')];
const observed=new Set();
for(const f of inputs){
 const data=JSON.parse(fs.readFileSync(path.join(work,f),'utf8'));
 for(const [name,c] of Object.entries(data)){
  assert.ok(names.includes(name),name);
  const baseline=map.fileCoverageFor(name).data,normalize=x=>JSON.parse(JSON.stringify(x));
  for(const key of ['statementMap','fnMap','branchMap'])assert.deepEqual(normalize(c[key]),normalize(baseline[key]),name+' '+key);
  if(Object.values(c.s).some(v=>v>0))observed.add(name);
 }
 map.merge(data);
}
assert.equal(observed.size,names.length,'all scoped executable source modules must be observed');
const {lines,branches}=map.getCoverageSummary().data;
const files=names.map(n=>({file:n,...map.fileCoverageFor(n).toSummary().data}));
console.log(JSON.stringify({scope:names.length,observed:observed.size,inputs:inputs.length,lines,branches,worstBranches:files.filter(f=>f.branches.total>=15).sort((a,b)=>a.branches.pct-b.branches.pct).slice(0,8).map(f=>[f.file,f.branches.covered,f.branches.total])}));
fs.writeFileSync(path.join(work,'combined-counters.json'),JSON.stringify(map.toJSON()));
