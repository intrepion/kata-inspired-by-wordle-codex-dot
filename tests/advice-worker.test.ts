import assert from 'node:assert/strict';
import {test} from 'node:test';

type WorkerReply={key:string;result?:{suggestions?:unknown[];pairs?:unknown[]};error?:string};
type WorkerFixture={
 onmessage:((event:{data:unknown})=>void)|null;
 postMessage:(reply:WorkerReply)=>void;
};

test('advice workers echo request keys and report failures without disabling play',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'self');
 try{
  const observers={guesses:[],feedback:[],finished:true,language:'fil-PH',wordLength:5,length:5};
  const workers=[
   {name:'Absurd',load:()=>import('../src/evil-advice.worker.ts'),field:'suggestions',fallback:'Analysis unavailable'},
   {name:'Smashare',load:()=>import('../src/smash-advice.worker.ts'),field:'pairs',fallback:'Suggestions unavailable'},
   {name:'Letroso',load:()=>import('../src/letroso-advice.worker.ts'),field:'suggestions',fallback:'Ranking unavailable'},
  ] as const;
  for(const worker of workers){
   const replies:WorkerReply[]=[];
   const scope:WorkerFixture={onmessage:null,postMessage:reply=>replies.push(reply)};
   Object.defineProperty(globalThis,'self',{configurable:true,value:scope});
   await worker.load();
   const receive=scope.onmessage;
   assert.ok(receive,`${worker.name} registered a worker handler`);
   receive({data:{key:'finished-round',observations:observers,kind:'optimal'}});
   assert.equal(replies[0]?.key,'finished-round');
   assert.deepEqual(replies[0]?.result?.[worker.field],[]);
   receive({data:{key:'failed-round',observations:null,kind:'optimal'}});
   assert.deepEqual(replies[1],{key:'failed-round',error:`${worker.fallback}. All accepted guesses remain playable.`});
  }
 }finally{
  if(original)Object.defineProperty(globalThis,'self',original);
  else Reflect.deleteProperty(globalThis,'self');
 }
});
