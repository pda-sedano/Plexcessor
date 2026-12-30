// node bench.js "(0 0 0 0 0)" ... : how far a game gets in 4 seconds
const P=require('./engine.js');
for(const s of process.argv.slice(2)){P.reset();let t=P.parse(s),c=0,T0=Date.now();const marks=new Set([10,20,30,100,1000,10000]);let mx=0;
 while(t!==null&&Date.now()-T0<4000){const a=Date.now();t=P.step(t,c++);mx=Math.max(mx,Date.now()-a);if(t!==null&&marks.has(c))console.log(s,c,'ms',Date.now()-T0,'table',P.count(),'live',P.stored(t),'h',P.high(t),'lg',P.lg(t).toFixed(1),'worst',mx);
  if((P.count()>1.5e6||P.load()>1e7)&&t!==null)[t]=P.compact([t]);}
 console.log(s,t===null?'END':'...',c,Date.now()-T0,'ms worst',mx,'table',P.count());}
