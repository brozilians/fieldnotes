const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const src = fs.readFileSync(require('node:path').join(__dirname, '../specialist.js'), 'utf8');
vm.runInNewContext(
  src +
    `
const txt=r=>r.text, usable=(q,v)=>Number.isFinite(v)&&v>=q.min&&v<=q.max,cleanPhrase=s=>s.trim().toLowerCase();
const q={id:'a',min:1,max:5,label:'Satisfaction',low:'Low',high:'High'};
const row=(i)=>({id:String(i),text:'synthetic '+i,ans:{a:i%2?1:5},pid:'p'+i});
const study={id:'s',rows:Array.from({length:16},(_,i)=>row(i)),qs:[q],val:{ids:['0']},itemReviews:{}};
for(const r of study.rows)study.itemReviews[r.id]={a:Number(r.id)%2?'supports':'contradicts'};
study.rows[1].pid='p0';study.rows[2].text='Synthetic 0';delete study.itemReviews['3'];
const examples=specialistData(study,true);
assert.equal(examples.length,12);assert.equal(examples[0].id,'4');
assert.equal(specialistPair(q,{...row(1),ans:{a:3}}),null);
assert.equal(specialistPair({...q,high:''},row(1)),null);
assert.equal(specialistPair(q,row(1)).claims[0],'Satisfaction — Low');
assert.equal(specialistFit(examples.slice(0,11)),null);
const pos=[.94,.04,.02,.02,.04,.94],neg=[.02,.04,.94,.94,.04,.02];
examples.forEach(r=>r.scores=r.y===0?pos:neg);
const fit=specialistFit(examples);assert.ok(fit(examples[0])[2]>.5);
assert.equal(specialistJudge({scores:pos},null),'supports');
assert.equal(specialistJudge({scores:neg},null),'contradicts');
assert.equal(specialistJudge({scores:[.4,.4,.2,.4,.4,.2]},null),'uncertain');
const DB={studies:{s:study,t:{...study,id:'t'}}};
assert.equal(specialistSources().length,0);DB.specialistSources=['s','t'];assert.equal(specialistSources().length,2);
console.log('PASS: item eligibility, reversed evidence order, human-only learning, holdout and local fitting');
const CATN=['convergent','divergent','mixed','expansive','unclear'],phash=s=>s,esc=String,dstr=String;
const makeStudy=(id)=>{const s={id,name:id,qs:[q],rows:[],val:{ids:[],A:{},B:{},adj:{}}};
for(let i=0;i<16;i++){
 const r={...row(i),text:id+' response '+i,pid:id+'p'+i};s.rows.push(r);
 s.val.ids.push(r.id);s.val.A[i]=s.val.B[i]=CATN[i%2];
}
return s};
const a=makeStudy('A'),b=makeStudy('B');
DB.studies={a,b};DB.agreementSources=['A','B'];
a.val.B[0]='mixed';a.val.adj[0]='convergent';delete a.val.A[1];delete a.val.B[2];
assert.equal(agreedRows(a).length,13);
a.val.B[0]='convergent';assert.equal(agreedRows(a).length,14);
a.val.aiViews={A:{0:true},B:{3:true}};assert.equal(agreedRows(a).length,12);delete a.val.aiViews;
a.val.B[0]='mixed';
b.rows[0].pid=a.rows[4].pid;b.rows[1].text=a.rows[5].text;
const groups=agreementSources().map(groupAgreements),pool=groups.flat();
for(const e of pool){
 e.pairs[0].scores=e.y===0?neg:pos;
 e.signals=entrySignals(e.pairs);
}
const train=transferable(pool,groups[0]);assert.equal(train.length,14);
assert.ok(train.every(e=>e.study==='B'&&e.id!=='0'&&e.id!=='1'));
assert.equal(progressPoint(groups[0],groups[0]).trained,0);
const p=progressPoint(pool,groups[0]);
assert.equal(p.trained,14);assert.equal(p.base,0);assert.equal(p.hits,13);
assert.equal(entrySignals([{scores:null}]),null);
const report={};finishCheck({groups,sources:[a,b],pool},report);assert.ok(report.persist);
assert.match(progressPanel(),/New sample/);
finishCheck({groups,sources:[a,b],pool},report);
assert.ok(previousPoint(DB.modelProgress.A));assert.match(progressPanel(),/No change/);
groups[0][0].y=2;
assert.equal(previousPoint([p,progressPoint(pool,groups[0])]),undefined);
DB.agreementSources=[];assert.equal(agreementSources().length,0);
console.log('PASS: exact coder agreement, exclusions, cross-study learning, matched cohorts, trend history');
`,
  { console, assert },
);
