// Fieldnotes local review v2. English word weights come from the VADER dictionary.
// The phrase, negation, topic, abstention and scale rules below are Fieldnotes-specific.
const localVersion = 'Fieldnotes local 2 · VADER lexicon 44fc044';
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
// Study-local evidence. Rebuilt on demand after edits, never written into AI prompts.
let localModel = null;
function resetLearning() {
  localModel = null;
}
const signalGroups = [
  [
    'positive',
    'satisfy satisfaction satisfied pleased enjoyable enjoyment enjoy enjoyed happy happiness delighted excellent good great wonderful helpful supportive confident confidence trust safe safety comfortable comfort recovered recovery rested refreshed motivated motivation exciting enthusiastic enthusiasm keen engaged engagement persistence persistent persist persisted perseverance persevered energetic energised energized productive productivity success successful useful easy easier effortless clear clarity clearer calm relaxed effective better wellbeing healthy positive recommend',
  ],
  [
    'negative',
    'stress stressed stressful pressure strain anxious anxiety distress distressed sad sadness angry anger unhappy dissatisfied dissatisfaction disappointed disappointing poor terrible bad hard harder difficult difficulty worse exhausted exhaustion fatigue tired drained pain painful burnout worried worry worrying fear unsafe uncomfortable negative frustration frustrated confusing confused confusion lonely loneliness overload overloaded harmful afraid depressed unmotivated failure annoying unhelpful',
  ],
];
const polarityWords = new Map(
  signalGroups.flatMap(([k, s]) => s.split(' ').map((w) => [w, k === 'positive' ? 1 : -1])),
);
const normalDir = (v) => (v > 0 ? 'positive' : v < 0 ? 'negative' : 'none');
function setupSign(text) {
  const words = wordList(text);
  const signs = new Set();
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let sign = polarityWords.get(word);
    if (!sign) continue;
    const prev = words.slice(Math.max(0, i - 3), i);
    if (
      prev.filter(
        (w) =>
          negation(w) ||
          /^(low|lower|less|least|reduced|poorly|minimal|decreased|decreasing|absence)$/.test(w),
      ).length % 2
    )
      sign = -sign;
    signs.add(sign);
  }
  return signs.size === 1 ? [...signs][0] : 0;
}
function inferDirection(q) {
  const manual = settingsFor(q).direction;
  if (['positive', 'negative', 'none'].includes(manual)) return { direction: manual, source: 'Manual' };
  const lo = setupSign(q.low || ''),
    hi = setupSign(q.high || '');
  if (lo && hi && lo !== hi) return { direction: normalDir(hi), source: 'Endpoint meanings' };
  const note = String(q.def || '').match(
    /(?:higher|high|larger|greater)\s+(?:(?:scores?|ratings?|numbers?|values?)\s+)?(?:mean[s]?|indicate[s]?|reflect[s]?|represent[s]?|is|=|correspond[s]? to)\s*([^.;\n]+)/i,
  );
  const stated = note ? setupSign(note[1]) : 0;
  if (stated) return { direction: normalDir(stated), source: 'Scoring notes' };
  const unresolved = { direction: 'none', source: 'Direction unclear' };
  if (/reverse[- ]?(?:scor|cod)|inverted|reversed/i.test(q.def || '') || (lo && hi && lo === hi))
    return unresolved;
  const a = setupSign(q.label || ''),
    b = setupSign(q.short || '');
  const base = a || b;
  if (!base && !lo && !hi) return unresolved;
  const anchorText = cleanPhrase(q.high || '');
  if (
    /^(never|disagree|strongly disagree|not at all|rarely|false|no|very low|low|none)$/.test(anchorText) &&
    base
  )
    return { direction: normalDir(-base), source: 'Reversed endpoint' };
  if (hi || lo) return { direction: normalDir(hi || -lo), source: 'One endpoint' };
  if (a && b && a !== b && !wordList(q.label).some(negation)) return unresolved;
  if (!q.high && /^(strongly agree|always|true|yes|often|very high)$/.test(cleanPhrase(q.low || '')))
    return { direction: normalDir(-base), source: 'Reversed endpoint' };
  if ((q.guess || q.inferred) && !q.low && !q.high) return unresolved;
  return { direction: normalDir(base), source: 'Question wording' };
}
const stopTopic = new Set(
  'a i you my we your the this that what how when do did does in on during of our to an at were using feel feels feeling felt for are is was am and or very all not can could would should have has had same from as by it than score scores more most less high higher low lower often sometimes always never strongly agree disagree week day today month time work task job item question answer scale tasks things really also outside usually much about please rate number level means indicate indicates gave given amount last been with overall general generally experience good bad poorly yes best worse'.split(
    ' ',
  ),
);
const synonymGroups = [
  'motivation motivated motivating unmotivated enthusiasm enthusiastic keen eager eagerness drive',
  'persist persistent persistence persisted persisting persevere persevered perseverance tenacity determination',
  'creativity creative innovative innovation ideas idea novel novelty solutions suggestions',
  'approach approaches methods method techniques technique strategies strategy routines routine',
  'leisure recreation recreational nonwork hobbies hobby pastime',
  'stress stressed stressful pressure strain tension overload overloaded workload',
  'rest rested recovery recovered recover exhaustion exhausted drained fatigue tired',
  'satisfied satisfied satisfaction dissatisfaction dissatisfied pleased disappointed',
  'clear clarity clearer confusing confused confusion unclear understandable',
  'difficulty effort difficult hard harder effortless easy easier demanding',
  'enjoyment enjoyed enjoyable enjoy fun',
  'anxiety anxious worried worry worrying nervous',
  'pain painful hurting hurt',
  'safe safety unsafe secure security',
  'support supported supportive helpful assistance helped help',
].map((x) => x.split(' '));
const concepts = new Map(synonymGroups.flatMap((group) => group.map((w) => [w, group[0]])));
const concept = (w) => concepts.get(w) || w.replace(/(?:ing|ed|s)$/, '');
function topicSet(text) {
  const w = wordList(text).filter((w) => w.length >= 3 && !stopTopic.has(w) && !/^\d+$/.test(w));
  const set = new Set(w.map(concept));
  if (
    /\b(kept going|keep going|kept trying|gave up|did not give up|stuck with it|kept at it)\b/.test(
      cleanPhrase(text),
    )
  )
    set.add('persist');
  if (/\b(outside work|non work|after hours|free time)\b/.test(cleanPhrase(text))) set.add('leisure');
  return set;
}
const fragmentsOf = (text) =>
  String(text)
    .split(/[.!?;:,\n]+|\b(?:but|although|however|yet|whereas)\b/i)
    .map(cleanPhrase)
    .filter(Boolean);
