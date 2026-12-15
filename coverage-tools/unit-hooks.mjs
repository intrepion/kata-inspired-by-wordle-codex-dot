import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {instrumentApplicationSource,isApplicationSource} from './instrument.mjs';

const output=process.env.LEXI_UNIT_COUNTER_DIR;
if(!output)throw new Error('Unit coverage hooks must be launched by the coverage reporter.');
registerHooks({load(url,context,next){
 if(!url.startsWith('file:'))return next(url,context);
 const path=fileURLToPath(url);
 if(!isApplicationSource(path))return next(url,context);
 const {code}=instrumentApplicationSource(path);
 return {format:'module',source:stripTypeScriptTypes(code,{mode:'transform'}),shortCircuit:true};
}});
process.on('exit',()=>{
 if(globalThis.__coverage__)writeFileSync(join(output,process.pid+'.json'),JSON.stringify(globalThis.__coverage__));
});
