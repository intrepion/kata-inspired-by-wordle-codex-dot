import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import coverage from 'istanbul-lib-coverage';
import {instrumentApplicationSource,isApplicationSource,root} from './instrument.mjs';

const scratch=mkdtempSync(join(realpathSync(tmpdir()),'lexi-authored-'));
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const counters={};
const appRoot=join(root,'src');
try{
 for(const subpath of readdirSync(appRoot,{recursive:true})){
  const path=join(appRoot,subpath);
  if(!isApplicationSource(path))continue;
  const entry=instrumentApplicationSource(path);
  counters[entry.name]=entry.coverage;
 }
 assert.ok(counters['src/main.ts']&&counters['src/domain.ts'],'entry and domain must both be in the denominator');
 const combined=coverage.createCoverageMap(counters);
 function merge(raw){
  for(const file of Object.keys(raw)){
   assert.ok(counters[file],`Unexpected coverage source: ${file}`);
   for(const field of ['statementMap','fnMap','branchMap'])assert.deepEqual(raw[file][field],counters[file][field]);
   combined.addFileCoverage(raw[file]);
  }
 }
 function run(args,env={}){
  const child=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,...env},stdio:'inherit'});
  if(child.error)throw child.error;
  assert.equal(child.status,0,`${args[0]} failed`);
 }
 function report(label,map){
  for(const kind of ['lines','branches']){
   const {covered,total}=map.getCoverageSummary().toJSON()[kind];
   console.log(`${label} ${kind}: ${covered}/${total} (${(100*covered/total).toFixed(2)}%)`);
  }
 }
 run(['--import','tsx','--import','./coverage-tools/unit-hooks.mjs','--test-concurrency=4','--test','tests/*.test.ts'],{LEXI_UNIT_COUNTER_DIR:scratch});
 const receipts=readdirSync(scratch);
 assert.ok(receipts.length>0,'No unit coverage received');
 for(const receipt of receipts)merge(read(join(scratch,receipt)));
 assert.equal(combined.fileCoverageFor('src/domain.ts').toSummary().lines.covered>0,true);
 const unitOnly=coverage.createCoverageMap(JSON.parse(JSON.stringify(combined)));
 unitOnly.filter(file=>file!=='src/main.ts');
 report('Authored domain and worker',unitOnly);
 const browserReceipt=join(scratch,'entry.json');
 run(['./coverage-tools/browser-entry.mjs'],{LEXI_BROWSER_COVERAGE_JSON:browserReceipt});
 const raw=read(browserReceipt);
 assert.deepEqual(Object.keys(raw),['src/main.ts']);
 assert.ok(raw['src/main.ts'].s&&Object.values(raw['src/main.ts'].s).some(Boolean));
 merge(raw);
 report('Whole authored app',combined);
 if(process.env.LEXI_AUTHORED_COVERAGE_JSON)writeFileSync(process.env.LEXI_AUTHORED_COVERAGE_JSON,JSON.stringify(combined.toJSON()));
}finally{rmSync(scratch,{recursive:true,force:true})}
