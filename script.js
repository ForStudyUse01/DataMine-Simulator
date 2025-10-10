// State
const appState = {
  theme: 'dark',
  data: [],
  columns: [],
  logs: [],
  algoResults: [],
};

// Utilities
function log(message){
  const ts = new Date().toISOString();
  appState.logs.push(`[${ts}] ${message}`);
}

function setTheme(mode){
  const root = document.documentElement;
  if(mode === 'light'){
    root.classList.add('light');
    appState.theme = 'light';
  } else {
    root.classList.remove('light');
    appState.theme = 'dark';
  }
  localStorage.setItem('theme', appState.theme);
}

function toggleTheme(){
  setTheme(appState.theme === 'dark' ? 'light' : 'dark');
}

function csvToArray(text, delimiter = ','){
  const rows = text.replace(/\uFEFF/g,'').trim().split(/\r?\n/);
  return rows.map(r => {
    // naive CSV split, handles quoted commas minimally
    const result = [];
    let current = '';
    let inQuotes = false;
    for(let i=0;i<r.length;i++){
      const c = r[i];
      if(c === '"'){
        inQuotes = !inQuotes;
      } else if(c === delimiter && !inQuotes){
        result.push(current);
        current = '';
      } else {
        current += c;
      }
    }
    result.push(current);
    return result.map(v => v.trim());
  });
}

function detectDelimiter(sample){
  if(sample.indexOf('\t') !== -1) return '\t';
  if(sample.indexOf(';') !== -1) return ';';
  return ',';
}

