// The interface. Every value taken from a file goes through esc() before it reaches innerHTML.
const $ = selector => document.querySelector(selector);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const view = $('#view');
// Everything that belongs to the loaded file. `reports` has no prototype: its keys are column names.
const fresh = () => ({ tab: 'summary', report: null, reports: Object.create(null), model: null, target: null, lab: {}, chat: [], convo: null });
const state = { ds: null, ...fresh() };

const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const percent = v => `${Math.round(100 * v)}%`;
const KINDS = { number: 'Numbers', category: 'Text', items: 'Lists' };
const firstOf = type => state.ds.cols.find(c => c.type === type);
const entries = col => tally(col.type === 'items' ? present(col.values).flatMap(listItems) : present(col.values));
const options = (values, selected, label = String) => values.map(v =>
  `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label(v))}</option>`).join('');
const table = (head, body) => `<div class="scroll"><table>
  <tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>
  ${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
const progress = (done, label) => `<progress value="${done}"></progress><p class="muted">Trying ${esc(label)}</p>`;
const setCurrent = (el, value) => value ? el.setAttribute('aria-current', value) : el.removeAttribute('aria-current');

// ---------- Views ----------

const intro = (title, text) => `<h2>${esc(title)}</h2><p class="lead">${esc(text)}</p>`;
const nextButton = (tab, label) => `<div class="next"><button data-go="${tab}">${label}</button></div>`;

// One plain sentence about a column.
function describeColumn(col, d, list) {
  if (col.type === 'number' && d.count) return `Usually around ${fmt(d.median)}. Goes from ${fmt(d.min)} to ${fmt(d.max)}.`;
  if (!list.length) return 'This column is empty.';
  return list[0][1] === 1 ? 'Every row has a different value.' : `Most common: ${list[0][0]} (${plural(list[0][1], 'row')}).`;
}

function summary() {
  const { ds } = state;
  const nums = ds.cols.filter(c => c.type === 'number'), names = nums.map(c => c.name);
  const missing = sum(ds.cols.map(c => c.values.length - present(c.values).length));
  const pairs = correlationPairs(ds).filter(p => Math.abs(p.r) >= .2).slice(0, 4);
  const main = firstOf('items') ?? ds.cols[0];
  const strength = r => r >= .7 ? 'Strong' : r >= .4 ? 'Medium' : 'Weak';

  view.innerHTML = `${intro(ds.name, 'Here is your data at a glance.')}
    ${statRow([['Rows', ds.rows], ['Columns', ds.cols.length], ['Empty cells', missing]], true)}
    <div class="grid">${insights(ds).slice(0, 4).map(t =>
      `<div class="card highlight reveal">${esc(t)}</div>`).join('')}</div>
    ${names.length > 1 ? `<div class="card reveal"><h3>Compare two columns</h3>
        <div class="row"><label>Left to right <select id="x">${options(names, pairs[0]?.a ?? names[0], pretty)}</select></label>
        <label>Bottom to top <select id="y">${options(names, pairs[0]?.b ?? names[1], pretty)}</select></label></div>
        <div id="scatter"></div></div>`
      : `<div class="card reveal"><h3>Most common in ${esc(pretty(main.name))}</h3>${hbars(entries(main).slice(0, 8))}</div>`}
    ${pairs.length ? `<div class="card reveal wide"><h3>What moves together</h3>${hbars(pairs.map(p =>
      [`${pretty(p.a)} and ${pretty(p.b)}`, Math.abs(p.r)]), strength)}</div>` : ''}
    <details class="card reveal"><summary>See the first 20 rows</summary>
      ${table(ds.cols.map(c => pretty(c.name)), Array.from({ length: Math.min(20, ds.rows) }, (_, i) => ds.cols.map(c => fmt(c.values[i]))))}</details>
    ${nextButton('columns', 'Next: look at each column')}`;

  if (names.length < 2) return;
  // the dots are coloured by the first column that sorts rows into a few groups
  const group = ds.cols.find(c => c.type === 'category' && distinct(c.values) <= 6);
  const groups = group ? tally(present(group.values)).map(t => t[0]) : [];
  const draw = () => {
    const x = $('#x').value, y = $('#y').value;
    const [across, up] = [x, y].map(name => nums.find(c => c.name === name).values);
    const points = across.map((v, i) => [v, up[i], Math.max(0, groups.indexOf(group?.values[i]))]).filter(complete).slice(0, 600);
    $('#scatter').innerHTML = plotXY(points, pretty(x), pretty(y)) + legend(groups);
  };
  $('#x').onchange = $('#y').onchange = draw;
  draw();
}

function columns() {
  const card = (col, index) => {
    const d = describe(col), list = entries(col);
    return `<article class="card reveal flip" data-col="${index}">
      <h3>${esc(pretty(col.name))}</h3>
      <span class="tag">${KINDS[col.type]}</span>${d.missing ? `<span class="tag">${d.missing} empty</span>` : ''}
      ${col.type === 'number' && d.count ? histogramBars(d) : hbars(list.slice(0, 4))}
      <p>${esc(describeColumn(col, d, list))}</p>
      <button type="button" class="soft">Open card</button>
    </article>`;
  };
  view.innerHTML = `${intro('Your columns', 'One card per column. Click a card to open it.')}
    <div class="grid">${state.ds.cols.map(card).join('')}</div>
    ${nextButton('predict', 'Next: make a prediction')}`;
}

function predict() {
  const { ds, report } = state;
  const items = firstOf('items');
  if (items && ds.cols.length === 1) return boughtTogether(items);
  const targets = ds.cols.filter(c => c.type !== 'items').map(c => c.name);
  const chosen = report ? report.target ?? '' : targets.at(-1);
  view.innerHTML = `${intro('Predict', 'Pick what you want to know. We try several models on your data and keep the best one.')}
    <div class="card row">
      <label>I want to predict <select id="target">${options(targets, chosen, pretty)}<option value="" ${chosen === '' ? 'selected' : ''}>Nothing, just group similar rows</option></select></label>
      <button id="run">Find the best model</button>
    </div>
    <div id="report" aria-live="polite"></div>
    ${nextButton('ask', 'Next: ask a question')}`;
  $('#run').onclick = train;
  $('#target').onchange = () => { state.report = null; $('#report').innerHTML = ''; };
  if (report) showReport();
}

// Each target is trained once per file and shared by the Predict, Models and Ask tabs.
// The promise is cached, so asking again while it is still training does not train twice.
function getReport(target, onProgress) {
  const { ds, reports } = state;
  reports[target] ??= (target ? recommendSupervised(ds, target, onProgress) : recommendClusters(ds, onProgress))
    .catch(error => { delete reports[target]; throw error; });
  return reports[target];
}

async function train() {
  const { ds } = state;
  const target = $('#target').value, button = $('#run'), box = $('#report');
  const show = (done, label) => box.innerHTML = `<div class="card">${progress(done, label)}</div>`;
  button.disabled = true;
  show(0, 'your data');
  try {
    const report = await getReport(target, show);
    if (ds !== state.ds || !box.isConnected) return; // user moved on while training
    Object.assign(state, { report, target: target || null });
    showReport();
  } catch (error) {
    box.innerHTML = `<div class="card" role="alert">${esc(error.message)}</div>`;
  }
  button.disabled = false;
}

// What each kind of result means, in everyday words. `fill` is how far round the coloured circle goes.
const share = v => Math.round(100 * v);
const TASK_WORDS = {
  classification: {
    graph: 'What it guessed for each real answer', meaning: 'how often it is right',
    fill: w => share(w.extra), headline: w => `It gets about ${share(w.extra)} out of 100 rows right`,
    short: m => `${share(m.extra)} in 100 right`,
  },
  regression: {
    graph: 'Guessed against real (dots on the dashed line are perfect)', meaning: 'how much of the ups and downs it explains',
    fill: w => share(Math.max(0, w.score)), headline: w => `Its guesses are usually off by about ${fmt(w.extra)}`,
    short: m => `Off by about ${fmt(m.extra)}`,
  },
  clustering: {
    graph: 'The groups it made', meaning: 'how clearly the groups are separated',
    fill: w => share(Math.max(0, w.score)), centre: w => w.k, headline: w => `Your rows fall into ${w.k} groups`,
    short: m => `${m.k} groups`,
  },
};

function showReport() {
  const r = state.report, w = r.winner, words = TASK_WORDS[r.task], fill = words.fill(w);
  // the model's own picture, with a caption saying what it is
  const how = key => {
    const picture = Diagrams.draw(r, key);
    return `<p class="muted caption">${picture.title}</p>${picture.graph()}`;
  };

  const rivals = r.results.filter(m => m !== w);
  $('#report').innerHTML = `
    <div class="card answer reveal">
      <div class="ring" style="--p:${fill}" title="${words.meaning}"><b>${words.centre?.(w) ?? `${fill}%`}</b></div>
      <div><span class="tag win">Best model: ${w.name}</span><h3>${words.headline(w)}</h3><p>${esc(w.why)}</p>
        <p class="muted">The coloured circle shows ${words.meaning}. Tested on ${plural(r.rows, 'row')}.</p></div>
    </div>
    <div class="card reveal"><h3>How it works on your data</h3>${how(w.key)}</div>
    <div class="card reveal"><h3>${words.graph}</h3>${Diagrams.outcome(r, w)}</div>
    ${r.task === 'clustering' ? '' : tryIt(r)}
    <div class="card reveal" id="rivals"><h3>Why not the other models?</h3>
      <p class="muted">Number 1 is the best model, ${w.name}, shown at the top. These are the rest, in order of test score. Pick one to see its chart.</p>
      <div class="hand" style="--n:${rivals.length}">${rivals.map((m, i) => `
        <button type="button" class="deal" style="--i:${i}" data-model="${m.key}" aria-expanded="false" aria-controls="dealt">
          <span class="place">${i + 2}</span>${icon(m.key)}
          <b>${m.name}</b><strong>${words.short(m)}</strong><span class="why">${esc(m.why)}</span>
        </button>`).join('')}</div>
      <div id="dealt" class="dealt" hidden></div>
    </div>`;
  reveal();

  // Picking a card draws that model's chart underneath; picking it again puts it away.
  $('#rivals').onclick = ({ target }) => {
    const more = target.closest('[data-more]'), card = target.closest('.deal');
    if (more) {
      state.model = more.dataset.more;
      return go('models');
    }
    if (!card) return;
    const open = card.getAttribute('aria-expanded') !== 'true', box = $('#dealt'), key = card.dataset.model;
    view.querySelectorAll('.deal').forEach(c => c.setAttribute('aria-expanded', open && c === card));
    box.hidden = !open;
    if (!open) return;
    box.innerHTML = `<h4>${esc(card.querySelector('b').textContent)}</h4>${how(key)}<button type="button" class="soft" data-more="${key}">More graphs and settings</button>`;
    box.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  const form = $('#predict');
  if (form) form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form), output = $('output');
    const guess = r.predict(r.features.map((_, i) => data.get(`f${i}`)));
    output.textContent = '';
    void output.offsetWidth; // restart the pop animation
    output.textContent = `${pretty(r.target)}: ${fmt(guess)}`;
  };
}

// Fields start with typical values, so one click already gives an answer.
function tryIt(r) {
  const field = (col, i) => {
    const known = present(col.values);
    return `<label>${esc(pretty(col.name))}${col.type === 'number'
      ? `<input name="f${i}" type="number" step="any" value="${middle(known)}">`
      : `<select name="f${i}">${options(tally(known).map(t => t[0]))}</select>`}</label>`;
  };
  return `<div class="card reveal"><h3>Try it</h3><p class="muted">Change any value, then press Predict.</p>
    <form id="predict" class="row">${r.features.map(field).join('')}<button>Predict</button></form><output></output></div>`;
}

function boughtTogether(col) {
  const rules = apriori(present(col.values).map(listItems)).slice(0, 6);
  view.innerHTML = `${intro('Bought together', 'There is no column to predict here, so we use Apriori, the method made for finding items that go together. Prediction and grouping models cannot say that one item leads to another.')}
    <div class="grid">${rules.map(x => `<div class="card reveal">
      <h3>${esc(x.from.join(' + '))} buyers also buy ${esc(x.to)}</h3>
      <div class="hbar" style="--label:0px"><span></span><i style="--v:${100 * x.confidence}%"></i><b>${share(x.confidence)} in 100</b></div>
      <p class="muted">${x.lift.toFixed(1)} times more often than the average shopper.</p></div>`).join('')
      || '<div class="card">No items are bought together often enough to report.</div>'}</div>
    ${nextButton('ask', 'Next: ask a question')}`;
}

// "What is a model?" gets an explanation. "Which model is best?" gets the same
// recommendation as the Predict and Models tabs.
async function modelReply({ q, explain, target: asked }) {
  if (explain) {
    const squash = text => text.toLowerCase().replace('neighbors', 'neighbours').replace(/\bknn\b/, 'nearest neighbours').replace(/[ -]/g, '');
    const named = CATALOG.find(m => squash(q).includes(squash(m.name))), goal = mainTarget();
    return { text: named
      ? `${named.name}: ${named.about} Ask "which model is best" to see how the models do on your data.`
      : `A model is a method that learns the pattern in your rows, then uses it to guess something it has not seen, such as ${goal ? pretty(goal) : 'a value'} for a new row. Linear regression, Decision tree and Random forest are examples. Ask "which model is best" to compare them on your data.` };
  }
  const target = asked === '' || targetsFor('both').includes(asked) ? asked : mainTarget();
  if (target === undefined) return { text: firstOf('items')
    ? 'Shopping lists have nothing to predict, so no models compete here: only Apriori fits. The Models tab shows what it found.'
    : 'This data has no column to predict, so there is no best model to pick.' };
  const r = await getReport(target), w = r.winner, regression = r.task === 'regression';
  const label = m => m.chosen ? `★ ${m.name}` : m.name;
  if (r.task === 'clustering') return {
    text: `For grouping similar rows the best one is ${w.name}. ${w.why}`,
    table: [['Method', 'Groups', 'How clear (up to 1)'], ...r.results.map(m => [label(m), m.k, m.score.toFixed(2)])],
  };
  const amount = m => regression ? fmt(m.extra) : percent(m.extra);
  const named = r.results.find(m => q.includes(m.name.toLowerCase())); // "why not random forest?"
  const best = `For ${pretty(r.target).toLowerCase()}, the best method is ${w.name}. ${regression ? `When I tested it on your rows, it was usually off by about ${amount(w)}.` : `When I tested it on your rows, it picked the right answer ${amount(w)} of the time.`}`;
  return {
    text: named && named !== w ? `${named.name}: ${named.why} ${best}` : `${best} ${w.why}`,
    table: [['Model', regression ? 'Off by about' : 'Right answers', 'Verdict'],
      ...r.results.map(m => [label(m), amount(m), m.chosen ? 'Best pick' : m.tied ? 'As good, but more complex' : 'Less accurate'])],
    chart: { bars: r.results.map(m => [m.name, regression ? m.extra : 100 * m.extra]), mark: w.name, unit: regression ? undefined : '%',
      caption: regression ? 'How far off each method usually is. A shorter bar is better. The best pick is highlighted.' : 'How often each method picks the right answer. A longer bar is better. The best pick is highlighted.' },
    notes: ['I split your rows into 5 parts. For each method I hid one part, trained on the other four, and checked its guesses on the hidden part. Then I repeated that for every part.', 'When two methods are almost equally good, I pick the simpler one, because it is easier to explain and less likely to just memorise your rows.'],
  };
}

// The assistant (ai.js): a small language model in the browser. Code computes the numbers; the model words them.
let thinking = false, priming = null, aiLoad = null, aiError = '', repaintAI = () => {};
const saved = key => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
const downloaded = () => (saved('ai-ready') ?? '').split(',');
const lockAsk = () => view.querySelectorAll('#ask, .chips').forEach(el => el.toggleAttribute('inert', thinking || priming !== null));

// The model reads a summary of the file once; after that each question only adds its own lines.
function prime() {
  const { ds } = state;
  priming ??= ready(ds).then(convo => { if (ds === state.ds) state.convo = convo; }).catch(() => {}).finally(() => {
    priming = null;
    lockAsk();
    repaintAI();
  });
  lockAsk();
  repaintAI();
  return priming;
}

// "Predict Species if Petal length is 5": the trained model gives the answer, typical values fill what was not said.
async function predictReply(question) {
  const asked = pickTarget(state.ds, question, mainTarget());
  const target = targetsFor('both').includes(asked) ? asked : mainTarget();
  if (!target) return null;
  const r = await getReport(target);
  return r.task === 'clustering' ? null : predictFacts(r, question);
}

function ask() {
  const questions = suggestions(state.ds);
  view.innerHTML = `${intro('Ask about your data', 'Type a question in everyday words, or tap a suggestion.')}
    <div class="card assistant" id="ai">
      <div class="ai-top"><b>AI assistant</b><span class="tag" id="ai-tag"></span></div>
      <div class="row">
        <label>Model<select id="ai-model"><option value="">Off: choose a model to start it</option>${AI_MODELS.map(m => `<option value="${m.id}">${m.name} (${m.note}, ${m.size})</option>`).join('')}</select></label>
      </div>
      <progress id="ai-progress" max="1" hidden></progress>
      <p class="muted" id="ai-status" aria-live="polite"></p>
    </div>
    <div class="card">
      <div id="chat" aria-live="polite"></div>
      <div class="chips">${questions.map(s => `<button type="button" class="soft">${esc(pretty(s))}</button>`).join('')}</div>
      <form class="ask-form" id="ask"><input aria-label="Your question" placeholder="Ask a question" autocomplete="off"><button>Ask</button></form>
    </div>`;
  const log = $('#chat'), input = $('#ask input');
  const [select, bar, status, tag] = ['#ai-model', '#ai-progress', '#ai-status', '#ai-tag'].map($);
  const back = saved('ai-model');
  select.value = Assistant.ready ? Assistant.model : downloaded().includes(back) ? back : '';

  const paintAI = () => {
    const on = Assistant.ready, usable = Assistant.supported(), model = AI_MODELS.find(m => m.id === select.value);
    tag.textContent = !usable ? 'Not available' : aiLoad || priming ? 'Starting' : on ? `On, ${model.name}` : 'Off';
    tag.classList.toggle('win', on && !priming);
    select.disabled = !usable || !!aiLoad || !!priming;
    bar.hidden = !aiLoad;
    if (aiLoad) bar.value = aiLoad.done;
    status.textContent = !usable ? 'This needs a recent Chrome or Edge, and the site opened from its web address, not from a file. The built-in answers still work.'
      : aiError || (aiLoad ? aiLoad.text : priming ? 'Reading your file…' : on ? 'Ask anything about this file. Numbers and predictions are computed from your rows, then put into words.'
        : !model ? 'Pick a model above to start the assistant. The first time, your browser fetches the model once (0.3 to 1.5 GB depending on the model) and keeps it, so later starts are quick. Your file is never sent anywhere.'
          : 'Your assistant is saved on this device. It starts the first time a question needs it (most are answered at once without it), so the page never pauses when you open this tab.');
    input.placeholder = on ? `Ask anything, or try: ${example(state.ds, mainTarget())}` : 'Ask a question';
  };
  repaintAI = paintAI;
  const start = async id => {
    aiError = '';
    if (!id) { Assistant.off(); state.convo = null; return paintAI(); }
    aiLoad = { done: 0, text: 'Getting ready…' };
    repaintAI();
    try {
      await Assistant.load(id, (done, text) => {
        aiLoad = { done, text: `${/fetch/i.test(text) ? 'Downloading the model (first time only)' : 'Starting the model on your graphics card'}: ${share(done)}%` };
        repaintAI();
      });
      save('ai-model', id);
      save('ai-ready', [...new Set([...downloaded(), id])].join(','));
      aiLoad = null;
      state.convo = null;
    } catch (error) {
      aiLoad = null;
      aiError = `Could not start the assistant: ${error.message}`;
      select.value = Assistant.ready ? Assistant.model : '';
    }
    repaintAI();
  };
  select.onchange = () => start(select.value);
  // A model that was downloaded before is NOT started when this page opens: its first start makes the graphics card stall the page for a while.
  // It starts the first time a question needs it (most questions are answered by the page itself and never do).

  const part = (title, t, chart) => `${title ? `<h4 class="sub">${esc(title)}</h4>` : ''}${chartHtml(chart)}${table(t[0].map(pretty), t.slice(1))}`;
  const how = list => list?.length ? `<details class="how"><summary>How was this worked out?</summary><ul>${list.map(n => `<li>${esc(n)}</li>`).join('')}</ul></details>` : '';
  const body = m => m.you ? esc(m.you)
    : `<p>${esc(m.ai ? m.text : pretty(m.text))}</p>${m.table ? part(m.title, m.table, m.chart) : chartHtml(m.chart)}${(m.more ?? []).map(x => part(x.title, x.table, x.chart)).join('')}${how(m.notes)}`;
  // a long answer is read from its first line, not its last
  const showFrom = el => el.parentElement.scrollTo({ top: el.offsetTop - el.parentElement.offsetTop, behavior: reduced ? 'auto' : 'smooth' });
  const show = m => {
    log.insertAdjacentHTML('beforeend', `<div class="msg${m.you ? ' you' : ''}${m.ai ? ' ai' : ''}">${body(m)}</div>`);
    showFrom(m.el = log.lastElementChild);
  };
  const repaint = message => {
    message.el.classList.toggle('ai', !!message.ai);
    message.el.innerHTML = body(message); // `el` follows the bubble, even if you changed tab meanwhile
    showFrom(message.el);
  };
  const send = async question => {
    const { ds } = state, waiting = !Assistant.ready && !aiLoad && !!select.value && Assistant.supported(); // downloaded before, starts when needed
    const useAI = (Assistant.ready || waiting) && !thinking && !/^(hi|hello|hey)\b/i.test(question);
    const asked = useAI ? followUp(ds, question, state.chat.findLast(m => m.you)?.you) : question; // what the model is asked
    const reply = answer(ds, asked);
    // The model is slow and will answer anything, so it is the last resort. Code answers whatever it can compute
    // (exactly, over every row, at once). Only a question the code cannot read goes to the model, and then only to be
    // turned into a plan that the code runs, or to be told apart from a question that is not about this file.
    const topical = aboutData(ds, asked, state.chat.some(m => m.you));
    // a prediction needs no language model: the trained models make it, and the answer comes with a graph
    const predicting = topical && (!reply.forecast || reply.nodate) && !reply.query && !reply.models && wantsPrediction(asked);
    // a question that names nothing in the file is declined here, at once: no model is started or asked for that
    const offTopic = useAI && !topical && !usable(reply) && !reply.models;
    const direct = !useAI || !!reply.models || predicting || usable(reply) || offTopic;
    const message = offTopic ? { text: outOfScope(ds) }
      : reply.models ? { text: 'Training the models…' }
      : predicting ? { text: 'Working it out…' }
      : direct ? reply : { text: waiting ? 'Starting the assistant, once. The page may pause for up to a minute while your graphics card gets ready…' : 'Working out what you mean…', ai: true };
    const turn = [{ you: question }, message];
    state.chat.push(...turn);
    turn.forEach(show);
    if (!reply.models && !predicting && direct) return;

    let facts = reply;
    if (reply.models) facts = await modelReply(reply.models).catch(error => ({ text: error.message }));
    else if (predicting) {
      facts = await predictReply(asked).catch(() => null) ?? reply;
      if (reply.nodate && facts !== reply && !/\b(if|when|given|assuming|is|=)\s*\d/.test(asked)) facts.text = `Your file has no dates, so I cannot forecast over time. Here is my guess for a typical row instead. ${facts.text}`;
    }
    if (direct) {
      Object.assign(message, facts, { ai: false });
      if (ds === state.ds) repaint(message);
      return;
    }

    thinking = true;
    lockAsk();
    if (waiting) {
      await new Promise(r => setTimeout(r, 60)); // let the message above reach the screen before the pause
      await start(select.value);
    }
    let checked = null, computed = null; // the model's words once they pass the check, or an answer the code computed from its plan
    try {
      // A question that names nothing in the file is declined by the page itself: asking the model costs seconds of graphics work, and the page freezes while it runs.
      const planned = topical ? await plan(ds, asked).catch(() => null) : null;
      const runnable = Query.accept(ds, asked, planned); // only a plan that the question itself backs is run
      if (!topical) computed = { text: outOfScope(ds) };
      else if (runnable) computed = Query.execute(ds, runnable);
      else if (planned?.task === 'none') computed = null; // the question names something in the file, so "none" is probably a slip: show what the code has
      else if (planned && planned.task !== 'describe') computed = reply.miss || reply.generic ? { text: outOfScope(ds) } : null; // a guess the question does not back is not run
      else {
        if (!state.convo) await prime(); // the file summary is read once, the first time it is needed
        if (state.convo) {
          Object.assign(message, { text: 'Thinking…' });
          const { text, convo } = await converse(state.convo, asked, '', t => {
            message.text = t;
            message.el.querySelector('p')?.replaceChildren(t);
          });
          if (ds === state.ds) state.convo = convo; // the model keeps what it said, so the next question stays quick
          if (text.trim() && grounded(text, convo[0].content)) checked = text;
        }
      }
    } catch {
      state.convo = null; // the model stopped: the next question starts its reading again
    }
    if (computed) Object.assign(message, computed, { ai: false });
    else if (checked) message.text = checked;
    else Object.assign(message, facts, { ai: false }); // the computed answer is always there as the fallback
    thinking = false;
    lockAsk();
    if (ds === state.ds) repaint(message);
  };
  show({ text: `Hi! I have read all ${plural(state.ds.rows, 'row')} of ${state.ds.name}. What would you like to know?` });
  state.chat.forEach(show);
  paintAI();
  lockAsk();
  $('#ask').onsubmit = event => {
    event.preventDefault();
    if (input.value.trim()) send(input.value.trim());
    input.value = '';
  };
  view.querySelectorAll('.chips button').forEach((b, i) => b.onclick = () => send(pretty(questions[i])));
}

// ---------- Motion ----------

function countUp(el) {
  const end = Number(el.dataset.count), start = performance.now();
  const step = now => {
    const t = Math.max(0, Math.min(1, (now - start) / 600));
    el.textContent = fmt(Math.round(end * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Cards fade up as they scroll into view; bars and numbers start at that moment.
const observer = new IntersectionObserver(found => found.filter(e => e.isIntersecting).forEach(({ target }, i) => {
  target.style.transitionDelay = `${Math.min(i, 4) * 60}ms`; // capped so long pages never lag
  target.classList.add('in');
  if (!reduced) target.querySelectorAll('[data-count]').forEach(countUp);
  observer.unobserve(target);
}), { threshold: .08 });
const reveal = () => view.querySelectorAll('.reveal:not(.in)').forEach(el => observer.observe(el));

function movePill() {
  const active = $('#tabs [aria-current]'), pill = $('#pill');
  if (!active) return;
  const first = !pill.style.width; // place it without sliding in from the edge
  if (first) pill.style.transition = 'none';
  Object.assign(pill.style, { width: `${active.offsetWidth}px`, transform: `translateX(${active.offsetLeft}px)` });
  if (first) { void pill.offsetWidth; pill.style.transition = ''; }
}

// ---------- Shell ----------

const VIEWS = { summary, columns, predict, models, ask };
const markTab = tab => $('#tabs').querySelectorAll('button').forEach(b => setCurrent(b, b.dataset.view === tab && 'page'));
const toTop = () => scrollTo({ top: 0, behavior: 'instant' });

function go(tab) {
  closeLanding(); // a file dropped on the glass goes straight to its summary
  const order = Object.keys(VIEWS), direction = order.indexOf(tab) >= order.indexOf(state.tab) ? 1 : -1;
  state.tab = tab;
  $('#start').hidden = true;
  view.hidden = $('#tabs').hidden = false;
  markTab(tab);
  movePill();
  toTop();
  try {
    VIEWS[tab]();
  } catch (error) { // an unusual file must never leave a half-drawn page
    console.error(error);
    view.innerHTML = `<div class="card" role="alert">This page could not be drawn from your file: ${esc(error.message)}</div>`;
  }
  reveal();
  // the new page fades in from the side you are moving toward
  if (!reduced) view.animate([{ opacity: 0, translate: `${direction * 16}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: 'ease-out' });
}

