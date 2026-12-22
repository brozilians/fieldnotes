const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const src = ['vendor/sentiment-words.js', 'vendor/language-id.js', 'language.js', 'fieldnotes.js']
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
assert.ok(V.sentiment().includes('Overall sentiment'));assert.ok(localItems().includes('Evidence for'));
const beforeAuto=clone(S);
const mkStudy=(qs,rows)=>{S={id:'verify-auto',qs,rows,res:{},hum:{}};resetLearning()};
const benefit={id:'benefit',label:'Satisfaction',min:1,max:5,low:'Very dissatisfied',high:'Very satisfied'};
const burden={id:'burden',label:'Pressure',min:0,max:10,low:'No pressure',high:'Severe pressure'};
const neutral={id:'time',label:'Daily activity',min:1,max:5};
const checkTone=(text,ans)=>overallCheck({text,ans});
mkStudy([benefit,burden,neutral],[]);
assert.equal(inferDirection(benefit).direction,'positive');assert.equal(inferDirection(burden).direction,'negative');assert.equal(inferDirection(neutral).direction,'none');
assert.equal(inferDirection({...benefit,low:'Strongly agree',high:'Strongly disagree'}).direction,'negative');
assert.equal(inferDirection({...neutral,def:'Higher scores mean more difficulty.'}).direction,'negative');
assert.equal(inferDirection({...neutral,label:'I was not satisfied.'}).direction,'negative');
assert.equal(inferDirection({...benefit,localCheck:{direction:'none'}}).direction,'none');
let c1=checkTone('Everything was absolutely wonderful',{benefit:5,burden:0,time:1});assert.equal(c1.items.length,2);assert.equal(c1.avg,1);assert.equal(c1.verdict,'supports');
assert.equal(checkTone('The service was awful',{benefit:5,burden:0}).verdict,'contradicts');
assert.equal(checkTone('I felt awful',{benefit:1,burden:10}).verdict,'supports');
assert.equal(checkTone('Excellent',{benefit:1,burden:0}).verdict,'uncertain');
assert.equal(checkTone('Good but terrible',{benefit:5}).verdict,'uncertain');
assert.equal(checkTone('I went to the building.',{benefit:5}).verdict,'uncertain');
assert.equal(checkTone('Excellent',{benefit:6,burden:null}).verdict,'excluded');
assert.equal(checkTone('Excellent',{time:5}).verdict,'uncertain');
assert.equal(checkTone('',{benefit:5}).verdict,'excluded');
const mt={id:'ml',text:'Eu gostei muito da experiência e voltaria outra vez.',pid:'Private name',ans:{benefit:5}};
assert.equal(detectedLanguage(mt),'por');assert.equal(overallCheck(mt).verdict,'uncertain');
assert.equal(detectedLanguage({...mt,text:'Le service était excellent et le personnel très aimable.'}),'fra');
assert.equal(detectedLanguage({...mt,text:'This was a great experience and I enjoyed it very much.'}),'eng');
assert.equal(detectedLanguage({...mt,text:'Okay'}),'und');
S.rows=[mt,{...mt,pid:'Another',id:'ml2',text:'I had a wonderful experience here, please email test@example.org'}];
S.res={ml2:{relation:'convergent'}};save();assert.equal(trainingRecords().length,0);
S.languageReviews={ml:'por'};S.itemReviews={ml2:{benefit:'supports'}};save();
const labeled=trainingRecords();assert.equal(labeled.length,2);assert.equal(labeled[1].category_human,null);
assert.equal(labeled[1].items[0].human_relation,'supports');assert.equal(labeled[0].language_human,'por');
assert.ok(!JSON.stringify(labeled).includes('Private name'));assert.ok(!JSON.stringify(labeled).includes('test@example.org'));
assert.ok(reviewedEvidencePanel(mt).includes('Comment language'));
const proto={id:'a',label:'Original ideas',min:1,max:5};
const cases=['a','b','c','d'].map((pid,i)=>({pid,id:'auto'+i,text:'Few novel ideas. Session '+pid,ans:{a:i===2?5:1,burden:7}}));
mkStudy([proto,burden],cases);
const rate=(i,v='convergent')=>{S.hum[cases[i].id]={relation:v};save()};
const patterns=()=>studyLearning().patterns;
S.res.auto0={relation:'convergent'};assert.equal(patterns().length,0);
rate(0);assert.ok(patterns().some(x=>x.status==='Pending'));assert.equal(studyLearning().active,0);
rate(1);assert.ok(studyLearning().active>0);
assert.ok(patterns().every(x=>x.q.id==='a'));assert.equal(languageCheck(proto,cases[2]).verdict,'contradicts');
assert.equal(languageCheck(proto,cases[3]).verdict,'supports');assert.equal(languageCheck(proto,cases[3]).why,'Learned phrase');
assert.notEqual(languageCheck(proto,cases[0]).why,'Learned phrase');
const ruleKey=patterns().find(x=>x.status==='Active').key;
S.disabledPhrases=[ruleKey];save();assert.equal(studyLearning().active,0);S.disabledPhrases=[];save();
S.autoPhrases=false;save();assert.equal(patterns().length,0);S.autoPhrases=true;save();
rate(2);assert.equal(studyLearning().active,0);assert.ok(patterns().some(x=>x.status==='Conflicting'));
rate(2,'mixed');assert.ok(studyLearning().active>0);
S.val={ids:['auto1']};save();assert.equal(studyLearning().active,0);assert.equal(studyLearning().held,1);
S.val={ids:['auto0','auto1'],A:{auto0:'convergent',auto1:'convergent'},B:{auto0:'convergent',auto1:'mixed'},adj:{},learnConsensus:true};save();
assert.equal(studyLearning().active,0);
S.val.adj.auto1='convergent';save();assert.ok(studyLearning().active>0);
assert.equal(languageCheck(proto,cases[3]).why,'Learned phrase');
assert.notEqual(languageCheck(proto,{...cases[3],pid:'a'}).why,'Learned phrase');
assert.notEqual(languageCheck(proto,{...cases[0],pid:'new'}).why,'Learned phrase');
S.val.ids=[];cases[1].pid='a';save();assert.equal(studyLearning().active,0);
cases[1].pid='b';delete S.hum.auto1;save();assert.equal(studyLearning().active,0);
rate(1);S.itemReviews={auto0:{a:'contradicts'}};save();assert.equal(studyLearning().active,0);
S.itemReviews={auto0:{a:'supports'}};rate(0,'mixed');assert.ok(studyLearning().active>0);
S.itemReviews={};rate(0);proto.localCheck={maximum:'few novel ideas'};save();assert.equal(languageCheck(proto,cases[3]).why,'Study phrase');assert.equal(languageCheck(proto,cases[3]).verdict,'contradicts');
const backup=clone(S);mkStudy([benefit],[]);assert.equal(studyLearning().active,0);S=backup;resetLearning();assert.ok(studyLearning().active>0);S=beforeAuto;S.qs=[qLocal];resetLearning();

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
{
 const oldStudy=S,oldChoice=choice,oldView=view;
 S=clone(S);view='mixed';S.analysis='joint';const joint=stamp();
 S.analysis='blind';const blind=stamp();choice='instruct';
 const template=S.rows[0];
 S.rows=Array.from({length:150},(_,i)=>({...template,id:'case'+i,pid:'p'+i}));
 S.res=Object.fromEntries(S.rows.map((r,i)=>[r.id,{...(i<128?joint:blind),relation:'convergent',tier:'instruct',model:identity('instruct'),confidence:'high'}]));
 assert.equal(S.rows.filter(r=>S.res[r.id].pv!==stamp().pv).length,128);
 assert.equal(staleN(),0);assert.equal(compareRows().length,150);
 choice='online';assert.equal(staleN(),0);S.analysis='joint';assert.equal(staleN(),0);
 CBK().gen+=' test only';assert.equal(changedRows().length,128);assert.ok(staleNote().includes('128 saved labels'));
 assert.ok(staleNote().includes('Review instructions changed'));
 const first=S.res.case0;
 S.res.case0=withComparison(first,{...blind,model:'Second model',relation:'divergent',confidence:'high'});
 assert.equal(S.res.case0.relation,'convergent');assert.equal(S.res.case0.alternatives[0].relation,'divergent');
 assert.ok(aiBlock('case0').includes('Use in Results'));assert.ok(comparePanel().includes('1 of 150'));
 assert.ok(V.entries().includes('questionHead'));assert.ok(V.participants().includes('View entries'));
 assert.ok(!methodSettings().includes('Sentiment'));assert.ok(modelPicker().includes('mDeBERTa'));
 const guide=coderGuidance(S.rows[0]);assert.ok(guide.includes('Second model'));assert.ok(!guide.includes('Use in Results'));assert.ok(!guide.includes('onclick'));
 assert.ok(responsePanel(S.rows[0]).includes('reviewScores'));assert.ok(!responsePanel(S.rows[0]).includes('Comment tone'));
 assert.ok(responsePanel(S.rows[0],true).includes('Comment tone'));
 const c=VK();c.ids=[];c.A={};c.B={};const browser=coderBrowserState();
 assert.ok(coderHome().includes('150 of 150 entries'));assert.ok(!coderRowList().includes('convergent'));
 browser.person='p149';assert.ok(coderRowList().includes('1 of 150 entries'));assert.ok(coderRowList().includes('openCoderRow(149)'));
 browser.person='';extendCoderSet([S.rows[149]]);assert.deepEqual(c.ids,['case149']);
 c.A.case149='convergent';browser.filter='done';assert.ok(coderRowList().includes('1 of 150 entries'));
 browser.role='B';assert.ok(coderRowList().includes('0 of 150 entries'));
 extendCoderSet(S.rows);assert.equal(c.ids.length,150);assert.equal(c.ids[0],'case149');assert.equal(c.A.case149,'convergent');
 assert.ok(sampleDescription(c).includes('150 manually included'));
 const priorQuery=document.querySelector,ui={'#dlg':{open:true},'#coderAI':{hidden:true}};
 document.querySelector=k=>ui[k]||=( {setAttribute(){}} );
 coderStep('B',0);assert.ok(ui['#dlg'].innerHTML.includes('Show AI guidance'));assert.ok(!ui['#dlg'].innerHTML.includes('Qwen3'));
 ui['#showCoderAI'].onclick({currentTarget:ui['#showCoderAI']});
 assert.ok(ui['#coderAI'].innerHTML.includes('Qwen3'));assert.ok(!c.B.case149);assert.equal(c.A.case149,'convergent');
 ui['#coderSkip'].onclick();assert.ok(ui['#dlg'].innerHTML.includes('id="coderAI" hidden'));assert.ok(!ui['#dlg'].innerHTML.includes('Second model'));
 document.querySelector=priorQuery;
 assert.equal(c.aiViews.B.case149,true);assert.ok(!c.aiViews.A.case149);
 assert.ok(vReport().includes('1 for Coder B'));c.n=5;drawSample();assert.ok(!c.aiViews);const original=c.ids.slice();c.B[original[0]]='mixed';
 extendCoderSet([S.rows.find(r=>!original.includes(r.id))]);assert.deepEqual(c.ids.slice(0,5),original);assert.equal(c.B[original[0]],'mixed');
 assert.ok(sampleDescription(c).includes('5 initially sampled'));assert.ok(sampleDescription(c).includes('1 manually included'));
 console.log('PASS: full coder list, role privacy, participant filter and sample expansion');
 S=oldStudy;choice=oldChoice;view=oldView;
 console.log('PASS: 150-entry mixed-method study, 128 prior-method labels, real instruction edits, side-by-side preservation');
}
const vk=VK();vk.n=2;drawSample();assert.equal(vk.ids.length,2);
vk.A={e0:'divergent',e1:'convergent'};vk.B={...vk.A};vk.reps=[{map:clone(S.res),model:'Qwen3 4B'}];assert.equal(vstats()[3].k,1);assert.equal(vstats()[5].k,1);
assert.ok(vReport().includes('Qwen3'));assert.ok(auditMd().includes('Blind scale comparison'));assert.ok(V.validation().includes('Latest comparison'));assert.ok(cbMd().includes('Very dissatisfied'));assert.ok(V.privacy().includes('Where AI runs'));
let output;saveFile=async(n,x)=>output=x;await dlCsv();assert.equal(parseTable(output).recs.length,2);await vItems();assert.ok(output.includes('item_evidence'));await pvExport();pvImport(output);assert.equal(S.rows.length,4);assert.equal(S.res.e1.relation,'convergent');
S.analysis='joint';assert.ok(!useBlind());assert.ok(instructions([]).includes('Very satisfied'));
const copy=clone(S);copy.rows[0].ans.q='<img>';assert.throws(()=>validateStudy(copy));
S.rows=[];S.res={};importSetup(parseTable('variable_id,question_wording,min,max,low_anchor,high_anchor,compare,response_type\nA,Timing,0,10,Early,Late,yes,numeric\nB,Age,0,90,Young,Old,no,numeric\nT,Comments,,,,,,text'));
assert.equal(fields().length,1);assert.equal(fields()[0].low,'Early');assert.equal(fields()[0].min,0);assert.equal(S.text.label,'Comments');
console.log('PASS: language identification, training export, automatic study rules, participant holdout, overall tone, sentiment, phrase evidence, feedback selection, sample, screen, blind inference isolation, score mapping, exclusions, reuse, charts, validation, kappa, reports, exports, backup roundtrip, joint prompt and setup import')
})()`,
  ctx,
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
