// Fieldnotes local review v1. English word weights come from the VADER dictionary.
// The phrase, negation, topic, abstention and scale rules below are Fieldnotes-specific.
const localVersion = 'Fieldnotes local 1 · VADER lexicon 44fc044';
const wordList = (text) =>
  String(text)
    .toLowerCase()
    .replaceAll('’', "'")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) || [];
const cleanPhrase = (s) => wordList(s).join(' ');
const terms = (s) => [
  ...new Set(
    String(s || '')
      .split(/[\n,;]+/)
      .map(cleanPhrase)
      .filter(Boolean),
  ),
];
const hasPhrase = (s, p) => (' ' + s + ' ').includes(' ' + p + ' ');
const settingsFor = (q) => q.localCheck || {};
const negation = (w) =>
  /^(not|no|never|neither|nor|without|hardly|barely|seldom|rarely|few|little|cannot|nothing|lack|lacks|lacked|\w+n't)$/.test(
    w,
  );
function languageCheck(q, r) {
  const cfg = settingsFor(q),
    value = r.ans[q.id],
    topics = terms(cfg.topics);
  const fragments = txt(r)
    .split(/[.!?;:,\n]+|\b(?:but|although|however|yet|whereas)\b/i)
    .map(cleanPhrase)
    .filter(Boolean);
  const cues = [],
    hits = [];
  const rules = ['minimum', 'middle', 'maximum'].flatMap((band) =>
    terms(cfg[band]).map((p) => ({ p, band })),
  );
  for (const fragment of fragments) {
    const words = fragment.split(' ');
    for (const { p, band } of rules) {
      if (!hasPhrase(fragment, p)) continue;
      const size = p.split(' ').length;
      for (let i = 0; i <= words.length - size; i++) {
        if (words.slice(i, i + size).join(' ') !== p) continue;
        // A more specific phrase such as "not satisfied" overrides "satisfied".
        const nested = rules.some(
          (x) =>
            x.p.length > p.length &&
            hasPhrase(x.p, p) &&
            hasPhrase(fragment, x.p) &&
            x.p
              .split(' ')
              .some(
                (_, j) =>
                  i >= j &&
                  j + size <= x.p.split(' ').length &&
                  words.slice(i - j, i - j + x.p.split(' ').length).join(' ') === x.p,
              ),
        );
        if (!nested)
          cues.push({ p, band: words.slice(Math.max(0, i - 3), i).some(negation) ? 'conflicting' : band });
      }
    }
    if (!topics.some((t) => hasPhrase(fragment, t)) && cfg.scope !== 'whole') continue;
    for (const [i, w] of words.entries()) {
      if (negation(w) || !Object.hasOwn(SENTIMENT_WORDS, w)) continue;
      let v = SENTIMENT_WORDS[w];
      const prev = words.slice(Math.max(0, i - 3), i);
      const n = prev.filter(negation).length;
      if (n % 2) v *= -0.74;
      if (/^(very|really|extremely|so|highly)$/.test(prev.at(-1))) v *= 1.25;
      if (/^(somewhat|slightly|rather|partly)$/.test(prev.at(-1))) v *= 0.65;
      hits.push({ word: (n ? prev.join(' ') + ' ' : '') + w, v });
    }
  }
  const total = hits.reduce((s, x) => s + x.v, 0);
  const score = hits.length ? Number((total / Math.sqrt(total * total + 15)).toFixed(3)) : null;
  const mixed = hits.some((x) => x.v >= 0.8) && hits.some((x) => x.v <= -0.8);
  const tone =
    score === null
      ? 'No signal'
      : mixed
        ? 'Mixed'
        : Math.abs(score) < 0.2
          ? 'Weak'
          : score > 0
            ? 'Positive'
            : 'Negative';
  const bands = [...new Set(cues.map((c) => c.band))];
  const direct = bands.length > 0;
  let pred = direct ? (bands.length === 1 ? bands[0] : 'conflicting') : 'unknown';
  const oriented = ['positive', 'negative'].includes(cfg.direction);
  if (!direct && oriented && ['Positive', 'Negative'].includes(tone))
    pred = tone.toLowerCase() === cfg.direction ? 'maximum' : 'minimum';
  const valid = usable(q, value),
    band = valid ? compareEvidence(q, value, pred).band : 'missing';
  let verdict = valid && txt(r) ? compareEvidence(q, value, pred).verdict : 'excluded';
  const why = !txt(r)
    ? 'Missing comment'
    : !valid
      ? 'Missing or out-of-range score'
      : direct
        ? pred === 'conflicting'
          ? 'Conflicting or negated phrases'
          : 'Study phrase'
        : !oriented
          ? 'No sentiment direction'
          : tone === 'No signal'
            ? 'No relevant sentiment'
            : tone === 'Mixed'
              ? 'Opposing signals'
              : tone === 'Weak'
                ? 'Weak signal'
                : 'Sentiment';
  return {
    r,
    q,
    value,
    band,
    tone,
    score,
    pred,
    verdict,
    why,
    words: (direct ? cues.map((c) => c.p) : hits.map((h) => h.word)).join(' · '),
  };
}
const localLabel = {
  supports: 'Match',
  contradicts: 'Mismatch',
  uncertain: 'Inconclusive',
  excluded: 'Excluded',
};
const bandLabel = {
  minimum: 'Low',
  middle: 'Middle',
  maximum: 'High',
  unknown: 'Unknown',
  conflicting: 'Ambiguous',
  missing: 'Missing',
};
const localClass = {
  supports: 'convergent',
  contradicts: 'divergent',
  uncertain: 'unclear',
  excluded: 'unclear',
};
const configured = (q) =>
  ['minimum', 'maximum', 'middle'].some((k) => terms(settingsFor(q)[k]).length) ||
  ['positive', 'negative'].includes(settingsFor(q).direction);
