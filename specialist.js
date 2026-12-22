// Fieldnotes experimental transfer classifier. Only public model assets enter Cache Storage.
const specialistLabels = ['supports', 'unmentioned', 'contradicts', 'uncertain'];
function specialistPair(q, r) {
  const v = r.ans[q.id],
    lo = (q.low || '').trim(),
    hi = (q.high || '').trim();
  if (q.skip || !usable(q, v) || !txt(r) || !lo || !hi || lo === hi) return null;
  const statements = [
    q.lowClaim?.trim() || q.label + ' — ' + lo,
    q.highClaim?.trim() || q.label + ' — ' + hi,
  ];
  const scale = (v - q.min) / (q.max - q.min);
  if (scale > 0.3333333333333333 && scale < 2 / 3) return null;
  if (scale > 0.5) statements.reverse();
  return {
    text: txt(r),
    claims: statements,
    level: Math.abs(scale * 2 - 1),
    pid: r.pid,
    id: r.id,
    qid: q.id,
    label: q.label,
    value: v,
  };
}
function specialistData(study, train) {
  const hold = new Set(study.val?.ids || []),
    people = new Set(),
    texts = new Set();
  for (const r of study.rows)
    if (hold.has(r.id)) {
      people.add(r.pid);
      texts.add(cleanPhrase(txt(r)));
    }
  const pairs = [];
  for (const r of study.rows) {
    if (train && (!study.itemReviews?.[r.id] || people.has(r.pid) || texts.has(cleanPhrase(txt(r)))))
      continue;
    for (const q of study.qs) {
      const y = specialistLabels.indexOf(study.itemReviews?.[r.id]?.[q.id]);
      if (train && y < 0) continue;
      const pair = specialistPair(q, r);
      if (pair)
        pairs.push({
          ...pair,
          y,
          study: study.id,
          held: people.has(r.pid) || texts.has(cleanPhrase(txt(r))),
        });
    }
  }
  return pairs;
}
function specialistFit(rows) {
  return fitClassifier(rows, specialistLabels.length, (r) => [...r.scores, r.level, 1]);
}
function fitClassifier(rows, classes, features) {
  if (rows.length < 12 || new Set(rows.map((r) => r.y)).size < 2 || new Set(rows.map((r) => r.pid)).size < 3)
    return null;
  const weights = Array.from({ length: classes }, () => Array(features(rows[0]).length).fill(0));
  function predict(x) {
    const logits = weights.map((w) => w.reduce((s, v, i) => s + v * x[i], 0));
    const e = logits.map((v) => Math.exp(v - Math.max(...logits)));
    return e.map((v) => v / e.reduce((a, b) => a + b));
  }
  const examples = rows.map((r) => [features(r), r.y]);
  for (let step = 0; step < 80; step++) {
    const g = weights.map((w) => w.map((v) => v * 0.025));
    for (const [x, y] of examples)
      predict(x).forEach((p, k) =>
        x.forEach((v, i) => (g[k][i] += (v * (p - Number(k === y))) / rows.length)),
      );
    weights.forEach((w, k) => w.forEach((v, i) => (w[i] = v - 0.65 * g[k][i])));
  }
  return (r) => predict(features(r));
}
function specialistJudge(r, fit) {
  const [a, n, c, b, m, d] = r.scores;
  const raw = [(a + d) / 2, (n + m) / 2, (b + c) / 2, 0];
  const learned = fit?.(r);
  const p = raw.map((v, i) => (learned ? v * 0.55 + learned[i] * 0.45 : v));
  const [first, second] = [...p].sort((a, b) => b - a);
  // NLI neutral includes both ambiguity and lack of evidence.
  return first < 0.52 ||
    first - second < 0.16 ||
    (a > 0.55 && b > 0.55) ||
    (p[1] === first && (n < 0.7 || m < 0.7))
    ? 'uncertain'
    : specialistLabels[p.indexOf(first)];
}
let specialistWorker = null,
  specialistRun = null,
  specialistReport = null,
  specialistCache = new Map();
