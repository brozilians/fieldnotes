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
`,
  { console, assert },
);
