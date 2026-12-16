import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isApplicationSource,root} from './instrument.mjs';

const output=process.env.LEXI_UNIT_COUNTER_DIR,compiled=process.env.LEXI_UNIT_MODULE_DIR;
if(!output||!compiled)throw new Error('Unit coverage hooks must be launched by the coverage reporter.');
registerHooks({load(url,context,next){
 if(!url.startsWith('file:'))return next(url,context);
 const path=fileURLToPath(url);
 if(!isApplicationSource(path))return next(url,context);
 const source=readFileSync(join(compiled,relative(root,path)),'utf8');
 return {format:'module',source,shortCircuit:true};
}});
process.on('exit',()=>{
 if(globalThis.__coverage__)writeFileSync(join(output,process.pid+'.json'),JSON.stringify(globalThis.__coverage__));
});