function localOverview(r) {
  const checks = fields()
    .filter(configured)
    .map((q) => languageCheck(q, r));
  if (!checks.length) return '';
  const count = (v) => checks.filter((x) => x.verdict === v).length;
  const relation = combineEvidence(checks.filter((x) => x.verdict !== 'excluded')).relation;
  return `<details class="localEvidence" open><summary>Local evidence · ${REL[relation]} · ${checks.length}/${fields().length} questions configured · ${count('supports')} match · ${count('contradicts')} mismatch · ${count('uncertain')} inconclusive · ${count('excluded')} excluded</summary><div class="sc"><table><tr><th>Question</th><th>Text suggests</th><th>Evidence</th><th>Check</th></tr>${checks.map((x) => `<tr><td>${esc(qn(x.q))}</td><td>${bandLabel[x.pred]}</td><td>${esc(x.words || x.why)}</td><td>${localLabel[x.verdict]}</td></tr>`).join('')}</table></div></details>`;
}
let localIndex = 0,
  localFilter = 'all',
  localPage = 0,
  localStudy = '';
function localView() {
  if (chk()) return chk();
  const questions = fields();
  if (!questions.length)
    return '<h1>Sentiment &amp; phrases</h1><p>Include a scored question in Study setup first.</p>';
  if (localStudy !== S.id) {
    localIndex = 0;
    localFilter = 'all';
    localPage = 0;
    localStudy = S.id;
  }
  if (!questions[localIndex]) localIndex = 0;
  const q = questions[localIndex],
    c = settingsFor(q);
  const opt = (key, label, yes) => `<option value="${key}" ${yes ? 'selected' : ''}>${esc(label)}</option>`;
  const field = (k, title, hint) =>
    `<label>${title}<textarea rows="2" maxlength="1600" data-local-field="${k}" placeholder="${hint}">${esc(c[k] || '')}</textarea></label>`;
  return `<header class="pageHead"><div><div class="eyebrow">On this device · No model needed</div><h1>Sentiment &amp; phrases</h1></div><button class="btn" id="localInfo">How it works</button></header>
  <p class="sub">Compare one question at a time. Use sentiment for opinions and study phrases for behaviours or frequency. These checks stay separate from AI and researcher labels.</p>
  <div class="bar"><button class="btn" id="rulesIn">Import phrases</button><button class="btn" id="rulesOut">Export phrases</button><input id="rulesFile" type="file" accept=".json,application/json" hidden></div>
  <section class="card"><label class="localQuestion">Question<select id="localQuestion">${questions.map((v, i) => opt(i, qn(v), i === localIndex)).join('')}</select></label>
  <p><b>${esc(q.label)}</b> · ${q.min} ${esc(q.low || '')} → ${q.max} ${esc(q.high || '')}</p>
  <div class="localForm"><label>When scores are high<select data-local-field="direction">${opt('none', 'Use study phrases only', !c.direction || c.direction === 'none')}${opt('positive', 'Expect positive sentiment', c.direction === 'positive')}${opt('negative', 'Expect negative sentiment', c.direction === 'negative')}</select></label>
  <label>English sentiment scope<select data-local-field="scope">${opt('topics', 'Only clauses with topic words', c.scope !== 'whole')}${opt('whole', 'Whole comment about this question', c.scope === 'whole')}</select></label></div>
  <label class="localQuestion">Topic words or phrases, separated by commas<input data-local-field="topics" maxlength="1600" value="${esc(c.topics || '')}" placeholder="For example, workload, deadlines, pressure"></label>
  <details ${c.direction === 'none' || !c.direction ? 'open' : ''}><summary>Study phrases for low, middle and high scores</summary>
  <p class="note">Enter one phrase per line or separate with commas. Use wording that clearly indicates the level of this item. Direct phrases take priority over sentiment. Avoid names and identifying details.</p>
  <div class="localForm three">${field('minimum', 'Low score', 'e.g. gave up')}${field('middle', 'Middle score', 'e.g. sometimes persisted')}${field('maximum', 'High score', 'e.g. kept trying')}</div></details>
  <div class="bar"><button class="btn p" id="localRun">Save and check</button><span class="note" role="status" id="localMessage">Settings are saved per question in this study.</span></div></section>
  <div id="localResults">${localResults(q)}</div>`;
}
function localResults(q) {
  if (!configured(q))
    return '<div class="card empty"><h2>Choose how to check this item</h2><p>Set a sentiment direction and topic, or enter phrases linked to the scale. Save to see matches and mismatches.</p></div>';
  const items = S.rows.map((r) => languageCheck(q, r));
  const n = (k) => items.filter((x) => x.verdict === k).length;
  const judged = n('supports') + n('contradicts');
  const filtered = items.filter((x) => localFilter === 'all' || x.verdict === localFilter);
  localPage = Math.min(localPage, Math.max(0, Math.ceil(filtered.length / 40) - 1));
  const list = filtered.slice(localPage * 40, localPage * 40 + 40);
  return `<section class="card localResults"><div class="modelTop"><h2>Evidence for ${esc(qn(q))}</h2><button class="btn" id="localExport">Export all items CSV</button></div>
  <p>${judged ? '<b>' + Math.round((n('supports') * 100) / judged) + '% match</b> among ' + judged + ' directional comparisons.' : 'No directional comparisons.'} ${judged} of ${items.length - n('excluded')} eligible responses could be compared.</p>
  <div class="localCounts">${Object.entries(localLabel)
    .map(
      ([v, label]) =>
        `<button data-local-filter="${v}" class="modelOption" aria-pressed="${v === localFilter}"><b>${n(v)}</b><span>${label}</span></button>`,
    )
    .join('')}</div>
  <div class="bar"><button class="btn" data-local-filter="all">Show all</button><span class="note">${localFilter === 'all' ? 'All results' : localLabel[localFilter]} · ${filtered.length} entries</span>${filtered.length > 40 ? `<button class="btn" data-local-page="-1" ${localPage ? '' : 'disabled'}>Previous</button><button class="btn" data-local-page="1" ${(localPage + 1) * 40 >= filtered.length ? 'disabled' : ''}>Next</button>` : ''}</div>
  <p class="note">Open an entry to review the full comment. AI and researcher labels refer to the whole entry. The local check refers only to the selected question.</p>
  <div class="sc"><table><tr><th>Entry</th><th>Score</th><th>Sentiment</th><th>Text suggests</th><th>Local check</th><th>AI / researcher</th></tr>${list.map((x) => `<tr><td><button class="btn" data-e="${esc(x.r.id)}">${esc(x.r.pid)} · ${esc(x.r.wave)}</button></td><td>${esc(x.value ?? '—')} · ${bandLabel[x.band]}</td><td>${x.tone} ${x.score ?? ''}</td><td>${bandLabel[x.pred]}<br><small>${esc(x.words || '—')}</small></td><td><span class="tag ${localClass[x.verdict]}">${localLabel[x.verdict]}</span><br><small>${x.why}</small></td><td>${REL[S.res[x.r.id]?.relation] || '—'} / ${REL[hum()[x.r.id]?.relation] || '—'}</td></tr>`).join('')}</table></div></section>`;
}
function exportLocal() {
  const rows = fields()
    .filter(configured)
    .flatMap((q) =>
      S.rows.map((r) => {
        const x = languageCheck(q, r);
        return [
          r.pid,
          r.wave,
          r.id,
          q.id,
          q.label,
          q.min,
          q.max,
          x.value,
          x.band,
          x.tone,
          x.score,
          x.pred,
          x.words,
          x.why,
          localLabel[x.verdict],
          S.res[r.id]?.relation,
          hum()[r.id]?.relation,
          localVersion,
          JSON.stringify(settingsFor(q)),
        ];
      }),
    );
  return saveFile(
    'fieldnotes-local-checks.csv',
    '\uFEFF' +
      csv(
        [
          'participant',
          'wave',
          'entry',
          'question_id',
          'question',
          'min',
          'max',
          'score',
          'score_band',
          'sentiment',
          'tone_index',
          'text_band',
          'matched_terms',
          'basis',
          'item_check',
          'overall_ai',
          'overall_researcher',
          'method',
          'settings',
        ],
        rows,
      ),
  );
}
function localHelp() {
  modal(`<h2>What does this check measure?</h2><p>English word weights come from the VADER lexicon. Fieldnotes applies its own rules for nearby negation and emphasis. It sums the weights and divides by the square root of the squared sum plus 15. The result ranges from −1 to +1. It measures tone, not certainty.</p>
  <p>Opposing words, weak tone (absolute value below 0.20) and missing evidence give no direction. Select topic words to restrict sentiment to relevant clauses. Sarcasm, idioms and unrelated words can still mislead it.</p>
  <p>For behaviours, enter specific phrases for the low, middle or high end of each question. Exact word sequences take priority. Add explicit negative forms when needed. Conflicting phrases and unexpected negation stay inconclusive.</p>
  <p>Scores use thirds of the defined range. The boundaries belong to the middle. Equal bands match, opposite ends conflict and a middle versus an end is inconclusive. The match rate excludes inconclusive and missing entries. Test your rules on independent examples before interpreting results.</p>
  <button class="btn p" onclick="closeM()">Close</button>`);
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'rulesFile') {
    const file = e.target.files[0];
    e.target.value = '';
    return importPhrases(file);
  }
  if (e.target.id === 'localQuestion') {
    localIndex = Number(e.target.value);
    localPage = 0;
    localFilter = 'all';
    render();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-local-field]')) {
    $('#localMessage').textContent = 'Unsaved changes. Save before switching questions.';
    $('#localResults').innerHTML = '';
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || view !== 'sentiment' || ctl) return;
  if (b.id === 'rulesIn') return $('#rulesFile').click();
  if (b.id === 'rulesOut') return downloadPhrases();
  if (b.id === 'localInfo') return localHelp();
  if (b.id === 'localExport') return exportLocal();
  const q = fields()[localIndex];
  if (b.id === 'localRun') {
    const c = Object.fromEntries(
      [...document.querySelectorAll('[data-local-field]')].map((el) => [
        el.dataset.localField,
        el.value.trim(),
      ]),
    );
    if (c.direction !== 'none' && c.scope !== 'whole' && !terms(c.topics).length) {
      $('#localMessage').textContent = 'Enter topic words or choose whole comment.';
      return;
    }
    q.localCheck = c;
    localFilter = 'all';
    localPage = 0;
    save();
    $('#localMessage').textContent = 'Saved. Local checks updated.';
  } else if (b.dataset.localFilter) {
    localFilter = b.dataset.localFilter;
    localPage = 0;
  } else if (b.dataset.localPage) localPage += Number(b.dataset.localPage);
  else return;
  $('#localResults').innerHTML = localResults(q);
});
function teachPanel(r) {
  if (!txt(r) || !fields().length) return '';
  if ((S.val?.ids || []).includes(r.id))
    return '<p class="note">This entry is in the validation sample. Keep its wording out of your teaching examples.</p>';
  return `<details class="localEvidence"><summary>Teach a phrase for future local checks</summary>
  <p class="note">Copy a short, distinctive phrase from this comment. Choose the score band its wording implies, even if the answer differs. This adds a rule to this study only. It does not update model weights or send anything online.</p>
  <div class="localForm"><label>Question<select id="teachItem">${fields()
    .map((q, i) => `<option value="${i}">${esc(qn(q))}</option>`)
    .join('')}</select></label>
  <label>What does the phrase indicate?<select id="teachBand"><option value="">Choose band</option><option value="minimum">Low</option><option value="middle">Middle</option><option value="maximum">High</option></select></label></div>
  <label class="localQuestion">Phrase without names or identifiers<input id="teachText" maxlength="120" placeholder="Copy wording from the comment"></label>
  <button type="button" class="btn" id="teachSave">Save phrase</button><p class="note" role="status" id="teachMsg"></p></details>`;
}
function saveTeaching(r) {
  const q = fields()[Number($('#teachItem').value)],
    band = $('#teachBand').value,
    phrase = cleanPhrase($('#teachText').value);
  const msg = (s) => ($('#teachMsg').textContent = s);
  if (
    !q ||
    !['minimum', 'middle', 'maximum'].includes(band) ||
    phrase.length < 3 ||
    !txt(r)
      .split(/[.!?;:,\n]+|\b(?:but|although|however|yet|whereas)\b/i)
      .some((s) => hasPhrase(cleanPhrase(s), phrase))
  )
    return msg('Choose a score band and copy a phrase from a single clause of the comment.');
  const c = settingsFor(q);
  if (['minimum', 'middle', 'maximum'].some((b) => terms(c[b]).includes(phrase)))
    return msg('This phrase is already assigned. Edit it in Sentiment & phrases.');
  const value = [c[band], phrase].filter(Boolean).join('\n');
  if (value.length > 1600) return msg('This phrase list is full. Edit it in Sentiment & phrases.');
  q.localCheck = { ...c, [band]: value };
  save();
  $('#localEvidenceBox').innerHTML = localOverview(r);
  if (
    view === 'sentiment' &&
    $('#localResults') &&
    $('#localMessage')?.textContent.indexOf('Unsaved') !== 0
  ) {
    if (q === fields()[localIndex]) {
      const input = $('[data-local-field="' + band + '"]');
      if (input) input.value = value;
      $('#localResults').innerHTML = localResults(q);
    }
  }
  $('#teachText').value = '';
  msg('Saved for ' + qn(q) + ' · ' + bandLabel[band] + '. Review all occurrences in Sentiment & phrases.');
}
const phraseBands = ['minimum', 'middle', 'maximum'];
function readPhrases(bundle) {
  if (
    bundle?.format !== 'fieldnotes-phrases-v1' ||
    !Array.isArray(bundle.items) ||
    !bundle.items.length ||
    bundle.items.length > 200
  )
    throw Error('Choose a Fieldnotes phrase file with 1 to 200 questions.');
  return bundle.items.map((x) => {
    if (
      !x ||
      typeof x.question !== 'string' ||
      !x.question.trim() ||
      x.question.length > 500 ||
      phraseBands.some((k) => typeof (x[k] ?? '') !== 'string' || (x[k]?.length || 0) > 1600)
    )
      throw Error('Invalid question or phrase list.');
    const matches = fields()
      .map((q, i) => [q, i])
      .filter(([q]) =>
        [q.id, q.label, q.short].some((name) => name && cleanPhrase(name) === cleanPhrase(x.question)),
      );
    const additions = Object.fromEntries(phraseBands.map((k) => [k, terms(x[k])]));
    if (!Object.values(additions).flat().length)
      throw Error('Every imported question needs at least one phrase.');
    return { question: x.question, index: matches.length === 1 ? matches[0][1] : -1, additions };
  });
}
function mergePhrases(entries) {
  const updates = new Map();
  for (const { index, additions } of entries) {
    const q = fields()[index];
    if (!q) continue;
    const c = { ...(updates.get(q) || settingsFor(q)) };
    const assigned = new Map();
    for (const k of phraseBands) {
      const combined = [...new Set([...terms(c[k]), ...additions[k]])];
      for (const phrase of combined) {
        if (assigned.has(phrase))
          throw Error(
            'The same phrase has different score bands for ' + qn(q) + '. Check existing rules first.',
          );
        assigned.set(phrase, k);
      }
      c[k] = combined.join('\n');
      if (c[k].length > 1600) throw Error('Phrase list is too long for ' + qn(q) + '.');
    }
    updates.set(q, c);
  }
  if (!updates.size) throw Error('Select at least one question.');
  for (const [q, config] of updates) q.localCheck = config;
  return updates.size;
}
function downloadPhrases() {
  const items = fields()
    .filter((q) => phraseBands.some((k) => terms(settingsFor(q)[k]).length))
    .map((q) => ({
      question: q.short || q.label || q.id,
      ...Object.fromEntries(phraseBands.map((k) => [k, settingsFor(q)[k] || ''])),
    }));
  if (!items.length) return toast('Save a study phrase first.');
  return saveFile(
    'fieldnotes-phrases.json',
    JSON.stringify({ format: 'fieldnotes-phrases-v1', items }, null, 2),
  );
}
async function importPhrases(file) {
  if (!file) return;
  try {
    if (file.size > 1000000) throw Error('Choose a phrase file smaller than 1 MB.');
    const list = readPhrases(JSON.parse(await file.text()));
    modal(`<h2>Review phrase rules</h2><p>Check that each phrase means the indicated score band for your scale. Choose Skip to leave a question out. Existing phrases will be kept.</p>
    ${list
      .map(
        ({ question, index, additions }, i) =>
          `<section class="card"><label class="localQuestion">${esc(question)}<select id="ruleMap${i}"><option value="-1">Skip</option>${fields()
            .map(
              (q, j) =>
                `<option value="${j}" ${index === j ? 'selected' : ''}>${esc(qn(q))} · ${q.min}–${q.max}</option>`,
            )
            .join('')}</select></label>${phraseBands
            .filter((k) => additions[k].length)
            .map((k) => `<p><b>${bandLabel[k]}</b> · ${esc(additions[k].join(', '))}</p>`)
            .join('')}</section>`,
      )
      .join('')}
    <div class="bar"><button class="btn" onclick="closeM()">Cancel</button><button class="btn p" id="ruleApply">Apply phrases</button></div><p role="status" id="ruleStatus"></p>`);
    $('#ruleApply').onclick = () => {
      try {
        const n = mergePhrases(list.map((x, i) => ({ ...x, index: Number($('#ruleMap' + i).value) })));
        save();
        closeM();
        localFilter = 'all';
        localPage = 0;
        localIndex = fields().findIndex(configured);
        render();
        toast('Updated ' + n + ' questions.');
      } catch (e) {
        $('#ruleStatus').textContent = e.message;
      }
    };
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Invalid JSON phrase file.' : e.message);
  }
}
