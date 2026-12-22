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
  // Regularized multinomial logistic regression over both NLI triples and distance from midpoint.
  if (rows.length < 12 || new Set(rows.map((r) => r.y)).size < 2 || new Set(rows.map((r) => r.pid)).size < 3)
    return null;
  const weights = specialistLabels.map(() => Array(8).fill(0));
  const features = (r) => [...r.scores, r.level, 1];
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
function specialistView() {
  if (chk()) return chk();
  const rows = specialistData(S, false),
    eligible = new Set(rows.map((r) => r.id));
  const report = specialistReport?.study === S ? specialistReport : null;
  const busy = !!specialistRun;
  return `<header class="pageHead"><div><div class="eyebrow">On this device · Experimental</div><h1>Multilingual review</h1></div><button class="btn" onclick="view='mixed';render()">Online AI &amp; Qwen</button></header>
 <div class="card"><h2>Compare each answer with the comment</h2>
 <p>mDeBERTa checks both ends of each scale. The first run downloads about 366 MB of public files from Hugging Face and this site. Studies stay in this browser.</p>
 <p class="note">Ready to check ${rows.length} answer${rows.length === 1 ? '' : 's'} across ${eligible.size} ${eligible.size === 1 ? 'entry' : 'entries'}. Middle scores, missing comments and questions without two distinct scale anchors are skipped. A neutral reading may mean ambiguity. Check suggestions before using them.</p>
 <details><summary>Review scale statements</summary><p>Use complete sentences in the language of your comments. Describe what each endpoint means, including reverse-coded items. Set missing anchors in Study setup.</p>
 ${fields()
   .map(
     (q, i) =>
       `<h3>${esc(q.label)}</h3>${['low', 'high'].map((k) => `<label class="directionField">${k === 'low' ? q.min : q.max} · ${esc(q[k] || 'Missing anchor')}<input data-claim="${i}" data-end="${k}" value="${esc(q[k + 'Claim'] || '')}" placeholder="${esc(q.label + ' — ' + (q[k] || ''))}" maxlength="500"></label>`).join('')}`,
   )
   .join('')}<button class="btn" onclick="saveClaims()">Save statements</button></details></div>
 <div class="card" style="margin-top:12px"><h2>Learn from my reviews</h2><p class="note">Choose which studies can teach Fieldnotes. You can start with none and mark individual answers below. New decisions apply the next time you run a review.</p>
 <details><summary>When does learning start?</summary><p>Each run uses your individual answer reviews once there are 12 eligible examples from 3 participant codes covering at least 2 decisions. Until then, the original model makes suggestions. We exclude reserved validation participants and matching comments within each source, plus the current participant code and identical comments across studies. Only combine studies you have permission to reuse.</p></details>
 ${Object.values(DB.studies)
   .map(
     (s, i) =>
       `<label class="chk"><input type="checkbox" data-source="${i}" ${specialistSources().includes(s) ? 'checked' : ''} onchange="saveSources()">${esc(s.name)} · ${specialistData(s, true).length} eligible reviews</label>`,
   )
   .join('')}
 <p class="note">Suggestions are temporary. Your decisions save automatically unless you’re in session-only mode.</p>
 <div class="bar"><button class="btn p" onclick="runSpecialist(false)" ${busy || !rows.length ? 'disabled' : ''}>Review first entry</button><button class="btn" onclick="runSpecialist(true)" ${busy || !rows.length ? 'disabled' : ''}>Review all eligible answers</button>
 <button class="btn" onclick="specialistReset();render()">${busy ? 'Stop' : 'Unload model'}</button><button class="btn" onclick="removeSpecialist()">Remove download</button></div>
 <p role="status" id="specialistStatus">${esc(specialistRun?.status || report?.status || 'Ready')}</p></div>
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
 }`;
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
async function runSpecialist(all) {
  if (specialistRun) return;
  const data = specialistData(S, false);
  const targets = all ? data : data.filter((r) => r.id === data[0]?.id);
  const training = specialistSources().flatMap((s) => specialistData(s, true));
  const job = (specialistRun = { status: 'Preparing model…' });
  const report = (specialistReport = { study: S, rows: [], status: '' });
  render(true);
  function status(msg) {
    job.status = msg;
    const el = $('#specialistStatus');
    if (el) el.textContent = msg;
  }
  async function score(r) {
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
    report.status =
      'Finished · ' +
      report.rows.length +
      (report.rows.length === 1 ? ' answer' : ' answers') +
      ' checked. Suggestions are separate from AI and human labels.';
  } catch (e) {
    if (specialistRun === job) {
      report.status =
        'Could not finish. ' + e.message + ' Check your connection and available memory, then retry.';
      specialistWorker?.terminate();
      specialistWorker = null;
    }
  } finally {
    if (specialistRun === job) {
      specialistRun = null;
      if (view === 'specialist') render(true);
    }
  }
}
