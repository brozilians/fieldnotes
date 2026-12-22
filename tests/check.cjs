const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const src = ['vendor/sentiment-words.js', 'language.js', 'fieldnotes.js']
  .map((x) => fs.readFileSync(require('node:path').join(__dirname, '..', x), 'utf8'))
  .join('\n');
const startup = src.lastIndexOf('render();\nfindModels();');
assert.ok(startup > 0, 'Expected application initialization block');
const fake = {
  style: {},
  value: '',
  classList: { toggle() {} },
  querySelectorAll: () => [],
  addEventListener() {},
  append() {},
  remove() {},
};
const ctx = {
  console,
  assert,
  document: {
    ...fake,
    querySelector: () => fake,
    getElementById: () => null,
    createElement: () => ({ ...fake }),
    body: fake,
  },
  localStorage: { getItem: () => null, setItem() {} },
  location: {
    origin: 'https://example.test',
    pathname: '/fieldnotes/',
    hostname: 'example.test',
  },
  navigator: {},
  setTimeout() {},
  clearTimeout() {},
  AbortController,
  URL,
  Blob,
};
vm.runInNewContext(
  src.slice(0, startup) +
    String.raw`
(async()=>{
render=()=>{};toast=()=>{};sampleData();assert.equal(S.rows.length,30);assert.equal(useBlind(),true);assert.ok(V.setup().includes('Meaning at minimum'));
assert.ok(V.mixed().includes('Blind scale comparison'));assert.ok(V.library().includes('Reuse setup'));
const orig=clone(S);
const qLocal={id:'item',label:'Satisfaction',min:1,max:5,localCheck:{direction:'positive',scope:'whole'}};
const result=(text,v=5,q=qLocal)=>languageCheck(q,{text,ans:{item:v}});
assert.equal(result('Wonderful service.').verdict,'supports');
assert.equal(result('I am not satisfied.').verdict,'contradicts');
assert.equal(result('I am not satisfied.',1).verdict,'supports');
assert.equal(result('I liked it but hated the wait').verdict,'uncertain');
assert.equal(result('I moved to a building.').verdict,'uncertain');
assert.equal(result('good',3).verdict,'uncertain');
assert.equal(result('excellent',9).verdict,'excluded');
assert.equal(result('',5).verdict,'excluded');
qLocal.localCheck={direction:'negative',scope:'topics',topics:'workload'};
assert.equal(result('Excellent food. My workload is terrible.').verdict,'supports');
assert.equal(result('The food is horrible.').verdict,'uncertain');
qLocal.localCheck={minimum:'stopped early, not satisfied',maximum:'kept trying, satisfied'};
assert.equal(result('I was not satisfied.',1).verdict,'supports');
assert.equal(result('I never kept trying.').verdict,'uncertain');
assert.equal(result('I kept trying then stopped early').verdict,'uncertain');
assert.equal(result('I kept trying').verdict,'supports');
assert.equal(result('I kept trying',1).verdict,'contradicts');
S.qs=[qLocal];
S.rows=['The service was wonderful','The meal was great','The service was dreadful','No sunshine','Different text','The service was wonderful!','Neutral text'].map((text,i)=>({text,ans:{item:i===2?1:5},pid:i===4?'p0':'p'+i,id:'t'+i}));
S.hum=Object.fromEntries(S.rows.map(r=>[r.id,{relation:'convergent'}]));
S.val={ids:['t3']};
assert.deepEqual(examplePool([S.rows[0]]),[]);
document.querySelector('#ex').checked=true;
const pool=examplePool([S.rows[0]]);
assert.deepEqual(pool.map(r=>r.id),['t1','t2','t6']);
assert.ok(bestExamples(pool,S.rows[0]).length<=3);
document.querySelector('#ex').checked=false;
assert.ok(V.sentiment().includes('Evidence for'));
assert.ok(localOverview(S.rows[0]).includes('Local evidence'));
assert.ok(exampleSwitch().includes('saved categories'));
assert.equal(MODELS.instruct.bytes,2497281120);
const exampleBundle=readPhrases({format:'fieldnotes-phrases-v1',items:[{question:'Satisfaction',maximum:'very pleased'}]});
assert.equal(exampleBundle[0].index,0);assert.equal(mergePhrases(exampleBundle),1);
assert.ok(qLocal.localCheck.maximum.includes('very pleased'));
const priorConfig=JSON.stringify(qLocal.localCheck);
assert.throws(()=>mergePhrases(readPhrases({format:'fieldnotes-phrases-v1',items:[{question:'Satisfaction',minimum:'very pleased'}]})));
assert.equal(priorConfig,JSON.stringify(qLocal.localCheck));assert.throws(()=>readPhrases({items:[]}));

S=orig;DB.studies[DB.cur]=S;
const study=clone(S);validateStudy(study);const q={id:'q',label:'Satisfaction',min:1,max:5,low:'Very dissatisfied',high:'Very satisfied'};
const ev=(v,p)=>compareEvidence(q,v,p);
for(const [v,p,want] of [[5,'minimum','contradicts'],[1,'minimum','supports'],[5,'maximum','supports'],[1,'maximum','contradicts'],[3,'maximum','uncertain'],[3,'middle','supports'],[1,'unknown','uncertain']])assert.equal(ev(v,p).verdict,want);
assert.equal(combineEvidence([ev(5,'minimum'),ev(1,'minimum')]).relation,'mixed');
assert.equal(combineEvidence([ev(1,'context')]).relation,'expansive');
assert.equal(combineEvidence([ev(1,'unknown')]).relation,'unclear');
S.qs=[q];S.rows=[5,1,null,9].map((v,i)=>({id:'e'+i,pid:'p'+i,pname:'p'+i,ans:{q:v},text:'Very bad',wave:'W'}));
assert.equal(todoFor('all').length,2);assert.equal(blindInput(q,S.rows[0]),blindInput(q,S.rows[1]));
assert.equal(rd('name@example.org'),'[EMAIL]');
assert.equal(choice,'online');assert.ok(ready());assert.ok(!panelBody().includes('Choose GGUF file'));
const ctrl=new AbortController();let requests=0;
fetch=async(url,params)=>{requests++;assert.equal(url,AI_URL);assert.equal(params.credentials,'omit');assert.ok(!params.body.includes('secret.example'));return {ok:true,json:async()=>({text:'minimum'})}};
await assert.rejects(generate('online','test','private','blind',ctrl.signal,()=>{}),/Confirm/);assert.equal(requests,0);
SC().redact=false;SC().terms='Secret Corp';assert.equal(screenOnline('Secret Corp hello@example.org'),'[REDACTED] [EMAIL]');
approvedRuns.add(ctrl.signal);
await generate('online','test@secret.example','user@secret.example','blind',ctrl.signal,()=>{});assert.equal(requests,1);
ctrl.abort();await assert.rejects(generate('online','test','text','blind',ctrl.signal,()=>{}));assert.equal(requests,1);
choice='default';assert.ok(!ready());assert.ok(panelBody().includes('Qwen3 4B'));assert.ok(panelBody().includes('Qwen3 1.7B'));
await assert.rejects(generate('default','test','text','blind',new AbortController().signal,()=>{}),/Select/);assert.equal(requests,1);
SC().redact=true;choice='quick';attached.quick={};let runs=0;generate=async(t,sys,data,kind)=>{assert.equal(kind,'blind');runs++;return 'minimum'};
await review(todoFor('all'),choice,false);assert.equal(runs,1);assert.equal(S.res.e0.relation,'divergent');assert.equal(S.res.e1.relation,'convergent');
const summary=aggregatePrompt(stats(),'brief',false).join(' ');assert.ok(summary.includes('divergent 1'));assert.ok(!summary.includes('Very bad'));assert.ok(!summary.includes('p0'));
assert.ok(V.dashboard().includes('Overall mix'));assert.ok(aiBlock('e1').includes('Very dissatisfied'));assert.ok(results().includes('Divergent or mixed'));
assert.equal(staleN(),0);q.high='Delighted';assert.equal(staleN(),2);q.high='Very satisfied';
const vk=VK();vk.n=2;drawSample();assert.equal(vk.ids.length,2);
vk.A={e0:'divergent',e1:'convergent'};vk.B={...vk.A};vk.reps=[{map:clone(S.res),model:'Qwen3 4B'}];assert.equal(vstats()[3].k,1);assert.equal(vstats()[5].k,1);
assert.ok(vReport().includes('Qwen3'));assert.ok(auditMd().includes('Blind scale comparison'));assert.ok(V.validation().includes('Latest comparison'));assert.ok(cbMd().includes('Very dissatisfied'));assert.ok(V.privacy().includes('Where AI runs'));
let output;saveFile=async(n,x)=>output=x;await dlCsv();assert.equal(parseTable(output).recs.length,2);await vItems();assert.ok(output.includes('item_evidence'));await pvExport();pvImport(output);assert.equal(S.rows.length,4);assert.equal(S.res.e1.relation,'convergent');
S.analysis='joint';assert.ok(!useBlind());assert.ok(instructions([]).includes('Very satisfied'));
const copy=clone(S);copy.rows[0].ans.q='<img>';assert.throws(()=>validateStudy(copy));
S.rows=[];S.res={};importSetup(parseTable('variable_id,question_wording,min,max,low_anchor,high_anchor,compare,response_type\nA,Timing,0,10,Early,Late,yes,numeric\nB,Age,0,90,Young,Old,no,numeric\nT,Comments,,,,,,text'));
assert.equal(fields().length,1);assert.equal(fields()[0].low,'Early');assert.equal(fields()[0].min,0);assert.equal(S.text.label,'Comments');
console.log('PASS: sentiment, phrase evidence, feedback selection, sample, screen, blind inference isolation, score mapping, exclusions, reuse, charts, validation, kappa, reports, exports, backup roundtrip, joint prompt and setup import')
})()`,
  ctx,
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