function specialistReset() {
  specialistRun?.cancel?.();
  specialistRun = null;
  specialistReport = null;
  specialistWorker?.terminate();
  specialistWorker = null;
  specialistCache.clear();
}
function specialistSources() {
  return Object.values(DB.studies).filter((s) => DB.specialistSources?.includes(s.id));
}
// Whole-response decisions are separate from item-level judgements.
function agreedRows(s) {
  const v = s.val,
    ids = new Set(v?.ids || []);
  return s.rows.filter((r) => ids.has(r.id) && !v.aiViews?.A?.[r.id] && !v.aiViews?.B?.[r.id] && CATN.includes(v.A?.[r.id]) && v.A[r.id] === v.B?.[r.id]);
}
function agreementSources() {
  return Object.values(DB.studies).filter((s) => DB.agreementSources?.includes(s.id));
}
function agreementSelect(i, on) {
  const s = Object.values(DB.studies)[i];
  if (!s) return;
  const ids = new Set(DB.agreementSources || []);
  if (on) ids.add(s.id);
  else ids.delete(s.id);
  DB.agreementSources = [...ids];
  specialistReset();
  save();
  render(true);
  if(view==='specialist')openLearning();
}
function agreementControl(s, i) {
  const n = agreedRows(s).length;
  return `<label class="chk"><input type="checkbox" ${DB.agreementSources?.includes(s.id) ? 'checked' : ''} onchange="agreementSelect(${i},this.checked)" ${specialistRun ? 'disabled' : ''}>${esc(s.name)} · ${n} agreed of ${s.val?.ids?.length || 0} sampled</label>`;
}
function agreementIntro() {
  return `<div class="card" style="margin-top:14px"><h2>Learn from matching reviews</h2><p>Allow this study’s matching decisions to teach the multilingual reviewer. Disagreements and entries where either coder opened AI guidance stay out. Changes apply on the next run.</p>${agreementControl(S, Object.values(DB.studies).indexOf(S))}<button class="btn" onclick="view='specialist';render();openLearning()">See model progress</button></div>`;
}
function groupAgreements(s) {
  const byId = new Map(
    agreedRows(s).map((r) => [
      r.id,
      {
        id: r.id,
        study: s.id,
        pid: r.pid,
        text: cleanPhrase(txt(r)),
        y: CATN.indexOf(s.val.A[r.id]),
        pairs: [],
        tone: !!(s.val.toneViews?.A?.[r.id] || s.val.toneViews?.B?.[r.id]),
      },
    ]),
  );
  for (const p of specialistData(s, false)) byId.get(p.id)?.pairs.push(p);
  return [...byId.values()].filter((r) => r.pairs.length);
}
function entrySignals(pairs) {
  const valid = pairs.filter((p) => p.scores);
  if (!valid.length) return null;
  const vectors = valid.map(({ scores: [a, n, c, b, m, d], level }) => [
    (a + d) / 2,
    (b + c) / 2,
    (n + m) / 2,
    level,
  ]);
  const means = vectors[0].map((_, i) => vectors.reduce((s, v) => s + v[i], 0) / vectors.length);
  const peaks = [0, 1, 2].map((i) => vectors.reduce((s, v) => Math.max(s, v[i]), 0));
  const votes = specialistLabels.map(
    (k) => valid.filter((p) => specialistJudge(p, null) === k).length / valid.length,
  );
  const [yes, , no] = votes;
  const base = yes && no ? 'mixed' : yes ? 'convergent' : no ? 'divergent' : 'unclear';
  return { base, x: [...means, ...peaks, ...votes, Math.min(peaks[0], peaks[1]), 1] };
}
function entryFit(rows) {
  return fitClassifier(rows, CATN.length, (r) => r.signals.x);
}
function entryDecision(signals, fit) {
  if (!fit) return signals.base;
  const p = fit({ signals });
  const best = Math.max(...p),
    runner = [...p].sort((a, b) => b - a)[1];
  return best >= 0.5 && best - runner >= 0.15 ? CATN[p.indexOf(best)] : signals.base;
}
function transferable(pool, target) {
  // An entire target study is withheld. Exclude matching codes and text across sources too.
  const people = new Set(target.map((r) => r.pid)),
    texts = new Set(target.map((r) => r.text));
  return pool.filter(
    (r) => r.study !== target[0].study && !people.has(r.pid) && !texts.has(r.text) && r.signals,
  );
}
function progressPoint(pool, target) {
  const tested = target.filter((r) => r.signals);
  if (!tested.length) return null;
  const train = transferable(pool, target),
    fit = entryFit(train);
  const keys = tested
    .map((r) =>
      JSON.stringify([
        r.id,
        r.pid,
        r.y,
        r.tone,
        r.pairs.map((p) => [p.text, p.claims, p.level, p.value, !!p.scores]),
      ]),
    )
    .sort();
  const point = {
    at: Date.now(),
    version: 1,
    cohort: phash(JSON.stringify(keys)),
    n: tested.length,
    base: 0,
    hits: 0,
    trained: fit ? train.length : 0,
    tone: 0,
  };
  for (const r of tested) {
    const actual = CATN[r.y];
    point.base += Number(r.signals.base === actual);
    point.hits += Number(entryDecision(r.signals, fit) === actual);
    point.tone += Number(r.tone);
  }
  return point;
}
function storeProgress(points) {
  DB.modelProgress ||= {};
  for (const [id, p] of points) {
    const list = (DB.modelProgress[id] ||= []);
    list.push(p);
    if (list.length > 50) list.shift();
  }
}
function previousPoint(history) {
  const now = history.at(-1);
  return history
    .slice(0, -1)
    .reverse()
    .find((p) => p.version === now.version && p.cohort === now.cohort && p.n === now.n);
}
const matchRate = (a, n) => (n ? ((100 * a) / n).toFixed(1) + '%' : '—');
function changePoints(d, n) {
  const x = (100 * d) / n;
  return x === 0 ? 'No change' : (x > 0 ? '+' : '') + x.toFixed(1) + ' pp';
}
function progressPanel() {
  const selected = agreementSources(),
    n = selected.reduce((a, s) => a + agreedRows(s).length, 0);
  const studies = Object.values(DB.studies).filter((s) => DB.modelProgress?.[s.id]?.length);
  const rows = studies
    .map((s) => {
      const log = DB.modelProgress[s.id],
        last = log.at(-1),
        prev = previousPoint(log);
      return `<tr><td>${esc(s.name)}<br><small>${esc(dstr(last.at))}</small></td><td>${last.hits} / ${last.n}<br><b>${matchRate(last.hits, last.n)}</b></td><td>${matchRate(last.base, last.n)}</td><td>${prev ? changePoints(last.hits - prev.hits, last.n) : 'New sample'}</td><td>${last.trained || 'Base only'}</td></tr>`;
    })
    .join('');
  const latest = Math.max(...studies.map((s) => DB.modelProgress[s.id].at(-1).at), 0);
  const checks = studies.map((s) => DB.modelProgress[s.id].at(-1)).filter((p) => p.at === latest);
  const sum = (k) => checks.reduce((a, p) => a + p[k], 0);
  let before = 0,
    after = 0,
    matched = 0;
  for (const s of studies) {
    const history = DB.modelProgress[s.id],
      last = history.at(-1),
      prev = previousPoint(history);
    if (last.at !== latest || !prev) continue;
    before += prev.hits;
    after += last.hits;
    matched += last.n;
  }
  const trend = matched
    ? `<p><b>${changePoints(after - before, matched)}</b> on ${matched} comparable responses · ${matchRate(before, matched)} previously → ${matchRate(after, matched)} now.</p>`
    : '<p>Check again after adding training reviews to compare the same responses over time.</p>';
  return `<section class="card" id="progressPanel" style="margin-top:12px"><h2>Model progress</h2>
 <p>Choose studies once. When both coders agree without opening AI guidance, Fieldnotes uses it on the next multilingual run. Only include studies you can combine.</p>
 ${Object.values(DB.studies).map(agreementControl).join('')}
 <p><b>${n} matching reviews</b> across ${selected.length} selected studies</p>
 <div class="bar"><button class="btn p" onclick="runSpecialist(true,true)" ${specialistRun || !n ? 'disabled' : ''}>Check progress</button>${specialistRun ? '<button class="btn" onclick="specialistReset();render()">Stop</button>' : ''}</div>
 <p role="status" id="progressStatus">${esc(specialistRun?.status || specialistReport?.progressMessage || '')}</p>
 <p class="note">Each study is tested using only other selected studies. For learning, we need 12 usable agreements from at least 3 participant codes and 2 categories after exclusions. One study gives you a baseline. The first check downloads the local model if needed. Full multilingual reviews also update this history.</p>
 ${
   rows
     ? `<h3>Last check · ${matchRate(sum('hits'), sum('n'))} matched the coders</h3>${trend}
 <p>${sum('hits')} of ${sum('n')} eligible agreements across ${checks.length} tested studies. The original reviewer matched ${matchRate(sum('base'), sum('n'))}. ${sum('tone') ? 'Sentiment was shown during ' + sum('tone') + ' of these reviews.' : ''}</p>
 <div class="sc"><table><tr><th>Most recent by study</th><th>Model match</th><th>Original</th><th>Change on same sample</th><th>Training reviews</th></tr>${rows}</table></div>
 <details><summary>Review history</summary>${studies
   .map(
     (s) =>
       `<h3>${esc(s.name)}</h3>${[...DB.modelProgress[s.id]]
         .reverse()
         .map(
           (p) =>
             `<div class="historyLine"><span>${esc(dstr(p.at))}</span><progress max="${p.n}" value="${p.hits}"></progress><span>${matchRate(p.hits, p.n)} · ${p.hits}/${p.n} · ${p.trained} training reviews</span></div>`,
         )
         .join('')}`,
   )
   .join('')}</details>`
     : '<p>Run your first check to start a history. Check again as more reviews come in.</p>'
 }
 <details><summary>How to read these numbers</summary><p>These are exact matches with agreed whole-response categories. We skip entries without usable scale evidence. The original reviewer combines the individual answer checks before learning. Change is measured in percentage points (pp) against the last check with the same responses, scores, claims and agreed labels. New samples start a separate comparison. Small samples and repeated checks can be misleading. A high match rate on agreed responses does not establish accuracy on disagreements or new populations.</p><p>Matching participant codes and repeated comments are excluded across studies. Reusing the same participant codes for different people can reduce training coverage. History stays in this browser and retains up to 50 checks per study. Previous results remain visible when a study is deselected.</p></details></section>`;
}
function entryTable(report) {
  if (!report?.entries?.length || specialistRun) return '';
  return `<div class="card sc"><h2>Whole-response suggestions</h2><p class="note">These use the categories from Coder review. Individual answers are reviewed separately below.</p><table><tr><th>Entry</th><th>Original</th><th>With learning</th><th>Training reviews</th></tr>${report.entries.map((r, i) => `<tr><td><button class="btn" onclick="openEntry(specialistReport.entries[${i}].id)">${esc(r.pid)} · ${esc(r.wave)}</button></td><td>${esc(REL[r.base])}</td><td>${esc(REL[r.prediction])}</td><td>${r.trained || 'Base only'}</td></tr>`).join('')}</table></div>`;
}
async function scoreAgreementPool(check, score, status) {
  const sources = agreementSources(),
    groups = sources.map(groupAgreements),
    pool = groups.flat();
  const total = pool.reduce((a, r) => a + r.pairs.length, 0);
  let completed = 0;
  if (check || pool.length >= 12) {
    for (const r of pool) {
      for (const pair of r.pairs) {
        status('Reading agreed answers · ' + ++completed + ' of ' + total);
        await score(pair);
      }
      r.signals = entrySignals(r.pairs);
    }
  }
  return { groups, pool, sources };
}
function finishCheck({ groups, pool, sources }, report) {
  const at = Date.now(),
    points = [];
  for (const group of groups) {
    const p = progressPoint(pool, group);
    if (p) points.push([group[0].study, { ...p, at }]);
  }
  const tested = points.reduce((a, [, p]) => a + p.n, 0);
  const skipped = sources.reduce((a, s) => a + agreedRows(s).length, 0) - tested;
  report.progressMessage = tested
    ? 'Checked ' + tested + ' responses. ' + skipped + ' skipped without usable evidence.'
    : 'No eligible agreements. Check your scale endpoints, scores and comment lengths.';
  report.status = report.progressMessage;
  if (points.length) {
    storeProgress(points);
    report.persist = true;
  }
}
function suggestEntries({ groups, pool }, targets, report) {
  const grouped = new Map();
  for (const pair of targets) {
    if (!grouped.has(pair.id)) grouped.set(pair.id, []);
    grouped.get(pair.id).push(pair);
  }
  report.entries = [];
  const wholeFits = new Map();
  const current = groups.find((g) => g[0]?.study === S.id) || [];
  const heldTraining = current.length
    ? transferable(pool, current)
    : pool.filter((r) => r.study !== S.id && r.signals);
  for (const [id, pairs] of grouped) {
    const signals = entrySignals(pairs);
    if (!signals) continue;
    const { pid, text, held } = pairs[0];
    const filtered = held ? heldTraining : pool;
    const examples = filtered.filter((r) => r.signals && r.pid !== pid && r.text !== cleanPhrase(text));
    const key = JSON.stringify(examples.map((r) => [r.study, r.id]));
    if (!wholeFits.has(key)) wholeFits.set(key, entryFit(examples));
    const fit = wholeFits.get(key);
    report.entries.push({
      id,
      pid,
      wave: S.rows.find((r) => r.id === id)?.wave || '',
      base: signals.base,
      prediction: entryDecision(signals, fit),
      trained: fit ? examples.length : 0,
    });
  }
}

