const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const net=require('node:net');
const path=require('node:path');
const {tmpdir}=require('node:os');
const root=path.resolve(__dirname,'../..');
const work=fs.mkdtempSync(path.join(tmpdir(),'lexi-authored-coverage-'));
const env={...process.env,LEXI_COVERAGE_WORK:work};
const node=process.execPath;
function run(args,extraEnv={}){
  const result=spawnSync(node,args,{cwd:root,env:{...env,...extraEnv},stdio:'inherit',timeout:360000});
  if(result.error)throw result.error;
  assert.equal(result.status,0,args.join(' '));
}
async function port(){
 const socket=net.createServer();
 await new Promise((resolve,reject)=>socket.once('error',reject).listen(0,'127.0.0.1',resolve));
 const {port}=socket.address();
 await new Promise(resolve=>socket.close(resolve));
 return String(port);
}
(async()=>{
 try {
  fs.mkdirSync(path.join(work,'unit-counters'));
  run(['scripts/prepare-translation-audits.mjs']);
  const tests=fs.readdirSync(path.join(root,'tests')).filter(f=>f.endsWith('.test.ts')).sort().map(f=>'tests/'+f);
  run(['--import','tsx','--require',path.join(__dirname,'unit-loader.cjs'),'--test','--test-concurrency=2',...tests]);
  run(['node_modules/vite/bin/vite.js','build','--config','.github/coverage-audit/vite.config.mjs']);
  for(const file of ['worker-probe.cjs','mode-probe.cjs','locale-probe.cjs','result-probe.cjs','advice-ui-probe.cjs','continuation-probe.cjs','notebook-race-probe.cjs','storage-denied-probe.cjs','dictionary-retry-probe.cjs','daily-round-probe.cjs','scoped-reset-probe.cjs','variant-rounds-probe.cjs','localized-variant-probe.cjs','variant-recovery-probe.cjs','variant-guides-hints-probe.cjs']){
    run([path.join(__dirname,file)],{LEXI_COVERAGE_PORT:await port()});
  }
  run([path.join(__dirname,'combine.cjs')]);
 } finally {fs.rmSync(work,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