function load(ds) {
  Object.assign(state, fresh(), { ds });
  $('#error').textContent = '';
  go('summary');
}

async function loadFile(file) {
  if (!file) return;
  try {
    if (file.size > 25e6) throw new Error('That file is over 25 MB. Try a smaller one.');
    if (file.size > 2e6) { // reading a big file keeps the page busy for a few seconds, so say so first
      $('#error').textContent = `Reading your file (${(file.size / 1e6).toFixed(1)} MB). This can take a few seconds…`;
      await new Promise(done => requestAnimationFrame(() => setTimeout(done, 30))); // let the message reach the screen
    }
    const { header, body } = parseCSV(await file.text());
    load(makeDataset(file.name, header, body));
  } catch (error) {
    $('#error').textContent = error.message;
    showStart();
  }
}

// The start screen. The tabs stay once data is loaded, so going back never strands your work.
function showStart() {
  closeLanding();
  $('#start').hidden = false;
  view.hidden = true;
  $('#tabs').hidden = !state.ds;
  markTab(null);
  $('#pill').style.width = ''; // no tab is the current page here
  toTop();
}

// Home is the start screen, where files are added. The logo goes back to the landing page.
$('.home').onclick = showStart;
$('.brand').onclick = event => { event.preventDefault(); showStart(); openLanding(); };
$('#tabs').onclick = event => event.target.dataset.view && go(event.target.dataset.view);
view.onclick = event => {
  const card = event.target.closest('[data-col]');
  if (event.target.dataset.go) go(event.target.dataset.go);
  else if (card) openColumn(Number(card.dataset.col), card);
};
// Things that stick below the header need its real height: it grows when its parts wrap.
new ResizeObserver(([entry]) => document.documentElement.style.setProperty('--head', `${entry.target.offsetHeight}px`)).observe($('header'));

// The header steps aside while you scroll down, so a full-page snip is not stamped with it.
let lastScroll = 0;
addEventListener('scroll', () => {
  if (Math.abs(scrollY - lastScroll) < 6) return;
  $('header').classList.toggle('away', scrollY > lastScroll && scrollY > 80);
  lastScroll = scrollY;
}, { passive: true });

const profile = $('#profile');
profile.onclick = event => (event.target === profile || event.target.closest('.close')) && profile.close();
profile.onclose = () => document.body.append($('#trail'));
$('#file').onchange = event => { loadFile(event.target.files[0]); event.target.value = ''; };
$('#start').onclick = event => {
  const button = event.target.closest('[data-sample]');
  if (button) load(sample(button.dataset.sample));
};
addEventListener('resize', movePill);
document.fonts?.ready.then(movePill);
document.fonts?.addEventListener('loadingdone', movePill); // the web font arrives after the page

const drop = $('#drop');
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(type => addEventListener(type, event => {
  event.preventDefault();
  drop.classList.toggle('over', type === 'dragenter' || type === 'dragover');
  if (type === 'drop') loadFile(event.dataTransfer.files[0]);
}));