function topicScore(profile, fragment, words = topicSet(fragment)) {
  let score = 0;
  for (const w of words)
    if (profile.core.has(w)) score += 3;
    else if (profile.extra.has(w)) score++;
  if (profile.topics.some((t) => hasPhrase(fragment, t))) score += 6;
  return score;
}
function linkedProfile(profiles, fragment) {
  if (profiles.length === 1) return profiles[0];
  const words = topicSet(fragment);
  const ranked = profiles.map((p) => [p, topicScore(p, fragment, words)]).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || !ranked[0][1] || ranked[0][1] === ranked[1]?.[1]) return null;
  return ranked[0][0];
}
function phraseCandidates(fragment, profile, single) {
  const words = fragment.split(' ');
  const out = new Set();
  if (words.length > 100) return out;
  for (let start = 0; start < words.length; start++) {
    if (words.slice(Math.max(0, start - 3), start).some(negation)) continue;
    for (let n = 2; n <= Math.min(7, words.length - start); n++) {
      const part = words.slice(start, start + n);
      if (
        part.some((w) => w.length > 30) ||
        !/^[a-z' ]+$/.test(part.join(' ')) ||
        part.some((w) => /^(email|phone|name|redacted|link|handle|id)$/.test(w))
      )
        continue;
      if (
        /^(i|the|my|a|an|we|it|and|was|were|on|to|is|at|that|with|for|in|had|felt|largely|really|they|you|he|she)$/.test(
          part[0],
        ) ||
        (stopTopic.has(part.at(-1)) && !['work', 'good', 'bad', 'task', 'today'].includes(part.at(-1)))
      )
        continue;
      const phrase = part.join(' ');
      if (
        !topicScore(profile, phrase) &&
        !(single && part.some((w) => polarityWords.has(w) || Math.abs(SENTIMENT_WORDS[w] || 0) >= 1.5))
      )
        continue;
      if (!part.some((w) => !stopTopic.has(w) && w.length > 2)) continue;
      if (
        part.every((w) => profile.core.has(concept(w)) || stopTopic.has(w)) &&
        !part.some(
          (w) => negation(w) || polarityWords.has(w) || /^(high|low|more|less|always|never)$/.test(w),
        )
      )
        continue;
      if (
        part.some((w) => ['not', 'never', 'no', 'without', 'few', 'barely', 'hardly'].includes(w)) &&
        part.at(-1).length < 3
      )
        continue;
      out.add(phrase);
    }
  }
  return out;
}
function studyLearning() {
  if (localModel?.study === S) return localModel;
  const profiles = fields().map((q) => ({
    q,
    ...inferDirection(q),
    core: topicSet([q.short, q.label].filter(Boolean).join(' ')),
    extra: topicSet([q.low, q.high, q.def].filter(Boolean).join(' ')),
    topics: terms(settingsFor(q).topics),
    phrases: new Map(),
    patterns: [],
  }));
  const index = new Map(profiles.map((p) => [p.q, p]));
  const valIds = new Set(S.val?.ids || []),
    reserved = new Set(),
    heldTexts = new Set();
  for (const r of S.rows)
    if (valIds.has(r.id)) {
      if (r.pid) reserved.add(r.pid);
      heldTexts.add(cleanPhrase(txt(r)));
    }
  const useConsensus = S.val?.learnConsensus === true;
  const out = {
    study: S,
    profiles,
    index,
    useConsensus,
    consensus: 0,
    eligible: 0,
    reserved,
    heldTexts,
    held: 0,
    human: 0,
    active: 0,
    patterns: [],
    enabled: S.autoPhrases !== false,
  };
  localModel = out;
  const blocked = new Set(S.disabledPhrases || []);
  for (const r of S.rows) {
    const agreed = useConsensus && valIds.has(r.id) && !S.val.aiViews?.A?.[r.id] && !S.val.aiViews?.B?.[r.id] && S.val.A && S.val.B ? cons(r.id) : '';
    const rel = agreed || S.hum?.[r.id]?.relation;
    const specific = S.itemReviews?.[r.id];
    if ((!rel && !specific) || !txt(r)) continue;
    out.human++;
    if (agreed) out.consensus++;
    if (!agreed && (valIds.has(r.id) || reserved.has(r.pid) || heldTexts.has(cleanPhrase(txt(r))))) {
      out.held++;
      continue;
    }
    if (!out.enabled || !r.pid) continue;
    if (
      !specific &&
      (!['convergent', 'divergent'].includes(rel) || (rel === 'divergent' && profiles.length !== 1))
    )
      continue;
    const text = rdf(txt(r), null, true);
    let used = false;
    for (const fragment of fragmentsOf(text)) {
      const p = linkedProfile(profiles, fragment);
      if (!p || !usable(p.q, r.ans[p.q.id])) continue;
      const band = compareEvidence(p.q, r.ans[p.q.id], 'unknown').band;
      const decision = agreed ? null : specific?.[p.q.id];
      if (decision === 'uncertain' || decision === 'unmentioned') continue;
      if (!decision && rel !== 'convergent' && !(rel === 'divergent' && profiles.length === 1)) continue;
      const vote = decision ? (decision === 'supports' ? band : 'veto') : rel === 'divergent' ? 'veto' : band;
      for (const phrase of phraseCandidates(fragment, p, profiles.length === 1)) {
        let x = p.phrases.get(phrase);
        if (!x) {
          x = { phrase, q: p.q, key: JSON.stringify([p.q.id, phrase]), votes: new Map() };
          p.phrases.set(phrase, x);
        }
        if (!x.votes.has(r.pid)) x.votes.set(r.pid, new Set());
        x.votes.get(r.pid).add(vote);
        used = true;
      }
    }
    if (used) out.eligible++;
  }
  for (const p of profiles) {
    const ranked = [...p.phrases.values()];
    for (const x of ranked) {
      const bands = new Set([...x.votes.values()].flatMap((s) => [...s]));
      x.n = x.votes.size;
      x.band = bands.size === 1 && !bands.has('veto') ? [...bands][0] : 'conflicting';
      x.blocked = blocked.has(x.key);
      x.status = x.blocked
        ? 'Disabled'
        : x.band === 'conflicting'
          ? 'Conflicting'
          : x.n < 2
            ? 'Pending'
            : 'Active';
      x.support = [...x.votes.keys()].sort().join('\u0000');
    }
    ranked.sort((a, b) => b.n - a.n || b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase));
    const groups = new Map();
    for (const x of ranked) {
      const key = x.band + '|' + x.support;
      const group = groups.get(key) || [];
      if (group.some((y) => hasPhrase(y.phrase, x.phrase))) continue;
      group.push(x);
      groups.set(key, group);
      p.patterns.push(x);
      out.patterns.push(x);
      if (x.status === 'Active') out.active++;
    }
    p.phrases.clear();
    p.byFirst = new Map();
    for (const x of p.patterns)
      if (x.status === 'Active') {
        const key = x.phrase.split(' ')[0];
        if (!p.byFirst.has(key)) p.byFirst.set(key, []);
        p.byFirst.get(key).push(x);
      }
  }
  return out;
}
function learnedCues(p, r, fragments) {
  if (!p) return [];
  const m = studyLearning();
  if (m.useConsensus && (m.reserved.has(r.pid) || m.heldTexts.has(cleanPhrase(txt(r))))) return [];
  const matches = [];
  const tokens = new Set(fragments.join(' ').split(' '));
  for (const first of tokens)
    for (const x of p.byFirst.get(first) || []) {
      if (x.n - Number(x.votes.has(r.pid)) < 2) continue;
      for (const s of fragments) {
        if (!hasPhrase(s, x.phrase)) continue;
        const before = (' ' + s + ' ')
          .split(' ' + x.phrase + ' ')[0]
          .trim()
          .split(' ')
          .slice(-3);
        if (before.some(negation)) continue;
        matches.push({ p: x.phrase, band: x.band });
      }
    }
  return matches.filter((x) => !matches.some((y) => y.p.length > x.p.length && hasPhrase(y.p, x.p)));
}

