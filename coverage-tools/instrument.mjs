import {readFileSync} from 'node:fs';
import {relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import instrument from 'istanbul-lib-instrument';

export const root=fileURLToPath(new URL('../',import.meta.url));
const sourceRoot=fileURLToPath(new URL('../src/',import.meta.url));
export const isApplicationSource=path=>path.startsWith(sourceRoot)&&path.endsWith('.ts')&&!path.endsWith('.d.ts');
export function instrumentApplicationSource(path){
 const name=relative(root,path).split(sep).join('/');
 const tool=instrument.createInstrumenter({esModules:true,parserPlugins:['typescript']});
 const code=tool.instrumentSync(readFileSync(path,'utf8'),name);
 return {name,code,coverage:JSON.parse(JSON.stringify(tool.lastFileCoverage()))};
}
