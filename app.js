'use strict';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const modal = $('#modal');
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${symbols[name]}</svg>`;
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const topicIcons = {
  system: 'Layers', check: 'ShieldCheck', control: 'RadioTower', motion: 'Route',
  battery: 'BatteryFull', charge: 'BatteryCharging', service: 'Wrench', chassis: 'Cog',
  quality: 'ClipboardCheck', storage: 'Truck', travel: 'Gauge', payload: 'Weight',
  endurance: 'Clock3', protection: 'Shield', winter: 'Snowflake', workshop: 'Warehouse'
};
const specTopics = new Set(['travel', 'payload', 'endurance', 'protection']);
// Кілька видань однієї моделі потрапляють до спільної добірки.
const modelSources = [
  ['Воля-Е', 'S04'], ['Гулівер', 'S09'], ['Змій · комплекс очищення', 'S07'],
  ['Змій логістичний', 'S08', 'S13'], ['КНЛР', 'S25'], ['Лють', 'S01'],
  ['Мангал', 'S16'], ['Рись PRO', 'S11', 'S12'], ['Тарган 2К', 'S02'],
  ['Тарган 200', 'S32'], ['D-21-12R', 'S19'], ['NUMO', 'S21'], ['SIRKO-S1', 'S10'],
  ['TerMIT', 'S14'], ['TerMIT 2.0', 'S17'], ['ZMIY DROID 12.7', 'S20']
];
const tile = topic => `<span class="tile ${topic}">${icon(topicIcons[topic])}</span>`;
const qty = (n, one, few, many) => {
  const units = n % 10;
  const word = (n % 100 >= 11 && n % 100 <= 14) ? many : (units === 1 ? one : (units >= 2 && units <= 4 ? few : many));
  return `${n} ${word}`;
};
const questions = n => qty(n, 'запитання', 'запитання', 'запитань');
const themes = n => qty(n, 'тема', 'теми', 'тем');
const storageKey = 'nrk.training.v2.' + location.pathname.replace(/index[.]html$/, '');
let bank, byId, topics, ordered;
let state = {answers: {}, study: null, repeat: null, exam: null};
const mistakes = () => ordered.filter(id => state.answers[id] === false);
const unseen = () => ordered.filter(id => !(id in state.answers));
const mastered = ids => ids.filter(id => state.answers[id] === true).length;
const exact = (q, picked) => picked.length === q.correct.length && q.correct.every(x => picked.includes(x));
const validPick = (q, picked) => Array.isArray(picked) && new Set(picked).size === picked.length &&
  (q.type === 'multiple' || picked.length <= 1) && picked.every(id => q.options.some(o => o.id === id));

function unavailable() {
  $('#warning').hidden = false;
  $('#save-note').hidden = true;
}
function read(key) {
  try { return localStorage.getItem(key); } catch { unavailable(); }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { unavailable(); }
}
function save() {
  write(storageKey, JSON.stringify(state));
}
function restore() {
  let saved;
  try { saved = JSON.parse(read(storageKey)); } catch { return; }
  // У 2.2.0 збережено всі ідентифікатори й ключі попередніх випусків.
  if (!saved || !(saved.version === bank.version ||
    (bank.version === '2.2.0' && ['2.0.0','2.1.0'].includes(saved.version)))) return;
  for (const id of ordered) {
    if (typeof saved.answers?.[id] === 'boolean') state.answers[id] = saved.answers[id];
  }
  for (const key of ['study', 'repeat']) {
    const s = saved[key];
    if (!s || !Array.isArray(s.ids) || !s.ids.every(id => byId.has(id)) ||
      new Set(s.ids).size !== s.ids.length || !Number.isInteger(s.i) ||
      s.i < 0 || s.i >= s.ids.length || !Array.isArray(s.picked) || typeof s.checked !== 'boolean') continue;
    const q = byId.get(s.ids[s.i]);
    if (validPick(q, s.picked) && (!s.checked || s.picked.length)) {
      state[key] = {ids: s.ids, i: s.i, picked: s.picked, checked: s.checked};
      if (key === 'study' && ['models','library'].includes(s.origin)) state[key].origin = s.origin;
    }
  }
  const e = saved.exam;
  if (e && Array.isArray(e.ids) && e.ids.length === examSize && new Set(e.ids).size === examSize &&
      Array.isArray(e.picks) && e.picks.length === examSize && typeof e.done === 'boolean' &&
      Number.isInteger(e.i) && e.i >= 0 && e.i < examSize &&
      e.ids.every((id,i) => byId.has(id) && validPick(byId.get(id), e.picks[i]) &&
        (e.picks[i].length || (!e.done && i >= e.i)))) {
    state.exam = {ids:e.ids, picks:e.picks, i:e.i, done:e.done};
  }
}

function palette(dark) {
  document.documentElement.dataset.palette = dark ? 'dark' : 'light';
  const button = $('#theme');
  button.innerHTML = icon(dark ? 'Sun' : 'Moon');
  button.title = dark ? 'Світла тема' : 'Темна тема';
  button.setAttribute('aria-label',button.title);
  $('meta[name="theme-color"]').content = dark ? '#111c2d' : '#ffffff';
}
document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
palette(read('nrk.palette') === 'dark');
$('#theme').onclick = () => {
  palette(document.documentElement.dataset.palette !== 'dark');
  write('nrk.palette', document.documentElement.dataset.palette);
};

function updateHeader(repeat) {
  const total = ordered.length, good = mastered(ordered), bad = mistakes().length;
  $('#amount').textContent = `${good} із ${total}`;
  $('#arc').setAttribute('stroke-dasharray', `${good / total * 100} 100`);
  $('#count').textContent = bad;
  $('#count').classList.toggle('nonzero', bad > 0);
  $('#reset').hidden = !Object.keys(state.answers).length && !state.study && !state.repeat && !state.exam;
  const catalog = location.hash === '#library';
  const exam = location.hash === '#exam';
  $('#exam-tab').setAttribute('aria-current', exam ? 'page' : 'false');
  $('#library-tab').setAttribute('aria-current', catalog ? 'page' : 'false');
  $('#home-tab').setAttribute('aria-current', repeat || catalog || exam ? 'false' : 'page');
  $('#errors-tab').setAttribute('aria-current', repeat ? 'page' : 'false');
}

function go(route) {
  if (location.hash === '#' + route) render();
  else location.hash = route;
}
function start(ids, key = 'study', origin = null) {
  if (!ids.length) return;
  state[key] = {ids, i: 0, picked: [], checked: false};
  if (origin) state[key].origin = origin;
  save();
  go(key);
}
function openGroup(ids, origin) {
  if (state.study?.origin === origin && state.study.ids.join() === ids.join()) go('study');
  else start(ids,'study',origin);
}
function meter(n, total) {
  return `<span class="track"><span style="width:${100*n/total}%"></span></span>`;
}
function home() {
  const course = state.study;
  const left = unseen();
  const continuing = course || (left.length && left.length < ordered.length);
  const label = continuing ? 'Продовжити навчання' : (left.length ? 'Почати навчання' : 'Повторити курс');
  const queue = course?.ids ?? (left.length ? left : ordered);
  const topicCount = new Set(queue.map(id => byId.get(id).topic)).size;
  const summary = course ? `Запитання ${course.i + 1} з ${queue.length}` : questions(queue.length);
  main.innerHTML = `
    <section class="hero">
      <div class="blueprint" aria-hidden="true">
        <i></i><i></i><i></i><i></i>
        <img class="rover" src="rover.jpg" alt="" fetchpriority="high">
      </div>
      <div class="intro">
        <div class="kicker"><span class="slashes" aria-hidden="true"></span>Наземні роботизовані комплекси</div>
        <h1>Безпечна експлуатація<br>та обслуговування НРК</h1>
        <div class="stats"><span>${icon('Layers')}${themes(topicCount)}</span><em></em><span>${icon('CircleHelp')}${summary}</span></div>
        <button class="yellow" id="begin">${label} ${icon('ArrowRight')}</button>
      </div>
    </section>
    <section aria-labelledby="topics-title">
      <div class="section-bar topic-bar"><h2 id="topics-title">Теми навчання</h2>
        <div class="topic-tools">
          <a href="#models" id="models" class="outline">${icon('Gauge')}ТТХ за моделлю</a>
          <button class="outline" id="choose">${icon('SlidersHorizontal')}Вибрати теми</button>
        </div>
      </div>
      <div class="grid">
      ${topics.map(([id, title, ids]) => {
        const n = mastered(ids);
        return `<button class="topic" data-topic="${id}">
          ${tile(id)}<span class="topic-body"><strong>${esc(title)}</strong>
          <span class="topic-meter">${meter(n, ids.length)}<span>${n} з ${ids.length}</span></span></span>
          ${icon(n === ids.length ? 'CircleCheck' : 'ChevronRight')}</button>`;
      }).join('')}
      </div>
    </section>`;
  $('#begin').onclick = () => course ? go('study') : start(left.length ? left : ordered);
  $('#choose').onclick = choose;
  main.querySelectorAll('[data-topic]').forEach((el, i) => {
    el.onclick = () => {
      const ids = topics[i][2];
      if (course && ids.join() === course.ids.join()) go('study');
      else start(ids);
    };
  });
}

function models() {
  const specs = ordered.filter(id => specTopics.has(byId.get(id).topic));
  const groups = modelSources.map(([title,...sources]) => ({
    title, ids:specs.filter(id => byId.get(id).references.some(r => sources.includes(r.sourceId)))
  }));
  main.innerHTML = `<section class="models">
    <a href="#home" class="link">${icon('ArrowLeft')}До тем</a>
    <div class="section-bar"><h1>ТТХ за моделлю</h1>
      <button class="primary" id="all-specs">Усі ТТХ · ${specs.length} ${icon('ArrowRight')}</button>
    </div>
    <p>Виберіть машину для тренування. Деякі запитання порівнюють кілька моделей або видань настанови.</p>
    <div class="grid">${groups.map(({title,ids},i) => `
      <button class="topic" data-model="${i}">
        <span class="topic-body"><strong>${esc(title)}</strong>
          <span class="topic-meter">${meter(mastered(ids),ids.length)}<span>${mastered(ids)} з ${ids.length}</span></span>
        </span>${icon('ChevronRight')}
      </button>`).join('')}</div>
  </section>`;
  $('#all-specs').onclick = () => openGroup(specs,'models');
  main.querySelectorAll('[data-model]').forEach(el => el.onclick = () => openGroup(groups[el.dataset.model].ids,'models'));
}

function openDialog(title, content) {
  modal.innerHTML = `<div class="dialog-header"><h2 id="dialog-title">${title}</h2>
    <button class="icon-btn" aria-label="Закрити" id="close">${icon('X')}</button></div>${content}`;
  $('#close').onclick = () => modal.close();
  modal.showModal();
  modal.scrollTop = 0;
}
modal.onclick = e => {
  if (e.target !== modal) return;
  const r = modal.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
};
function choose() {
  openDialog('Вибрати теми', `<div class="choose-all"><span id="selection" aria-live="polite"></span>
      <button class="link" id="all">Вибрати всі</button></div>
    <div class="topic-list">${topics.map(([id,title,ids]) => `<label>
      <input type="checkbox" value="${id}">${esc(title)}<small>${ids.length}</small></label>`).join('')}</div>
    <div class="dialog-bottom"><button id="practice" class="primary">Почати навчання ${icon('ArrowRight')}</button></div>`);
  const inputs = [...modal.querySelectorAll('input')];
  const selected = () => topics.flatMap(([, , ids], i) => inputs[i].checked ? ids : []);
  function refresh() {
    const n = selected().length;
    $('#selection').textContent = questions(n);
    $('#all').textContent = n === ordered.length ? 'Зняти вибір' : 'Вибрати всі';
    $('#practice').disabled = !n;
  }
  inputs.forEach(el => el.onchange = refresh);
  $('#all').onclick = () => {
    const flag = !inputs.every(el => el.checked);
    inputs.forEach(el => el.checked = flag);
    refresh();
  };
  $('#practice').onclick = () => {
    modal.close();
    start(selected());
  };
  refresh();
}
function resetProgress() {
  openDialog('Скинути прогрес?', `<p>Усі відповіді, помилки, незавершені заняття та дані іспиту в цьому браузері буде видалено. Відновити їх не вдасться.</p>
    <div class="dialog-bottom"><button class="outline" id="cancel">Скасувати</button><button class="danger" id="confirm-reset">Скинути прогрес</button></div>`);
  $('#cancel').onclick = () => modal.close();
  $('#confirm-reset').onclick = () => {
    state = {version:bank.version, answers:{}, study:null, repeat:null, exam:null};
    save();
    modal.close();
    go('home');
  };
}
function message(title, body, action, route, symbol = 'CircleCheck') {
  main.innerHTML = `<section class="card message">
    <span class="tile">${icon(symbol)}</span>
    <h1>${title}</h1><p>${body}</p>
    <button class="primary" id="proceed">${action} ${icon('ArrowRight')}</button>
    ${route === 'errors' ? '<a class="link" href="#home">До тем</a>' : ''}
  </section>`;
  $('#proceed').onclick = () => go(route);
}
function errors() {
  const ids = mistakes();
  if (!ids.length) {
    message('Поки що немає помилок', 'Тут з’являться запитання, на які ви відповіли неправильно. Повторюйте їх у зручному темпі.', 'До навчання', 'home');
    return;
  }
  main.innerHTML = `<section class="narrow errors">
    <h1>Мої помилки</h1>
    <p>Дайте правильну відповідь, щоб прибрати запитання зі списку.</p>
    <button class="primary" id="retry">${icon('RotateCcw')}Повторити ${questions(ids.length)}</button>
    <div class="error-list">${ids.map(id => {
      const q = byId.get(id);
      return `<button class="topic">${tile(q.topic)}<span class="topic-body">
        <small>${esc(bank.topics[q.topic])}</small><strong>${esc(q.prompt)}</strong>
      </span>${icon('ChevronRight')}</button>`;
    }).join('')}</div></section>`;
  $('#retry').onclick = () => start(ids, 'repeat');
  main.querySelectorAll('.topic').forEach((el,i) => el.onclick = () => start([ids[i]], 'repeat'));
}

function illustration(t) {
  return `<div class="data"><table>
    <caption>${esc(t.caption)}</caption>
    <thead><tr>${t.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${t.rows.map(([first,...row]) => `<tr><th scope="row">${esc(first)}</th>${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
// Бібліотека та посторінковий перегляд
const rootPath = document.documentElement.dataset.assets || './';
const reader = $('#reader');
const pdfPath = (s, page=1) => rootPath + s.pdf + '#page=' + page;
const readerPath = (id, page=1) => '#read/' + id + '/' + page;
const pageCount = n => qty(n,'сторінка','сторінки','сторінок');
const fileSize = bytes => bytes < 1000000
  ? Math.ceil(bytes / 1000) + ' КБ'
  : (bytes / 1000000).toLocaleString('uk-UA', {maximumFractionDigits:1}) + ' МБ';
const outside = 'target="_blank" rel="noopener noreferrer"';
let libraryFilter = 'all', librarySearch = '';
const categories = {all:'Усі', manual:'Настанови', slides:'Презентації', other:'Інші PDF', web:'Вебресурси'};
const category = (id,s) => {
  if (s.format === 'web') return 'web';
  if (s.format === 'pptx') return 'slides';
  return ['S05','S06','S15','S23','S33'].includes(id) ? 'other' : 'manual';
};
const normalize = s => s.toLocaleLowerCase('uk').normalize('NFC').replaceAll(/[^а-яіїєґa-z0-9]+/gu,'');
const shortcuts = {
  S01:'liut lyut',S02:'targan tarhan',S03:'акумулятор батарея',S04:'volia volya',
  S05:'акб bms заряджання',S06:'qgroundcontrol',S08:'zmiy',S10:'сірко',S11:'rys',S12:'rys',
  S13:'zmiy',S14:'терміт',S17:'терміт S18',S19:'д21',S20:'змій дроїд',S21:'нумо',S25:'клнр',
  S28:'батарея акумулятор',S29:'зв’язок',S32:'targan tarhan camscanner тарган200',
  S33:'зима зимова зимові холод мороз майстерня методичні рекомендації безпілотні наземні системи'
};
function alternate(s) {
  return s.alternateUrl ? `<a class="link" href="${esc(s.alternateUrl)}" ${outside}>PDF GovInfo (2025) ${icon('ExternalLink')}</a>` : '';
}
function sourceQuestions(id) {
  return ordered.filter(qid => byId.get(qid).references.some(r => r.sourceId === id));
}
function documentCard(id,s) {
  const web = !s.pdf;
  const count = web ? 0 : sourceQuestions(id).length;
  return `<article class="resource">
    <div class="resource-top">
      <span class="tile">${icon(web ? 'Globe' : 'FileText')}</span>
      <div><small>${web ? esc(new URL(s.url).hostname) : 'PDF · '+pageCount(s.pages)+' · '+fileSize(s.bytes)}</small>
      <h2>${esc(s.title)}</h2></div>
    </div>
    ${s.note ? `<p>${esc(s.note)}</p>` : ''}
    <div class="resource-bottom">
      ${web ? `<a class="link" href="${esc(s.url)}" ${outside}>Відкрити сайт ${icon('ExternalLink')}</a>${alternate(s)}` :
        `<a class="link read-link" href="${readerPath(id)}">${icon('BookOpen')}Читати</a>
         <a class="link original" href="${pdfPath(s)}" ${outside}>Відкрити PDF ${icon('ArrowUpRight')}</a>
         <a class="icon-btn" href="${rootPath+s.pdf}" download title="Завантажити PDF" aria-label="Завантажити PDF. ${esc(s.title)}">${icon('Download')}</a>`}
    </div>
    ${count ? `<button class="source-study" data-source="${id}">${icon('CircleHelp')}За матеріалом · ${questions(count)} ${icon('ChevronRight')}</button>` : ''}
  </article>`;
}
function library() {
  const docs = Object.entries(bank.sources).filter(([,s])=>!s.aliasOf);
  main.innerHTML = `<section class="library">
    <h1>Навчальні матеріали</h1>
    <p>Читайте по одній сторінці або відкрийте PDF цілком. Для пошуку в тексті або друку скористайтеся PDF.</p>
    <label class="search">${icon('Search')}<input type="search" id="query" aria-label="Пошук за назвою або моделлю" placeholder="Пошук за назвою або моделлю"></label>
    <div class="filters" role="group" aria-label="Тип матеріалу">
      ${Object.entries(categories).map(([k,v])=>`<button data-filter="${k}">${v}</button>`).join('')}
    </div>
    <p id="matches" role="status"></p><div id="catalog"></div>
    <div id="empty" hidden><h2>Нічого не знайдено</h2><button class="link">Очистити пошук і фільтри</button></div>
    </section>`;
  const field = $('#query');
  field.value = librarySearch;
  const buttons = [...main.querySelectorAll('[data-filter]')];
  function filter() {
    librarySearch = field.value;
    const parts = librarySearch.split(/\s+/).map(normalize);
    const results = docs.filter(([id,s])=>{
      const keywords = normalize([id,s.title,s.note,shortcuts[id],s.url,categories[category(id,s)]].join(' '));
      return (libraryFilter === 'all' || libraryFilter === category(id,s)) && parts.every(t=>keywords.includes(t));
    });
    buttons.forEach(el=>el.setAttribute('aria-pressed', String(el.dataset.filter === libraryFilter)));
    $('#matches').textContent = `Показано ${results.length} із ${docs.length}`;
    $('#empty').hidden = !!results.length;
    $('#catalog').innerHTML = results.map(([id,s])=>documentCard(id,s)).join('');
    $('#catalog').querySelectorAll('[data-source]').forEach(el => {
      el.onclick = () => openGroup(sourceQuestions(el.dataset.source),'library');
    });
  }
  field.oninput = filter;
  buttons.forEach(el=>el.onclick=()=>{libraryFilter=el.dataset.filter;filter()});
  $('#empty button').onclick = ()=>{ libraryFilter='all';field.value='';filter();field.focus() };
  filter();
}

function sources(q) {
  const refs = new Map();
  for (const r of q.references) {
    if (!refs.has(r.sourceId)) refs.set(r.sourceId,[]);
    refs.get(r.sourceId).push(r);
  }
  return `<div class="sources"><h3>${icon('BookOpen')}Джерела</h3>
    <ul>${[...refs].map(([id, items]) => {
      const s = bank.sources[id];
      const href = s.pdf ? pdfPath(s,items[0].page) : esc(s.url);
      const title = `<a class="original" href="${href}" ${outside}>${esc(s.title)} ${icon('ExternalLink')}</a>`;
      const links = items.map(r=>{
        if (!s.pdf) return `<a class="page-chip" href="${href}" ${outside}>${esc(r.locator)} ${icon('ArrowUpRight')}</a>`;
        const label = r.number === r.page ? r.locator : `${r.locator} · с. ${r.page}`;
        return `<a class="page-chip read-link" href="${readerPath(id,r.page)}"
          aria-label="Читати. ${esc(s.title)}, ${esc(label)}">${icon('BookOpen')}${esc(label)}</a>`;
      }).join('');
      return `<li>${title}<div class="source-links">${links}${alternate(s)}${s.pdf && s.url ? `<a class="link" href="${esc(s.url)}" ${outside}>Оригінал на сайті ${icon('ExternalLink')}</a>` : ''}</div></li>`;
    }).join('')}</ul></div>`;
}

let previousHash = null;
function openReader(id,number) {
  const src = bank.sources[id];
  const s = src?.aliasOf ? bank.sources[src.aliasOf] : src;
  if (!s?.pdf || !Number.isInteger(number) || number < 1 || number > s.pages) return false;
  const key = src.aliasOf || id;
  let current = number, zoom = 1;
  reader.innerHTML = `<div class="reader-head">
    <button class="icon-btn" id="leave" aria-label="Закрити документ">${icon('X')}</button>
    <h2 id="book-title">${esc(s.title)}</h2>
    <a class="link" id="native" ${outside} aria-label="Відкрити весь PDF"><span>Відкрити </span>PDF ${icon('ArrowUpRight')}</a>
    <a class="icon-btn" href="${rootPath+s.pdf}" download aria-label="Завантажити PDF" title="Завантажити PDF">${icon('Download')}</a>
  </div>
  <div class="paper" id="paper" tabindex="0"><img id="sheet" alt=""><p id="missing" hidden>Сторінку не вдалося завантажити. Відкрийте повний PDF угорі.</p></div>
  <div class="reader-foot">
    <button class="icon-btn" id="prev" aria-label="Попередня сторінка">${icon('ChevronLeft')}</button>
    <form id="jump"><input type="number" min="1" max="${s.pages}" inputmode="numeric" enterkeyhint="go" aria-label="Номер сторінки"> <span>з ${s.pages}</span></form>
    <button class="icon-btn" id="next-page" aria-label="Наступна сторінка">${icon('ChevronRight')}</button>
    <span class="divider"></span>
    <button class="icon-btn" id="smaller" aria-label="Зменшити">${icon('ZoomOut')}</button>
    <button class="icon-btn" id="larger" aria-label="Збільшити">${icon('ZoomIn')}</button>
  </div><div class="sr" aria-live="polite" id="announcement"></div>`;
  const img=$('#sheet'), box=$('#paper'), input=$('#jump input');
  function magnify(factor) {
    zoom=Math.min(4,Math.max(1,factor));
    img.style.width=100*zoom+'%';
    img.style.maxHeight=zoom === 1 ? '100%' : 'none';
    $('#smaller').disabled=zoom===1;
    $('#larger').disabled=zoom===4;
  }
  function display(n) {
    if (!Number.isInteger(n) || n<1 || n>s.pages) {input.value=current;return}
    current=n;
    input.value=n;
    $('#native').href=pdfPath(s,n);
    $('#prev').disabled=n===1;
    $('#next-page').disabled=n===s.pages;
    $('#missing').hidden=true;
    $('#announcement').textContent=`Сторінка ${n} з ${s.pages}`;
    img.alt=`${s.title}. Сторінка ${n} з ${s.pages}`;
    img.hidden=false;
    img.style.visibility='hidden';
    img.onload=()=>{img.style.visibility='visible';box.scrollTo(0,0)};
    img.onerror=()=>{img.hidden=true;$('#missing').hidden=false};
    img.src=`${rootPath}pages/${key}/${n}.webp`;
    history.replaceState(history.state,'',readerPath(key,n));
    document.title=`${s.title} — с. ${n}`;
  }
  function closeBook() {
    if(previousHash!==null) history.back();
    else {history.replaceState(null,'','#library');render()}
  }
  $('#leave').onclick=closeBook;
  reader.oncancel=e=>{e.preventDefault();closeBook()};
  $('#prev').onclick=()=>display(current-1);
  $('#next-page').onclick=()=>display(current+1);
  $('#jump').onsubmit=e=>{e.preventDefault(); const n=input.valueAsNumber;input.blur();display(n)};
  input.onfocus=()=>input.select();
  input.onchange=()=>display(input.valueAsNumber);
  reader.onkeydown=e=>{
    if(e.target===input)return;
    if(e.key==='ArrowLeft')display(current-1);
    if(e.key==='ArrowRight')display(current+1);
  };
  $('#smaller').onclick=()=>magnify(zoom/2);
  $('#larger').onclick=()=>magnify(zoom*2);
  img.ondblclick=()=>magnify(zoom===1?2:1);
  if(!reader.open)reader.showModal();
  magnify(1);
  display(number);
  return true;
}

function option(q, s, {id, text}) {
  const pick = s.picked.includes(id);
  const right = q.correct.includes(id);
  let status = '', note = '';
  if (s.checked) {
    if (right) {
      status = 'correct';
      note = pick ? 'Правильно' : 'Пропущено правильну відповідь';
    } else if (pick) {
      status = 'incorrect';
      note = 'Помилковий вибір';
    }
  }
  return `<label class="answer ${status}">
    <input name="choice" type="${q.type === 'single' ? 'radio' : 'checkbox'}" value="${id}"
      ${pick ? 'checked' : ''} ${s.checked ? 'disabled' : ''}>
    <span>${esc(text)}${note ? `<strong>${icon(right ? 'Check' : 'X')}${note}</strong>` : ''}</span>
  </label>`;
}
function explanation(q, s, repeat, review = false) {
  const ok = exact(q,s.picked);
  const hint = review ? '' : ok ? (repeat ? 'Запитання прибрано зі списку помилок.' : '') :
    'Запитання залишиться в розділі «Мої помилки» до правильної відповіді.';
  return `<div class="explanation ${ok ? 'correct' : 'incorrect'}" ${review ? '' : 'id="feedback" tabindex="-1"'}>
    <h2>${icon(ok ? 'CircleCheck' : 'CircleAlert')}${ok ? 'Правильно!' : 'Є помилка'}</h2>
    <p>${esc(q.explanation)}</p>${hint ? `<p class="hint">${hint}</p>` : ''}
  </div>`;
}

// Іспит зберігає власні відповіді, незалежно від занять та повторення помилок.
const examSize = 20;
const examPoints = 100 / examSize;
const grades = [
  {min:90, label:'Відмінно'},
  {min:80, label:'Добре'},
  {min:70, label:'Задовільно'},
  {min:0, label:'Незадовільно'}
];
const gradeFor = percent => grades.find(grade => percent >= grade.min);
function gradeTable() {
  return `<table class="grades">
    <thead><tr><th scope="col">Оцінка</th><th scope="col">Правильно</th><th scope="col">Бал</th></tr></thead>
    <tbody>${grades.map(({min,label},i) => {
      const max = i ? grades[i-1].min / examPoints - 1 : examSize;
      return `<tr><th scope="row">${label}</th><td>${min / examPoints}–${max}</td>
        <td>${min}–${i ? grades[i-1].min - 1 : 100}%</td></tr>`;
    }).join('')}</tbody></table>
    <a class="rubric" href="https://sprotyvg7.com.ua/wp-content/uploads/2022/12/Настанова-БП-КСЛ-27.12.pdf#page=103" ${outside}>
      Настанова Сил логістики ЗСУ, с. 101 (PDF) ${icon('ExternalLink')}</a>`;
}
function sampleExam() {
  const pool = ordered.slice();
  // Часткове перемішування Фішера — Єйтса без повторів.
  for (let i = 0; i < examSize; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, examSize);
}
function beginExam() {
  const ids = sampleExam();
  state.exam = {ids, picks:ids.map(() => []), i:0, done:false};
  save();
  render();
}
function moveExam(i) {
  state.exam.i = i;
  save();
  render();
}
function confirmExam() {
  openDialog('Завершити іспит?', `<p>Ви відповіли на всі ${examSize} запитань. Після завершення змінити відповіді вже не можна.</p>
    <div class="dialog-bottom"><button class="outline" id="cancel">Назад</button>
    <button class="primary" id="grade-exam">Завершити іспит</button></div>`);
  $('#cancel').onclick = () => modal.close();
  $('#grade-exam').onclick = () => {
    state.exam.done = true;
    save();
    render();
  };
}
function confirmRetake() {
  const replace = state.exam.done ? 'Поточний результат і розбір відповідей буде замінено.' :
    'Відповіді незавершеної спроби буде видалено.';
  openDialog('Почати новий іспит?', `<p>Ви отримаєте нову випадкову добірку. ${replace} Прогрес навчання збережеться.</p>
    <div class="dialog-bottom"><button class="outline" id="cancel">Скасувати</button>
    <button class="primary" id="new-exam-confirm">Почати іспит</button></div>`);
  $('#cancel').onclick = () => modal.close();
  $('#new-exam-confirm').onclick = beginExam;
}
function examPage() {
  document.title = 'НРК Тренажер — Іспит';
  if (state.exam?.done) return examResult(state.exam);
  if (state.exam) return lesson('exam');
  main.innerHTML = `<section class="card exam-intro">
    <div class="exam-title"><span class="tile">${icon('ClipboardCheck')}</span><h1>Іспит з НРК</h1></div>
    <p>${examSize} випадкових запитань з усього банку без повторів. За кожну правильну відповідь ви отримуєте <b>${examPoints}%</b>.</p>
    <p>Якщо правильних варіантів кілька, виберіть усі й лише їх. Пояснення з’являться після завершення іспиту.</p>
    <button class="primary" id="start-exam">Почати іспит ${icon('ArrowRight')}</button>
    <h2>Шкала оцінювання</h2>${gradeTable()}
  </section>`;
  $('#start-exam').onclick = beginExam;
}
function examResult(attempt) {
  document.title = 'НРК Тренажер — Результат іспиту';
  const rows = attempt.ids.map((id,i) => {
    const q = byId.get(id), picked = attempt.picks[i];
    return {q, picked, ok:exact(q, picked)};
  });
  const good = rows.filter(row => row.ok).length;
  const score = good * examPoints;
  const grade = gradeFor(score);
  const passed = grade.min > 0;
  main.innerHTML = `<section class="narrow exam-result">
    <div class="card result-card">
      <div class="result-head ${passed ? 'correct' : 'incorrect'}">
        <div class="score">
          <svg aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/>
            <circle cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${score} 100"/></svg>
          <strong id="exam-percent">${score}%</strong>
        </div>
        <div><span>Результат іспиту</span><h1 id="exam-grade">${grade.label}</h1>
          <p>Правильно <b id="exam-count">${good} з ${examSize}</b></p></div>
        <button class="primary" id="retake">${icon('RotateCcw')}Новий іспит</button>
      </div>
      <details class="scale"><summary>Шкала оцінювання</summary>${gradeTable()}</details>
    </div>
    <div class="section-bar"><h2>Розбір відповідей</h2>
      ${good < examSize ? `<label class="only-errors"><input id="only-errors" type="checkbox">Лише помилки (${examSize-good})</label>` : ''}
    </div>
    <div class="review-list">${rows.map(({q,picked,ok},i) => {
      const answer = {picked, checked:true};
      return `<details class="card review-item ${ok ? 'correct' : 'incorrect'}">
        <summary><span class="review-mark">${icon(ok ? 'CircleCheck' : 'CircleAlert')}
          <span class="sr">${ok ? 'Правильно' : 'Помилка'}</span></span>
          <span>${i+1}. ${esc(q.prompt)}</span>${icon('ChevronRight')}</summary>
        <div class="review-content">${q.table ? illustration(q.table) : ''}
          <form>${q.options.map(o=>option(q,answer,o)).join('')}</form>
          ${explanation(q,answer,false,true)}${sources(q)}
        </div>
      </details>`;
    }).join('')}</div>
  </section>`;
  $('#retake').onclick = confirmRetake;
  const filter = $('#only-errors');
  if (filter) filter.onchange = () => {
    main.querySelectorAll('.review-item.correct').forEach(el => el.hidden = filter.checked);
  };
}

function lesson(key, reveal = false) {
  const repeat = key === 'repeat';
  const exam = key === 'exam';
  const attempt = state.exam;
  const s = exam ? {ids:attempt.ids, i:attempt.i, picked:attempt.picks[attempt.i], checked:false} : state[key];
  const q = byId.get(s.ids[s.i]), n = s.ids.length;
  const last = s.i + 1 === n;
  const back = repeat ? 'errors' : s.origin || 'home';
  const backLabel = exam ? 'Призупинити' : repeat ? 'Мої помилки' :
    back === 'models' ? 'До моделей' : back === 'library' ? 'До матеріалів' : 'До тем';
  const actionText = exam ? (last ? 'Завершити іспит' : 'Далі') :
    s.checked ? (last ? 'Завершити заняття' : 'Наступне запитання') : 'Перевірити відповідь';
  main.innerHTML = `<div class="narrow lesson">
    <div class="crumbs">
      <a class="link" href="#${back}">${icon('ArrowLeft')}${backLabel}</a>
      <span>${exam ? 'Іспит · ' : 'Запитання '}<b>${s.i+1} з ${n}</b></span>
    </div>
    ${meter(s.i + Number(s.checked), n)}
    <section class="card question">
      <div class="topic-name">${tile(q.topic)}${esc(bank.topics[q.topic])}</div>
      <h1 id="prompt">${esc(q.prompt)}</h1>
      ${q.table ? illustration(q.table) : ''}
      <form>
        <fieldset aria-labelledby="prompt rule">
          <legend id="rule">${icon(q.type === 'single' ? 'CircleDot' : 'ListChecks')}${esc(bank.instructions[q.type])}</legend>
          ${q.options.map(o => option(q,s,o)).join('')}
        </fieldset>
        ${s.checked ? explanation(q,s,repeat) : ''}
        <div class="actions${exam ? ' exam-actions' : ''}">
          ${exam && s.i > 0 ? `<button type="button" id="exam-back" class="link">${icon('ArrowLeft')}Назад</button>` : ''}
          <button class="primary" id="submit" ${s.picked.length ? '' : 'disabled'}>
            ${actionText} ${icon(exam ? (last ? 'Check' : 'ArrowRight') : s.checked ? 'ArrowRight' : 'Check')}</button>
        </div>
      </form>
      ${s.checked ? sources(q) : ''}
    </section>
    ${exam ? `<button id="restart-exam" class="link">${icon('RotateCcw')}Почати іспит заново</button>` : ''}
  </div>`;
  const form = main.querySelector('form');
  if (exam) $('#restart-exam').onclick = confirmRetake;
  if (exam && s.i > 0) $('#exam-back').onclick = () => moveExam(s.i - 1);
  form.onchange = () => {
    if (s.checked) return;
    s.picked = [...form.querySelectorAll('input:checked')].map(el => el.value);
    if (exam) attempt.picks[s.i] = s.picked;
    $('#submit').disabled = !s.picked.length;
    save();
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!s.picked.length) return;
    if (exam) {
      if (last) confirmExam();
      else moveExam(s.i + 1);
      return;
    }
    if (!s.checked) {
      s.checked = true;
      state.answers[q.id] = exact(q, s.picked);
      if (!repeat) state.repeat = null;
      else if (state.study?.checked && state.study.ids[state.study.i] === q.id) {
        // У призупиненому занятті показуємо останню відповідь після повторення.
        state.study.picked = s.picked.slice();
      }
      save();
      updateHeader(repeat);
      lesson(key, true);
    } else if (last) {
      finish(key);
    } else {
      s.i++;
      s.picked = [];
      s.checked = false;
      save();
      render();
    }
  };
  if (reveal) {
    const feedback = $('#feedback');
    feedback.focus({preventScroll: true});
    const action = $('#submit').getBoundingClientRect();
    if (action.bottom > window.innerHeight - 16) {
      const space = Math.max(0, innerHeight - (action.bottom - feedback.getBoundingClientRect().top) - 36);
      window.scrollBy(0,feedback.getBoundingClientRect().top - Math.min(innerHeight * .45,space) - 16);
    }
  }
}
function finish(key) {
  const origin = state[key].origin || 'home';
  const again = state[key].ids.some(id => state.answers[id] === false) || (key === 'repeat' && mistakes().length > 0);
  state[key] = null;
  save();
  const route = key === 'repeat' ? 'errors' : origin;
  history.replaceState(null, '', '#' + route);
  document.title = 'НРК Тренажер — Заняття завершено';
  message('Заняття завершено', again ? 'Запитання, які варто повторити, зібрано в розділі «Мої помилки».' :
    'Ви опрацювали всі запитання цього заняття. Можна перейти до іншої теми або повторити матеріал.',
    again ? 'До помилок' : origin === 'models' ? 'До моделей' : origin === 'library' ? 'До матеріалів' : 'До тем', again ? 'errors' : origin);
  position();
}
function position() {
  main.focus({preventScroll: true});
  window.scrollTo(0,0);
}
function render(event) {
  if (modal.open) modal.close();
  const route = location.hash.slice(1);
  const match = /^read\/(S[0-9]{2})\/([0-9]{1,3})$/.exec(route);
  if (match && !reader.open) {
    if(event?.oldURL) previousHash=new URL(event.oldURL).hash;
    else {
      previousHash=null;
      updateHeader(false);
      library();
    }
  }
  if (match && openReader(match[1],Number(match[2]))) return;
  if(reader.open) {
    reader.close();
    reader.innerHTML='';
    const back = previousHash === location.hash;
    previousHash=null;
    if(back) {
      document.title='НРК Тренажер — '+(route==='library'?'Навчальні матеріали':route==='exam'?'Результат іспиту':'Заняття');
      return;
    }
  }
  const repeat = route === 'errors' || route === 'repeat';
  updateHeader(repeat);
  const practice = (route === 'study' || route === 'repeat') && state[route];
  document.title = 'НРК Тренажер — ' + (practice ? 'Заняття' : repeat ? 'Мої помилки' : 'Навчання');
  if (practice) lesson(route);
  else if (route === 'models') {document.title='ТТХ за моделлю — НРК Тренажер'; models()}
  else if (route === 'exam') examPage();
  else if (route === 'library') {document.title='Навчальні матеріали — НРК Тренажер'; library()}
  else if (repeat) errors();
  else home();
  position();
}
async function init() {
  const inline = $('#bank-data');
  if (inline) bank = JSON.parse(inline.textContent);
  else if(location.protocol === 'file:') {
    await new Promise((resolve,reject)=>{
      const data=document.createElement('script');
      data.src='./bank-local.js?v=2.2.0';
      data.onload=resolve;
      data.onerror=reject;
      document.head.append(data);
    });
    bank=window.nrkBank;
  } else {
    const response = await fetch('./bank.json?v=2.2.0');
    if (!response.ok) throw Error('Банк недоступний');
    bank = await response.json();
  }
  byId = new Map(bank.questions.map(q => [q.id, q]));
  topics = Object.entries(bank.topics).map(([id,title]) =>
    [id,title,bank.questions.filter(q => q.topic === id).map(q => q.id)]);
  ordered = topics.flatMap(([, , ids]) => ids);
  state.version = bank.version;
  restore();
  $('#reset').onclick = resetProgress;
  window.addEventListener('hashchange', render);
  document.querySelectorAll('header a').forEach(a => a.addEventListener('click', e => {
    if (a.hash === location.hash) {
      e.preventDefault();
      render();
    }
  }));
  history.scrollRestoration = 'manual';
  render();
}
init().catch(error => {
  console.error(error);
  main.innerHTML = `<section class="card message"><h1>Не вдалося завантажити запитання</h1>
    <p>${location.protocol === 'file:' ? 'Відкрийте онлайн-версію або завантажте автономний тренажер.' : 'Перевірте з’єднання та оновіть сторінку.'}</p>
    <button class="primary">Спробувати ще раз</button></section>`;
  main.querySelector('button').onclick = () => location.reload();
});