function languageCheck(q, r) {
  const cfg = settingsFor(q),
    value = r.ans[q.id],
    model = studyLearning(),
    profile = model.index.get(q),
    topics = terms(cfg.topics);
  const fragments = fragmentsOf(txt(r)),
    cues = [];
  const direction = profile?.direction || inferDirection(q).direction;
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
  }
  const learned = cues.length ? [] : learnedCues(profile, r, fragments);
  cues.push(...learned);
  const relevant = fragments.filter(
    (f) =>
      cfg.scope === 'whole' ||
      (topics.length
        ? topics.some((t) => hasPhrase(f, t))
        : profile && linkedProfile(model.profiles, f) === profile),
  );
  const { score, tone, hits } = commentTone(r, relevant);
  const bands = [...new Set(cues.map((c) => c.band))];
  const direct = bands.length > 0;
  let pred = direct ? (bands.length === 1 ? bands[0] : 'conflicting') : 'unknown';
  const oriented = ['positive', 'negative'].includes(direction);
  if (!direct && oriented && ['Positive', 'Negative'].includes(tone))
    pred = tone.toLowerCase() === direction ? 'maximum' : 'minimum';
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
          : learned.length
            ? 'Learned phrase'
            : 'Study phrase'
        : !oriented
          ? 'No sentiment direction'
          : tone === 'Language outside English'
            ? 'English sentiment skipped'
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
  inferDirection(q).direction !== 'none' ||
  !!studyLearning()
    .index.get(q)
    ?.patterns.some((x) => x.status === 'Active');
function localOverview(r) {
  const checks = fields()
    .filter(configured)
    .map((q) => languageCheck(q, r));
  if (!checks.length) return generalEvidence(r);
  const count = (v) => checks.filter((x) => x.verdict === v).length;
  const relation = combineEvidence(checks.filter((x) => x.verdict !== 'excluded')).relation;
  return `${generalEvidence(r)}<details class="localEvidence" open><summary>Local evidence · ${REL[relation]} · ${checks.length}/${fields().length} questions configured · ${count('supports')} match · ${count('contradicts')} mismatch · ${count('uncertain')} inconclusive · ${count('excluded')} excluded</summary><div class="sc"><table><tr><th>Question</th><th>Text suggests</th><th>Evidence</th><th>Check</th></tr>${checks.map((x) => `<tr><td>${esc(qn(x.q))}</td><td>${bandLabel[x.pred]}</td><td>${esc(x.words || x.why)}${x.words ? '<br><small>' + esc(x.why) + '</small>' : ''}</td><td>${localLabel[x.verdict]}</td></tr>`).join('')}</table></div></details>`;
}
let localIndex = 0,
  localFilter = 'all',
  localPage = 0,
  localStudy = '';