function buildPreviewTable(columns, data){
  const table = document.getElementById('preview-table');
  table.innerHTML = '';
  if(columns.length === 0) return;
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  columns.forEach(c => {
    const th = document.createElement('th');
    th.textContent = c;
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  const tbody = document.createElement('tbody');
  data.slice(0, 10).forEach(row => {
    const tr = document.createElement('tr');
    columns.forEach(c => {
      const td = document.createElement('td');
      td.textContent = row[c] ?? '';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(thead);
  table.appendChild(tbody);
}

function toNumberOrNull(v){
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function summarize(columns, data){
  const statsContainer = document.getElementById('summary-stats');
  statsContainer.innerHTML = '';
  if(!columns.length){ return; }
  columns.forEach(c => {
    const values = data.map(r => r[c]).filter(v => v !== '' && v != null);
    const nums = values.map(toNumberOrNull).filter(v => v != null);
    const missing = data.length - values.length;
    let mean = '-';
    let median = '-';
    if(nums.length){
      const sum = nums.reduce((a,b)=>a+b,0);
      mean = (sum/nums.length).toFixed(3);
      const sorted = [...nums].sort((a,b)=>a-b);
      const mid = Math.floor(sorted.length/2);
      median = sorted.length % 2 ? sorted[mid] : ((sorted[mid-1]+sorted[mid])/2);
      median = Number(median).toFixed(3);
    }
    const card = document.createElement('div');
    card.className = 'stat';
    card.innerHTML = `<strong>${c}</strong><div>Mean: ${mean}</div><div>Median: ${median}</div><div>Missing: ${missing}</div>`;
    statsContainer.appendChild(card);
  });
}

function parseCSVFile(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      try{
        const text = String(reader.result);
        const delim = detectDelimiter(text.slice(0, 2000));
        const rows = csvToArray(text, delim);
        const header = (rows[0]||[]).map(h=>h||'col_'+Math.random().toString(36).slice(2,6));
        const dataRows = rows.slice(1).filter(r => r.some(v => v && v.trim() !== ''));
        const data = dataRows.map(r => Object.fromEntries(header.map((h, i) => [h, r[i]])));
        resolve({ columns: header, data });
      }catch(err){
        reject(err);
      }
    };
    reader.readAsText(file);
  });
}

// Algorithm simulations (simplified)
function simulateKMeans(rows, k=3){
  const start = performance.now();
  const points = rows.map((r,i)=>({
    x: Number(Object.values(r)[0]) || Math.random()*5,
    y: Number(Object.values(r)[1]) || Math.random()*5,
  }));
  const centroids = Array.from({length:k}, (_,i)=>({x:Math.random()*5, y:Math.random()*5}));
  const assignments = points.map(()=>Math.floor(Math.random()*k));
  const inertia = points.reduce((acc,p,i)=>{
    const c = centroids[assignments[i]];
    const d = Math.hypot(p.x-c.x,p.y-c.y);
    return acc + d*d;
  },0);
  const runtime = Math.max(5, Math.round(performance.now()-start));
  const score = Math.max(0, 1 - Math.tanh(inertia/100));
  return { name:'K-Means', score, runtime, points, assignments, k };
}

function simulateAgglomerative(rows){
  const start = performance.now();
  const clusters = Math.max(2, Math.round(Math.log2(rows.length+2)));
  const runtime = Math.max(5, Math.round(performance.now()-start)+clusters*3);
  const score = Math.min(1, 0.5 + clusters/20);
  return { name:'Agglomerative', score, runtime, clusters };
}

function simulateDivisive(rows){
  const start = performance.now();
  const splits = Math.max(1, Math.round(Math.log(rows.length+2)));
  const runtime = Math.max(5, Math.round(performance.now()-start)+splits*4);
  const score = Math.min(1, 0.45 + splits/18);
  return { name:'Divisive', score, runtime, splits };
}

function simulateDecisionTree(rows){
  const start = performance.now();
  const depth = Math.max(2, Math.round(Math.log2((rows.length||50))))
  const runtime = Math.max(5, Math.round(performance.now()-start)+depth*2);
  const score = Math.min(1, 0.7 + (10-depth)/40);
  return { name:'Decision Tree', score, runtime, depth };
}

function simulateRandomForest(rows){
  const start = performance.now();
  const trees = 20;
  const runtime = Math.max(10, Math.round(performance.now()-start)+trees);
  const score = 0.75 + Math.random()*0.15;
  return { name:'Random Forest', score: Math.min(0.92, score), runtime, trees };
}

function simulateLinearRegression(rows){
  const start = performance.now();
  const coeffs = { intercept: 1.5, beta1: 0.8 };
  const runtime = Math.max(3, Math.round(performance.now()-start)+5);
  const r2 = 0.6 + Math.random()*0.3;
  return { name:'Linear Regression', score: r2, runtime, coeffs };
}

function simulateApriori(transactions, minSupport=0.2){
  const itemCounts = new Map();
  transactions.forEach(t => {
    const unique = Array.from(new Set(t));
    unique.forEach(item => itemCounts.set(item, (itemCounts.get(item)||0)+1));
  });
  const n = transactions.length || 1;
  const freq = Array.from(itemCounts.entries())
    .map(([item, count]) => ({ item, support: count/n }))
    .filter(it => it.support >= minSupport)
    .sort((a,b)=>b.support-a.support)
    .slice(0, 10);
  const rules = [];
  for(let i=0;i<freq.length-1;i++){
    const a = freq[i]; const b = freq[i+1];
    const conf = Math.min(0.95, 0.5 + Math.random()*0.5);
    rules.push({ from: a.item, to: b.item, support: Number((a.support+b.support)/2).toFixed(2), confidence: conf.toFixed(2) });
  }
  return { name:'Apriori', rules };
}

// Charts
let scoreChart, runtimeChart;
const cardChartMap = new WeakMap();
function renderScatter(canvas, result){
  const ctx = canvas.getContext('2d');
  const colors = ['#7c5cff','#4ade80','#f59e0b','#ef4444','#22c55e','#06b6d4'];
  const data = (result.points||[]).map((p,i)=>({x:p.x,y:p.y, r:4, c: colors[(result.assignments?.[i]??0)%colors.length]}));
  const dataset = {
    datasets:[{
      label:`${result.name} points`,
      data: data.map(d=>({x:d.x,y:d.y})),
      pointBackgroundColor: data.map(d=>d.c),
      showLine:false,
    }]
  };
  return new Chart(ctx, { type:'scatter', data: dataset, options:{ responsive:true, plugins:{legend:{display:false}} } });
}

function renderAlgoTable(tableEl, rules){
  tableEl.innerHTML = '';
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Rule</th><th>Support</th><th>Confidence</th></tr>';
  const tbody = document.createElement('tbody');
  rules.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.from} ⇒ ${r.to}</td><td>${r.support}</td><td>${r.confidence}</td>`;
    tbody.appendChild(tr);
  });
  tableEl.appendChild(thead);
  tableEl.appendChild(tbody);
}

function upsertDashboardCharts(){
  const labels = appState.algoResults.map(r=>r.name);
  const scores = appState.algoResults.map(r=>Number((r.score*100).toFixed(1)));
  const runtimes = appState.algoResults.map(r=>r.runtime);
  const sctx = document.getElementById('score-chart').getContext('2d');
  const rctx = document.getElementById('runtime-chart').getContext('2d');
  if(scoreChart) scoreChart.destroy();
  if(runtimeChart) runtimeChart.destroy();
  scoreChart = new Chart(sctx, { type:'bar', data:{ labels, datasets:[{ label:'Score (%)', data:scores, backgroundColor:'#7c5cff' }]}, options:{ scales:{ y:{ beginAtZero:true, max:100 } } }});
  runtimeChart = new Chart(rctx, { type:'bar', data:{ labels, datasets:[{ label:'Runtime (ms)', data:runtimes, backgroundColor:'#06b6d4' }]}, options:{ scales:{ y:{ beginAtZero:true } } }});
}

// Predictive form
function buildPredictForm(columns){
  const form = document.getElementById('predict-form');
  form.innerHTML = '';
  columns.forEach(c => {
    const wrap = document.createElement('label');
    wrap.innerHTML = `${c}<input type="text" name="${c}" placeholder="Enter ${c}">`;
    form.appendChild(wrap);
  });
  // Focus the first input for faster data entry
  const first = form.querySelector('input');
  if(first){
    setTimeout(()=> first.focus(), 0);
  }
}

function runPrediction(){
  const form = document.getElementById('predict-form');
  const inputs = Array.from(form.querySelectorAll('input'));
  const nums = inputs.map(i => Number(i.value)).filter(v => Number.isFinite(v));
  const result = nums.reduce((a,b)=>a+b, 0) * 0.5 + 1.2; // simple linear formula
  const out = document.getElementById('predict-result');
  out.textContent = `Predicted value: ${result.toFixed(3)}`;
  log('Ran prediction');
}

// Download helpers
function download(filename, content, type='text/plain'){
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function toCSV(columns, data){
  const esc = v => {
    if(v==null) return '';
    const s = String(v);
    if(/[",\n]/.test(s)) return '"'+s.replace(/"/g,'""')+'"';
    return s;
  };
  const header = columns.join(',');
  const rows = data.map(r => columns.map(c => esc(r[c])).join(','));
  return [header, ...rows].join('\n');
}

// Sample datasets (lightweight)
const Samples = {
  iris: `sepal_length,sepal_width,petal_length,petal_width,species\n5.1,3.5,1.4,0.2,setosa\n4.9,3.0,1.4,0.2,setosa\n6.2,3.4,5.4,2.3,virginica\n5.9,3.0,5.1,1.8,virginica\n5.5,2.3,4.0,1.3,versicolor\n6.5,2.8,4.6,1.5,versicolor` ,
  sales: `spend_tv,spend_radio,spend_social,revenue\n10,8,4,25\n12,7,5,28\n15,10,6,34\n18,12,8,40\n20,15,10,47` ,
  basket: `items\nMilk;Bread;Butter\nBread;Butter\nMilk;Eggs\nBread;Eggs;Butter\nMilk;Bread`
};

function loadSample(name){
  const text = Samples[name];
  if(!text) return;
  const delim = ','; // CSV for all; basket uses semicolon within a single column
  const rows = csvToArray(text, delim);
  const columns = rows[0];
  const data = rows.slice(1).map(r => Object.fromEntries(columns.map((h,i)=>[h, r[i]])));
  appState.columns = columns;
  appState.data = data;
  buildPreviewTable(columns, data);
  summarize(columns, data);
  buildPredictForm(columns);
  log(`Loaded sample: ${name}`);
}

// Event wiring
function init(){
  document.getElementById('year').textContent = String(new Date().getFullYear());
  // Theme
  const persisted = localStorage.getItem('theme');
  setTheme(persisted || 'dark');
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
  document.getElementById('theme-toggle-top').addEventListener('click', toggleTheme);
  // Sidebar
  const sidebar = document.getElementById('sidebar');
  const toggleBtn = document.getElementById('sidebar-open');
  const closeBtn = document.getElementById('sidebar-close');
  function setSidebar(open){
    if(open){
      sidebar.classList.add('open');
      toggleBtn.classList.add('active');
    } else {
      sidebar.classList.remove('open');
      toggleBtn.classList.remove('active');
    }
    const expanded = open ? 'true' : 'false';
    sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
    toggleBtn.setAttribute('aria-expanded', expanded);
    closeBtn.setAttribute('aria-expanded', expanded);
  }
  toggleBtn.addEventListener('click', ()=> setSidebar(!sidebar.classList.contains('open')));
  closeBtn.addEventListener('click', ()=> setSidebar(false));
  document.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape') setSidebar(false);
  });
  // Open sidebar by default on desktop widths for alignment
  if(window.matchMedia('(min-width: 801px)').matches){
    const sidebar = document.getElementById('sidebar');
    const toggleBtn = document.getElementById('sidebar-open');
    sidebar.classList.add('open');
    toggleBtn.classList.remove('active');
    sidebar.setAttribute('aria-hidden','false');
    toggleBtn.setAttribute('aria-expanded','true');
  }

  // Upload
  document.getElementById('file-input').addEventListener('change', async (e)=>{
    const file = e.target.files?.[0];
    if(!file) return;
    try{
      const { columns, data } = await parseCSVFile(file);
      appState.columns = columns;
      appState.data = data;
      buildPreviewTable(columns, data);
      summarize(columns, data);
      buildPredictForm(columns);
      log(`Loaded file: ${file.name}`);
    }catch(err){
      alert('Failed to parse file. Ensure it is a valid CSV/TSV.');
      console.error(err);
    }
  });

  document.getElementById('use-sample-iris').addEventListener('click', (e)=>{ e.preventDefault(); loadSample('iris'); });
  document.getElementById('use-sample-sales').addEventListener('click', (e)=>{ e.preventDefault(); loadSample('sales'); });
  document.getElementById('use-sample-basket').addEventListener('click', (e)=>{ e.preventDefault(); loadSample('basket'); });

  // Wire challenge dataset buttons in the challenges section
  document.querySelectorAll('.btn.load-dataset').forEach(btn => {
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      const ds = btn.getAttribute('data-ds');
      loadSample(ds);
      // focus the first predict input if present
      const firstInput = document.querySelector('#predict-form input');
      if(firstInput) firstInput.focus();
    });
  });

  // Algorithms run buttons
  document.querySelectorAll('.card.algo').forEach(card => {
    const runBtn = card.querySelector('.run-btn');
    if(!runBtn) return;
    runBtn.addEventListener('click', ()=>{
      const algo = card.dataset.algo;
      let result;
      const rows = appState.data;
      const startLen = appState.algoResults.length;
      if(algo === 'kmeans'){
        const k = Number(card.querySelector('.input-k')?.value || 3);
        result = simulateKMeans(rows, k);
        const canvas = card.querySelector('canvas.algo-chart');
        if(canvas){
          const existing = cardChartMap.get(canvas);
          if(existing && typeof existing.destroy === 'function') existing.destroy();
          const chart = renderScatter(canvas, result);
          cardChartMap.set(canvas, chart);
        }
      } else if(algo === 'agglomerative'){
        result = simulateAgglomerative(rows);
      } else if(algo === 'divisive'){
        result = simulateDivisive(rows);
      } else if(algo === 'decision-tree'){
        result = simulateDecisionTree(rows);
      } else if(algo === 'random-forest'){
        result = simulateRandomForest(rows);
      } else if(algo === 'linear-regression'){
        result = simulateLinearRegression(rows);
      } else if(algo === 'apriori'){
        const table = card.querySelector('table.algo-table');
        const support = Number(card.querySelector('.input-support')?.value || 0.2);
        const transactions = (rows.length? rows.map(r => String(Object.values(r)[0]).split(';').map(s => s.trim())) : [['Milk','Bread'],['Bread','Butter'],['Milk','Butter']]);
        result = simulateApriori(transactions, support);
        if(table){ renderAlgoTable(table, result.rules); }
      }
      if(result){
        appState.algoResults = appState.algoResults.filter(r => r.name !== result.name).concat([result]);
        upsertDashboardCharts();
        const out = card.querySelector('.algo-output');
        if(out){ out.textContent = `${result.name} — score ${(result.score*100||0).toFixed(1)}%, runtime ${result.runtime||0} ms`; }
        log(`Ran ${result.name}`);
      }
    });
  });

  document.getElementById('refresh-dashboard').addEventListener('click', upsertDashboardCharts);
  document.getElementById('download-dashboard').addEventListener('click', ()=>{
    const canvases = [document.getElementById('score-chart'), document.getElementById('runtime-chart')];
    canvases.forEach((c, i)=>{
      const url = c.toDataURL('image/png');
      const a = document.createElement('a'); a.href = url; a.download = `dashboard-${i+1}.png`; a.click();
    });
  });

  document.getElementById('predict-run').addEventListener('click', (e)=>{ e.preventDefault(); runPrediction(); });
  // Allow Enter key in predict form to trigger prediction cleanly
  const predictForm = document.getElementById('predict-form');
  predictForm.addEventListener('submit', (e)=>{ e.preventDefault(); runPrediction(); });

  document.getElementById('download-processed').addEventListener('click', ()=>{
    if(!appState.columns.length) return alert('No data loaded');
    download('processed.csv', toCSV(appState.columns, appState.data), 'text/csv');
  });
  document.getElementById('download-log').addEventListener('click', ()=>{
    download('results-log.txt', appState.logs.join('\n'));
  });
}

document.addEventListener('DOMContentLoaded', init);