function openLearning(){
 const panel=$('#learningPanel');if(panel){panel.open=true;panel.scrollIntoView();}
}
function saveSpecialistLabels(report){
 const at=Date.now(),model='Fieldnotes · mDeBERTa',method='Multilingual scale comparison';
 const pv=specialistStamp();
 const byEntry=new Map();
 for(const r of report.rows){
 if(!byEntry.has(r.id))byEntry.set(r.id,[]);
 byEntry.get(r.id).push({question:r.label,score:r.value,band:(r.value-S.qs.find(q=>q.id===r.qid).min)/(S.qs.find(q=>q.id===r.qid).max-S.qs.find(q=>q.id===r.qid).min)<.5?'minimum':'maximum',meaning:r.claims[0],verdict:r.result});
 }
 for(const r of report.entries){
 const a={model,tier:'specialist',method,pv,at,relation:r.prediction,evidence:byEntry.get(r.id),why:r.trained?'Whole-response classifier fitted with '+r.trained+' matching coder reviews.':'Original whole-response rule. No coder training used.',examples:[],screened:false};
 S.res[r.id]=withComparison(S.res[r.id],a);
 }
 if(report.entries.length){
 logRun({at,kind:'review',tier:'specialist',model,method,pv,rows:report.entries.length,ok:report.entries.length,reqs:0,batch:1,ex:0,redact:false});
 delete S.sum;report.persist=true;
 }
}
function specialistView() {
  if (chk()) return chk();
  const rows = specialistData(S, false),
    eligible = new Set(rows.map((r) => r.id));
  const report = specialistReport?.study === S ? specialistReport : null;
  const busy = !!specialistRun;
  return `<h1>Mixed methods</h1><p class="sub">Compare questionnaire scores with participant comments.</p>
 <section class="card"><div class="modelTop"><h2>Choose your AI</h2><button class="btn" data-info>How it works</button></div>${modelPicker()}<p class="aiNotice">Fieldnotes checks individual answers locally with mDeBERTa. Choose this for multilingual comments or to learn from coder agreement. It uses scale meanings instead of your codebook.</p></section>
 <div class="card"><div class="modelTop"><h2>Compare each answer with the comment</h2><button class="btn" onclick="openLearning()">Model progress</button></div>
 <p>mDeBERTa checks both ends of each scale. The first run downloads about 366 MB of public files from Hugging Face and this site. Studies stay in this browser.</p>
 <p class="note">Ready to check ${rows.length} answer${rows.length === 1 ? '' : 's'} across ${eligible.size} ${eligible.size === 1 ? 'entry' : 'entries'}. Middle scores, missing comments and questions without two distinct scale anchors are skipped. A neutral reading may mean ambiguity. Check suggestions before using them.</p>
 <details><summary>Review scale statements</summary><p>Use complete sentences in the language of your comments. Describe what each endpoint means, including reverse-coded items. Set missing anchors in Study setup.</p>
 ${fields()
   .map(
     (q, i) =>
       `<h3>${esc(q.label)}</h3>${['low', 'high'].map((k) => `<label class="directionField">${k === 'low' ? q.min : q.max} · ${esc(q[k] || 'Missing anchor')}<input data-claim="${i}" data-end="${k}" value="${esc(q[k + 'Claim'] || '')}" placeholder="${esc(q.label + ' — ' + (q[k] || ''))}" maxlength="500"></label>`).join('')}`,
   )
   .join('')}<button class="btn" onclick="saveClaims()">Save statements</button></details></div>
 <div class="card" style="margin-top:12px"><details><summary>Optional · Learn from individual answers</summary><p class="note">Select studies for question-level learning. Whole-response learning is separate under Model progress. You can start with none and mark individual answers below. New decisions apply the next time you run a review.</p>
 <details><summary>When does learning start?</summary><p>Each run uses your individual answer reviews once there are 12 eligible examples from 3 participant codes covering at least 2 decisions. Until then, the original model makes suggestions. We exclude reserved validation participants and matching comments within each source, plus the current participant code and identical comments across studies. Only combine studies you have permission to reuse.</p></details>
 ${Object.values(DB.studies)
   .map(
     (s, i) =>
       `<label class="chk"><input type="checkbox" data-source="${i}" ${specialistSources().includes(s) ? 'checked' : ''} onchange="saveSources()">${esc(s.name)} · ${specialistData(s, true).length} eligible reviews</label>`,
   )
   .join('')}
 </details><p class="note">A first-entry preview is temporary. A full review adds new labels to Results and keeps existing labels alongside the new judgments.</p>
 <div class="bar"><button class="btn p" onclick="runSpecialist(false)" ${busy || !rows.length ? 'disabled' : ''}>Preview first entry</button><button class="btn" onclick="runSpecialist(true)" ${busy || !rows.length ? 'disabled' : ''}>Run Fieldnotes</button>
 ${busy?'<button class="btn" onclick="specialistReset();render()">Stop</button>':'<details><summary>Manage download</summary><button class="btn" onclick="specialistReset();render()">Unload model</button><button class="btn" onclick="removeSpecialist()">Remove download</button></details>'}</div>
 <p role="status" id="specialistStatus">${esc(specialistRun?.status || report?.status || 'Ready')}</p></div>
 ${staleNote()}
 ${comparePanel()}
 ${report?.preview?entryTable(report):''}
 ${
   report && !busy && report.rows.length
     ? `<div class="card sc"><h2>Answer evidence</h2><table><tr><th>Entry</th><th>Answer</th><th>Suggestion</th><th>Method</th><th>Your review</th></tr>${report.rows
         .map(
           (r, i) =>
             `<tr><td><button class="btn" onclick="openEntry(specialistReport.rows[${i}].id)">Review · ${esc(r.pid)} · ${esc(S.rows.find((x) => x.id === r.id)?.wave || '')}</button></td><td>${esc(r.label)} · ${r.value}<details><summary>Evidence</summary>${esc(r.text)}<p>Scored end · ${esc(r.claims[0])}</p>Opposite end · ${esc(r.claims[1])}</details></td><td>${esc(r.result)}</td><td>${esc(r.method)}</td><td><select aria-label="Your review of ${esc(r.label)}" onchange="specialistTeach(${i},this.value)"><option value="">Not reviewed</option>${Object.entries(
               itemVerdicts,
             )
               .map(
                 ([v, t]) =>
                   `<option value="${v}" ${S.itemReviews?.[r.id]?.[r.qid] === v ? 'selected' : ''}>${t}</option>`,
               )
               .join('')}</select></td></tr>`,
         )
         .join('')}</table></div>`
     : ''
 }<details class="card" id="learningPanel"><summary>Model progress &amp; coder learning</summary>${progressPanel()}</details>`;
}
function specialistTeach(i, value) {
  const r = specialistReport.rows[i];
  if (!r || specialistReport.study !== S || specialistRun) return;
  S.itemReviews ||= {};
  S.itemReviews[r.id] ||= {};
  if (Object.hasOwn(itemVerdicts, value)) S.itemReviews[r.id][r.qid] = value;
  else delete S.itemReviews[r.id][r.qid];
  save();
  specialistReport.status = 'Review recorded. Run again to update suggestions from selected studies.';
  render(true);
}
function saveSources() {
  DB.specialistSources = Array.from(
    document.querySelectorAll('[data-source]:checked'),
    (el) => Object.values(DB.studies)[+el.dataset.source].id,
  );
  specialistReset();
  save();
  render(true);
  const el=document.querySelector('[data-source]');if(el)el.closest('details').open=true;
}
function saveClaims() {
  for (const el of document.querySelectorAll('[data-claim]'))
    fields()[+el.dataset.claim][el.dataset.end + 'Claim'] = el.value.trim();
  specialistReset();
  save();
  render(true);
}
async function removeSpecialist() {
  specialistReset();
  await caches.delete('fieldnotes-nli-v1');
  render();
  toast('Model and vocabulary removed.');
}
async function runSpecialist(all, check = false, ids=null) {
  if (specialistRun||ctl) return;
  const selectedIds=ids?new Set(ids):null;
  const data = specialistData(S, false).filter(r=>!selectedIds||selectedIds.has(r.id));
  if(!check&&!data.length)return toast("No eligible scores. Check the scale meanings and score ranges.");
  const targets = check ? [] : all ? data : data.filter((r) => r.id === data[0]?.id);
  const training = specialistSources().flatMap((s) => specialistData(s, true));
  const job = (specialistRun = { status: 'Preparing model…' });
  const report =
    check && specialistReport?.study === S
      ? specialistReport
      : (specialistReport = { study: S, rows: [], status: '' });
  if(!check)report.preview=!all;
  report.persist = false;
  report.progressMessage = '';

  render(true);
  if (check) openLearning();
  function status(msg) {
    job.status = msg;
    const el = $('#specialistStatus');
    if (el) el.textContent = msg;
    const note = $('#progressStatus');
    if (note) note.textContent = msg;
  }
  async function score(r) {
    if (specialistRun !== job) throw Error('Stopped');
    const key = JSON.stringify([r.text, r.claims]);
    if (!specialistCache.has(key)) {
      const scores = await new Promise((resolve, reject) => {
        const worker = (specialistWorker ||= new Worker('./nli-worker.mjs', { type: 'module' }));
        job.cancel = () => reject(Error('Stopped'));
        worker.onerror = (e) => reject(Error(e.message || 'Worker failed to load'));
        worker.onmessage = ({ data }) =>
          data.status ? status(data.status) : data.error ? reject(Error(data.error)) : resolve(data.scores);
        worker.postMessage({ text: r.text, claims: r.claims });
      });
      specialistCache.set(key, scores);
    }
    r.scores = specialistCache.get(key);
  }
  try {
    const fits = new Map();
    let count = 0;
    for (const r of targets) {
      status('Reviewing answer ' + ++count + ' of ' + targets.length);
      await score(r);
      const key = JSON.stringify([
        r.pid,
        training.some((e) => cleanPhrase(e.text) === cleanPhrase(r.text)) ? cleanPhrase(r.text) : '',
      ]);
      if (!fits.has(key)) {
        const examples = training.filter(
          (e) => e.pid !== r.pid && cleanPhrase(e.text) !== cleanPhrase(r.text),
        );
        if (examples.length >= 12)
          for (const [i, e] of examples.entries()) {
            status('Preparing review ' + (i + 1) + ' of ' + examples.length + ' for local learning…');
            await score(e);
          }
        const used = examples.filter((e) => e.scores);
        fits.set(key, { fit: specialistFit(used), n: used.length });
      }
      const { fit, n } = fits.get(key);
      report.rows.push({
        ...r,
        result: r.scores ? itemVerdicts[specialistJudge(r, fit)] : 'Skipped · over 512 tokens',
        method: !r.scores ? '—' : fit ? 'Adapted · ' + n + ' reviews' : 'Base model',
      });
    }
    const pool = await scoreAgreementPool(check || all, score, status);
    if (specialistRun !== job) return;
    if (check) {
      finishCheck(pool, report);
      return;
    }
    suggestEntries(pool, targets, report);
    if(all)saveSpecialistLabels(report);
    if (all && !ids && pool.sources.length) finishCheck(pool, report);
    report.status =
      'Finished · ' +
      report.rows.length +
      (report.rows.length === 1 ? ' answer' : ' answers') +
      ' checked. '+(all?report.entries.length+' judgments saved. Existing labels are kept for comparison.':'Preview only. No labels saved.');
  } catch (e) {
    if (specialistRun === job) {
      report.status =
        'Could not finish. ' + e.message + ' Check your connection and available memory, then retry.';
      report.progressMessage = report.status;
      specialistWorker?.terminate();
      specialistWorker = null;
    }
  } finally {
    if (specialistRun === job) {
      specialistRun = null;
      if (report.persist) save();
      if (view === 'specialist') {
        render(true);
        if (check) openLearning();else if(ids)refreshComparison(true);
      }
    }
  }
}