function localItems() {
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
  return `<p class="sub">Fieldnotes finds related clauses from your setup and applies learned phrases. Manual settings below are optional.</p>
  <div class="bar"><button class="btn" id="rulesIn">Import phrases</button><button class="btn" id="rulesOut">Export phrases</button><input id="rulesFile" type="file" accept=".json,application/json" hidden></div>
  <section class="card"><label class="localQuestion">Question<select id="localQuestion">${questions.map((v, i) => opt(i, qn(v), i === localIndex)).join('')}</select></label>
  <p><b>${esc(q.label)}</b> · ${q.min} ${esc(q.low || '')} → ${q.max} ${esc(q.high || '')}</p>
  <div class="localForm"><label>When scores are high<select data-local-field="direction">${opt('auto', 'Automatic · ' + directionLabels[inferDirection({ ...q, localCheck: {} }).direction], !c.direction || c.direction === 'auto')}${opt('none', 'Use study phrases only', c.direction === 'none')}${opt('positive', 'Expect positive sentiment', c.direction === 'positive')}${opt('negative', 'Expect negative sentiment', c.direction === 'negative')}</select></label>
  <label>English sentiment scope<select data-local-field="scope">${opt('topics', 'Relevant clauses from study setup', c.scope !== 'whole')}${opt('whole', 'Whole comment about this question', c.scope === 'whole')}</select></label></div>
  <label class="localQuestion">Optional topic override, separated by commas<input data-local-field="topics" maxlength="1600" value="${esc(c.topics || '')}" placeholder="Leave blank to use the question and scale meanings"></label>
  <details><summary>Study phrases for low, middle and high scores</summary>
  <p class="note">Enter one phrase per line or separate with commas. Use wording that clearly indicates the level of this item. Direct phrases take priority over sentiment. Avoid names and identifying details.</p>
  <div class="localForm three">${field('minimum', 'Low score', 'e.g. gave up')}${field('middle', 'Middle score', 'e.g. sometimes persisted')}${field('maximum', 'High score', 'e.g. kept trying')}</div></details>
  <div class="bar"><button class="btn p" id="localRun">Save and check</button><span class="note" role="status" id="localMessage">Settings are saved per question in this study.</span></div></section>
  <div id="localResults">${localResults(q)}</div>`;
}
function localResults(q) {
  if (!configured(q))
    return '<div class="card empty"><h2>Choose how to check this item</h2><p>The study setup gives no clear sentiment direction for this question. Save more reviews to learn item phrases automatically or set a direction above.</p></div>';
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
  modal(`<h2>What does this check measure?</h2><p><b>Whole comment</b> compares the tone of the full text with an equally weighted mean. Each valid score is rescaled from 0 to 100 and reversed if a high score is negative. The lower third suggests negative tone and the upper third positive tone. Middle scores, ambiguous comments and unknown directions cannot establish a match. This is a screening check, not a validated composite scale.</p><p><b>By question</b> uses relevant clauses. A manual phrase comes first, then a learned rule, then sentiment. Labels and rules remain local. You can inspect and disable rules in Learned phrases.</p><p>English word weights come from the VADER lexicon. Fieldnotes applies its own rules for nearby negation and emphasis. It sums the weights and divides by the square root of the squared sum plus 15. The result ranges from −1 to +1. It measures tone, not certainty.</p>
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
  if (b.id === 'localInfo') return localHelp();
  if (autoTab !== 'question') return;
  if (b.id === 'rulesIn') return $('#rulesFile').click();
  if (b.id === 'rulesOut') return downloadPhrases();

  if (b.id === 'localExport') return exportLocal();
  const q = fields()[localIndex];
  if (b.id === 'localRun') {
    const c = Object.fromEntries(
      [...document.querySelectorAll('[data-local-field]')].map((el) => [
        el.dataset.localField,
        el.value.trim(),
      ]),
    );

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

function measureTone(fragments) {
  const hits = [];
  for (const fragment of fragments) {
    const words = fragment.split(' ');
    for (const [i, w] of words.entries()) {
      if (negation(w) || !Object.hasOwn(SENTIMENT_WORDS, w)) continue;
      let v = SENTIMENT_WORDS[w];
      const prev = words.slice(Math.max(0, i - 3), i);
      const n = prev.filter((w) => negation(w) || /^(low|lower|less|least|minimal|reduced)$/.test(w)).length;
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

  return { score, tone, hits };
}
function commentTone(r, fragments) {
  return toneAllowed(r)
    ? measureTone(fragments)
    : { score: null, tone: 'Language outside English', hits: [] };
}
function overallCheck(r, model = studyLearning()) {
  const tone = commentTone(r, fragmentsOf(txt(r)));
  const items = [];
  for (const p of model.profiles) {
    const q = p.q,
      v = r.ans[q.id];
    if (!usable(q, v) || p.direction === 'none') continue;
    const z = (v - q.min) / (q.max - q.min);
    items.push({
      name: qn(q),
      direction: p.direction,
      value: v,
      adjusted: p.direction === 'negative' ? 1 - z : z,
    });
  }
  const avg = items.length ? mean(items.map((x) => x.adjusted)) : null;
  const expected = avg === null ? 'Unknown' : avg < 1 / 3 ? 'Negative' : avg > 2 / 3 ? 'Positive' : 'Middle';
  const observed = ['Positive', 'Negative'].includes(tone.tone);
  const valid = txt(r) && model.profiles.some((p) => usable(p.q, r.ans[p.q.id]));
  const verdict = !valid
    ? 'excluded'
    : !observed || avg === null || expected === 'Middle'
      ? 'uncertain'
      : expected === tone.tone
        ? 'supports'
        : 'contradicts';
  const reason = !txt(r)
    ? 'Missing comment'
    : !valid
      ? 'No valid score'
      : avg === null
        ? 'No known score direction'
        : !observed
          ? tone.tone + ' tone'
          : expected === 'Middle'
            ? 'Middle or offsetting scores'
            : verdict === 'supports'
              ? 'Same direction'
              : 'Opposite directions';
  return { r, items, avg, expected, verdict, reason, ...tone };
}
const directionLabels = { positive: 'More positive', negative: 'More negative', none: 'Omitted' };
const autoDirectionField = (q, i) => {
  const mode = settingsFor(q).direction || 'auto';
  const guess = inferDirection({ ...q, localCheck: {} });
  return `<label class="directionField">High scores mean<select data-direction="${i}" aria-label="Sentiment direction for ${esc(qn(q))}">${[
    ['auto', 'Automatic · ' + directionLabels[guess.direction]],
    ['positive', 'More positive'],
    ['negative', 'More negative'],
    ['none', 'Omit from sentiment'],
  ]
    .map(([key, title]) => `<option value="${key}" ${mode === key ? 'selected' : ''}>${title}</option>`)
    .join('')}</select></label>`;
};
function generalEvidence(r) {
  const x = overallCheck(r);
  const score = x.avg === null ? '—' : Math.round(100 * x.avg) + '/100';
  return `<details class="localEvidence"><summary>Overall sentiment · ${localLabel[x.verdict]} · ${x.tone} comment / ${x.expected.toLowerCase()} scores</summary>
   <p class="note">Comment language · ${esc(languageTitle(languageOf(r)))} ${S.languageReviews?.[r.id] ? '(reviewed)' : '(estimate)'}. ${x.reason}. Adjusted mean ${score} across ${x.items.length} of ${fields().length} items. Comment index ${x.score ?? '—'}. Tone can differ from factual agreement.</p>
 ${x.items.map((i) => `<p class="note">${esc(i.name)} · ${i.value} → ${Math.round(100 * i.adjusted)}/100 ${i.direction === 'negative' ? '(reversed)' : ''}</p>`).join('')}
 <p class="note">Tone words · ${esc(x.hits.map((h) => h.word).join(', ') || 'None')}</p></details>`;
}
let autoTab = 'overall',
  autoFilter = 'all',
  autoPage = 0,
  ruleFilter = 'Active',
  rulePage = 0;
function localView() {
  if (chk()) return chk();
  if (!fields().length)
    return '<h1>Sentiment &amp; phrases</h1><p>Include a scored question in Study setup first.</p>';
  if (localStudy !== S.id) {
    localStudy = S.id;
    localIndex = localPage = autoPage = rulePage = 0;
    localFilter = autoFilter = 'all';
    autoTab = 'overall';
    ruleFilter = 'Active';
  }
  const model = studyLearning();
  return `<header class="pageHead"><div><div class="eyebrow">On this device · No model needed</div><h1>Sentiment &amp; phrases</h1></div><button class="btn" id="localInfo">How it works</button></header>
   <div class="reviewTabs">${[
     ['overall', 'Whole comment'],
     ['question', 'By question'],
     ['learn', 'Learned phrases · ' + model.active],
   ]
     .map(
       ([k, t]) => `<button class="btn" aria-pressed="${autoTab === k}" data-auto-tab="${k}">${t}</button>`,
     )
     .join('')}</div>
   ${autoTab === 'question' ? localItems() : autoTab === 'learn' ? ruleView(model) : overallView(model)}`;
}
function overallView(model) {
  const n = model.profiles.filter((p) => p.direction !== 'none').length;
  return `<section class="card"><div class="modelTop"><h2>Overall sentiment</h2><button class="btn" id="toneCsv">Export comparisons CSV</button></div>
  <p>Fieldnotes compares the tone of each full comment with the average of its direction-adjusted scores. A mismatch is a reason to read the entry. A factual description can agree with the answers while sounding negative.</p>
  <details ${n ? '' : 'open'} class="directionSummary"><summary>${n} of ${model.profiles.length} items have a sentiment direction · Review setup</summary>
  <p class="note">Fieldnotes reads the scale endpoints, scoring notes and question wording. It reverses adverse items and leaves ambiguous ones out. Check these suggestions before interpreting the results. Changes are saved automatically.</p>
  <div class="sc"><table><tr><th>Question</th><th>Scale</th><th>Source</th><th>Direction</th></tr>${model.profiles.map((p) => `<tr><td>${esc(qn(p.q))}</td><td>${p.q.min} ${esc(p.q.low || '')} → ${p.q.max} ${esc(p.q.high || '')}</td><td>${p.source}</td><td>${autoDirectionField(p.q, S.qs.indexOf(p.q))}</td></tr>`).join('')}</table></div></details>
  <p class="note">Language is estimated on this device. Short or ambiguous text may be uncertain. English tone rules skip detected non-English comments. Uncertain text uses the English word list provisionally. Open an entry to correct its language.</p>
  <p class="note">Automatic learning is ${model.enabled ? 'on' : 'off'}. ${model.active} learned phrases are available for item checks. <button class="btn quiet" data-auto-tab="learn">Review learning</button></p></section>
  <div id="autoBody">${overallRows(model)}</div>`;
}
function overallRows(model) {
  const rows = S.rows.map((r) => overallCheck(r, model));
  const n = (v) => rows.filter((r) => r.verdict === v).length;
  const judged = n('supports') + n('contradicts');
  const filtered = rows.filter((x) => autoFilter === 'all' || x.verdict === autoFilter);
  autoPage = Math.max(0, Math.min(autoPage, Math.ceil(filtered.length / 40) - 1));
  return `<section class="card localResults"><div class="modelTop"><h2>Entry comparisons</h2><button class="btn" data-tone-filter="all">Show all</button></div>
    <p class="note">${judged ? Math.round((n('supports') * 100) / judged) + '% match among ' + judged + ' comparisons.' : 'No directional comparisons.'} ${judged} of ${rows.length - n('excluded')} eligible entries have a clear direction on both sides.</p>
    <div class="localCounts">${Object.entries(localLabel)
      .map(
        ([v, label]) =>
          `<button class="modelOption" data-tone-filter="${v}" aria-pressed="${autoFilter === v}"><b>${n(v)}</b><span>${label}</span></button>`,
      )
      .join('')}</div>
    <div class="bar"><span class="note">${autoFilter === 'all' ? 'All entries' : localLabel[autoFilter]} · ${filtered.length}</span>${pager(autoPage, filtered.length, 'tone')}</div>
    <div class="sc"><table><tr><th>Entry</th><th>Comment tone</th><th>Adjusted mean</th><th>Overall check</th><th>Item evidence</th><th>Your category</th></tr>
    ${filtered
      .slice(40 * autoPage, 40 * autoPage + 40)
      .map((x) => {
        const checks = model.profiles
          .map((p) => languageCheck(p.q, x.r))
          .filter((y) => y.verdict !== 'excluded');
        return `<tr><td><button class="btn" data-e="${esc(x.r.id)}">${esc(x.r.pid)} · ${esc(x.r.wave)}</button></td><td>${x.tone} ${x.score ?? ''}<br><small>${esc(languageTitle(languageOf(x.r)))} · ${esc(txt(x.r).slice(0, 86))}${txt(x.r).length > 86 ? '…' : ''}</small></td>
      <td>${x.avg === null ? '—' : Math.round(100 * x.avg) + '/100'} · ${x.expected}<br><small>${x.items.length} of ${model.profiles.length} items</small></td><td><span class="tag ${localClass[x.verdict]}">${localLabel[x.verdict]}</span><br><small>${x.reason}</small></td>
      <td>${checks.filter((y) => y.verdict === 'supports').length} match<br>${checks.filter((y) => y.verdict === 'contradicts').length} mismatch<br><small>${checks.filter((y) => y.verdict === 'uncertain').length} inconclusive</small></td>
      <td>${REL[S.hum?.[x.r.id]?.relation] || '—'}</td></tr>`;
      })
      .join('')}</table></div></section>`;
}
function pager(page, n, key) {
  return n <= 40
    ? ''
    : `<button class="btn" data-${key}-page="-1" ${page ? '' : 'disabled'}>Previous</button><span>Page ${page + 1} of ${Math.ceil(n / 40)}</span><button class="btn" data-${key}-page="1" ${(page + 1) * 40 >= n ? 'disabled' : ''}>Next</button>`;
}
function exportOverall() {
  const m = studyLearning();
  const data = S.rows.map((r) => {
    const x = overallCheck(r, m);
    return [
      r.pid,
      r.wave,
      r.id,
      languageOf(r),
      S.languageReviews?.[r.id] ? 'human' : 'estimate',
      x.tone,
      x.score,
      x.expected,
      x.avg === null ? '' : +(100 * x.avg).toFixed(2),
      x.items.length,
      m.profiles.length,
      localLabel[x.verdict],
      x.reason,
      JSON.stringify(x.items),
      S.res[r.id]?.relation,
      S.hum?.[r.id]?.relation,
      localVersion,
    ];
  });
  return saveFile(
    'fieldnotes-sentiment.csv',
    '\uFEFF' +
      csv(
        [
          'participant',
          'wave',
          'entry',
          'language',
          'language_source',
          'tone',
          'index',
          'expected_tone',
          'adjusted_mean_0_100',
          'used_items',
          'included_items',
          'tone_check',
          'reason',
          'item_directions',
          'ai_category',
          'human_category',
          'method',
        ],
        data,
      ),
  );
}
function ruleView(m) {
  const types = ['Active', 'Pending', 'Conflicting', 'Disabled'];
  const list = m.patterns.filter((x) => x.status === ruleFilter);
  rulePage = Math.max(0, Math.min(rulePage, Math.ceil(list.length / 40) - 1));
  return `<section class="card"><div class="modelTop"><h2>Learn from my reviews</h2><label class="chk"><input type="checkbox" id="autoLearning" ${m.enabled ? 'checked' : ''}>Automatic learning</label></div>
  <p>Save a category on an entry to update this study’s rules. Fieldnotes links recurring wording to a question and its score band. It uses your Convergent reviews and checks for conflicting evidence. You can change or remove a review to revise the rules.</p>
  <div class="bar"><button class="btn" id="humanRecords">Export human reviews</button><span class="note">For future training and evaluation. No uploads.</span></div>
  <div class="checkrow"><strong>${m.human}</strong> saved reviews <span>·</span><strong>${m.eligible}</strong> contributed wording <span>·</span><strong>${m.held}</strong> held out</div>
  <p class="note">Two distinct participants must support the same band. A participant’s own examples never count towards their check. By default, validation participants and copies of validation comments stay out of learning. No text is sent online. Manual phrases take priority.</p>
  ${S.val?.ids?.length ? `<label class="chk"><input type="checkbox" id="learnConsensus" ${m.useConsensus ? 'checked' : ''} ${m.enabled ? '' : 'disabled'}>Use agreed or adjudicated coder labels for other participants</label><p class="note">${m.useConsensus ? m.consensus + ' consensus labels available. Learned phrases are withheld from validation participants and copies of their comments. Use a fresh sample to evaluate learned rules.' : 'Off keeps your validation sample independent. With this on, only completed two-coder decisions can teach rules for other participants.'}</p>` : ''}
  <details><summary>How are rules chosen?</summary><p class="note">The app looks for short, repeated sequences in clauses linked to one question. It checks English topic words, related terms and scoring notes. It skips ambiguous links. Optional item reviews take priority. Support teaches the recorded band, a contradiction blocks the phrase, and ambiguous or unmentioned items are skipped. Mixed, Unclear and Expansive overall labels alone do not identify an item’s direction. In a one-item study a Divergent review can block a phrase. These are tentative associations. Check them against fresh cases and disable misleading wording.</p></details>
  </section>
  ${
    m.enabled
      ? `<section class="card localResults"><div class="modelTop"><h2>Study phrases</h2><button class="btn" id="learnCsv" ${m.patterns.length ? '' : 'disabled'}>Export rules CSV</button></div>
  <div class="reviewTabs">${types.map((v) => `<button class="btn" data-rule-filter="${v}" aria-pressed="${ruleFilter === v}">${v} · ${m.patterns.filter((x) => x.status === v).length}</button>`).join('')}</div>
  ${
    list.length
      ? `<div class="bar">${pager(rulePage, list.length, 'rule')}</div><div class="sc"><table><tr><th>Question</th><th>Phrase</th><th>Text suggests</th><th>Participants</th><th>Action</th></tr>${list
          .slice(rulePage * 40, rulePage * 40 + 40)
          .map(
            (x) =>
              `<tr><td>${esc(qn(x.q))}</td><td>${esc(x.phrase)}</td><td>${bandLabel[x.band]}</td><td>${x.n}</td><td><button class="btn" data-toggle-rule="${m.patterns.indexOf(x)}">${x.blocked ? 'Restore' : 'Disable'}</button></td></tr>`,
          )
          .join('')}</table></div>`
      : `<p class="note">${ruleFilter === 'Active' ? 'No active phrases yet. Open entries and save your categories. See Pending for patterns from one participant.' : 'No phrases in this group.'}</p>`
  }</section>`
      : '<p class="note">Automatic rules are off. Saved reviews and manual phrases are retained.</p>'
  }`;
}
document.addEventListener('change', (e) => {
  const el = e.target;
  if (ctl) return;
  if (el.id === 'learnConsensus' && S.val) {
    S.val.learnConsensus = el.checked;
    save();
    render();
    return;
  }
  if (el.id === 'autoLearning') {
    S.autoPhrases = el.checked;
    save();
    render();
    return;
  }
  if (el.dataset.direction !== undefined) {
    const q = S.qs[Number(el.dataset.direction)];
    q.localCheck = { ...settingsFor(q), direction: el.value };
    save();
    if (view === 'sentiment') {
      render();
      $('.directionSummary').open = true;
    }
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || ctl || view !== 'sentiment') return;
  const d = b.dataset;
  if (d.autoTab) {
    autoTab = d.autoTab;
    render();
    return;
  }
  if (b.id === 'humanRecords') return trainingDialog();
  if (b.id === 'toneCsv') return exportOverall();
  if (d.toneFilter) {
    autoFilter = d.toneFilter;
    autoPage = 0;
  } else if (d.tonePage) autoPage += Number(d.tonePage);
  else if (d.ruleFilter) {
    ruleFilter = d.ruleFilter;
    rulePage = 0;
  } else if (d.rulePage) rulePage += Number(d.rulePage);
  else if (d.toggleRule !== undefined) {
    const x = studyLearning().patterns[Number(d.toggleRule)];
    const set = new Set(S.disabledPhrases || []);
    if (x.blocked) set.delete(x.key);
    else set.add(x.key);
    S.disabledPhrases = [...set];
    save();
  } else if (b.id === 'learnCsv') {
    const m = studyLearning();
    return saveFile(
      'fieldnotes-learned-rules.csv',
      '\uFEFF' +
        csv(
          ['question_id', 'question', 'phrase', 'text_band', 'participants', 'status', 'method'],
          m.patterns.map((x) => [x.q.id, qn(x.q), x.phrase, x.band, x.n, x.status, localVersion]),
        ),
    );
  } else return;
  if (autoTab === 'overall') $('#autoBody').innerHTML = overallRows(studyLearning());
  else render();
});

// Display estimates separately from human language labels. Cached only for this study.
let languageCache = new WeakMap();
function detectedLanguage(r) {
  const text = txt(r);
  const known = languageCache.get(r);
  if (known?.text === text) return known.code;
  let code = 'und';
  if (typeof FieldnotesLang !== 'undefined' && (text.match(/\p{L}/gu) || []).length >= 20) {
    const ranked = FieldnotesLang.francAll(text.slice(0, 1200));
    if (ranked.length && (!ranked[1] || ranked[0][1] - ranked[1][1] >= 0.08)) code = ranked[0][0];
  }
  languageCache.set(r, { code, text });
  return code;
}
const languageNames = {
  eng: 'English',
  por: 'Portuguese',
  fra: 'French',
  spa: 'Spanish',
  deu: 'German',
  ita: 'Italian',
  nld: 'Dutch',
  pol: 'Polish',
  rus: 'Russian',
  ara: 'Arabic',
  cmn: 'Mandarin',
  hin: 'Hindi',
  jpn: 'Japanese',
  kor: 'Korean',
  und: 'Uncertain',
  mul: 'Mixed languages',
};
function languageTitle(code) {
  if (languageNames[code]) return languageNames[code];
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}
function languageOf(r) {
  return S.languageReviews?.[r.id] || detectedLanguage(r);
}
function toneAllowed(r) {
  const code = languageOf(r);
  return code === 'eng' || (code === 'und' && !S.languageReviews?.[r.id]);
}
function reviewedEvidencePanel(r) {
  if (!txt(r)) return '';
  const review = S.itemReviews?.[r.id] || {};
  return `<details class="localEvidence"><summary>Review language and individual answers (optional)</summary>
  <p class="note">Correct the language or mark the evidence for any question. Leave unreviewed answers blank. These decisions are saved with your category and kept separate from AI predictions.</p>
  <label class="directionField">Comment language<select id="reviewLanguage"><option value="">Automatic · ${esc(languageTitle(detectedLanguage(r)))}</option>
  ${[...new Set([...Object.keys(languageNames), detectedLanguage(r), S.languageReviews?.[r.id]].filter(Boolean))].map((k) => `<option value="${esc(k)}" ${S.languageReviews?.[r.id] === k ? 'selected' : ''}>${esc(languageTitle(k))}</option>`).join('')}</select></label>
  ${fields()
    .map((q, i) =>
      !usable(q, r.ans[q.id])
        ? ''
        : `<label class="directionField">${esc(qn(q))} · ${r.ans[q.id]}<select data-human-item="${i}"><option value="">Not reviewed</option>${Object.entries(
            itemVerdicts,
          )
            .map(([v, t]) => `<option value="${v}" ${review[q.id] === v ? 'selected' : ''}>${t}</option>`)
            .join('')}</select></label>`,
    )
    .join('')}</details>`;
}
const itemVerdicts = {
  supports: 'Supports the score',
  contradicts: 'Contradicts the score',
  unmentioned: 'Not mentioned',
  uncertain: 'Ambiguous or mixed',
};
function saveEvidenceReviews(r) {
  const el = $('#reviewLanguage');
  if (!el) return;
  S.languageReviews ||= {};
  S.itemReviews ||= {};
  if (el.value) S.languageReviews[r.id] = el.value;
  else delete S.languageReviews[r.id];
  const answers = {};
  for (const s of document.querySelectorAll('[data-human-item]')) {
    const q = fields()[Number(s.dataset.humanItem)];
    if (q && Object.hasOwn(itemVerdicts, s.value)) answers[q.id] = s.value;
  }
  if (Object.keys(answers).length) S.itemReviews[r.id] = answers;
  else delete S.itemReviews[r.id];
}
function trainingRecords() {
  const m = studyLearning();
  const ids = new Set(S.val?.ids || []),
    people = new Map(),
    rows = [];
  const scrub = (t) => rdf(String(t || ''), null, true);
  for (const r of S.rows) {
    if (!txt(r)) continue;
    const sampled = ids.has(r.id);
    const reserved = sampled || m.reserved.has(r.pid) || m.heldTexts.has(cleanPhrase(txt(r)));
    const consensus = sampled && S.val?.A && S.val?.B ? cons(r.id) : '';
    const category = consensus || S.hum?.[r.id]?.relation || null;
    const items = fields()
      .filter((q) => usable(q, r.ans[q.id]))
      .map((q) => ({
        question: scrub(q.label),
        low: scrub(q.low),
        high: scrub(q.high),
        notes: scrub(q.def),
        min: q.min,
        max: q.max,
        score: r.ans[q.id],
        human_relation: S.itemReviews?.[r.id]?.[q.id] || null,
      }));
    const language = S.languageReviews?.[r.id] || null;
    if (!category && !language && !items.some((x) => x.human_relation)) continue;
    if (!people.has(r.pid)) people.set(r.pid, 'group-' + (people.size + 1));
    rows.push({
      schema: 'fieldnotes-human-v1',
      study_group: phash(String(S.id)),
      participant_group: people.get(r.pid),
      split: reserved ? (m.useConsensus ? 'reserved_used_for_learning' : 'held_out') : 'development',
      comment: scrub(txt(r)),
      language_human: language,
      items,
      category_human: category,
      category_source: consensus ? 'coder_consensus' : category ? 'researcher' : null,
    });
  }
  return rows;
}
function trainingDialog() {
  const records = trainingRecords();
  const n = records.filter((x) => x.split === 'development').length;
  modal(`<h2>Export human reviews</h2><p>${n} development entries · ${records.length - n} reserved or validation entries. Human judgements only. Blank labels are unreviewed.</p>
   <p class="aiNotice">This local JSONL file contains screened comments, questions, scores and human decisions. Text can still identify people. Review your permissions and the file before sharing it. No model is trained by exporting.</p>
   <p class="note">Participant codes are grouped within this study. Keep reserved entries out of training. Test generalisation on separate studies.</p>
   <div class="bar"><button class="btn" onclick="closeM()">Cancel</button><button class="btn p" id="humanExport" ${records.length ? '' : 'disabled'}>Download JSONL</button></div>`);
  $('#humanExport').onclick = () => {
    saveFile('fieldnotes-human-reviews.jsonl', records.map((x) => JSON.stringify(x)).join('\n') + '\n');
    closeM();
  };
}
