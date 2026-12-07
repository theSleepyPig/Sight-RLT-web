'use strict';

const $ = (selector) => document.querySelector(selector);
let results;
let videos;

// Download successive sections even when the visitor stays at the top.
// A bounded wait also lets the queue continue if a network request stalls.
let mediaQueue = Promise.resolve();
function waitForVideoBuffer(video, signal) {
  return new Promise(resolve => {
    const events = ['progress', 'loadedmetadata', 'canplaythrough', 'suspend', 'error'];
    const timer = setTimeout(finish, 15000);
    function finish() {
      clearTimeout(timer);
      events.forEach(event => video.removeEventListener(event, check));
      signal.removeEventListener('abort', finish);
      resolve();
    }
    function check(event) {
      const buffered = video.buffered;
      const complete = Number.isFinite(video.duration) && buffered.length > 0 &&
        buffered.start(0) < .1 && buffered.end(buffered.length - 1) >= video.duration - .1;
      // Browsers may suspend a preload after buffering enough to play through.
      if (complete || video.error || signal.aborted || !video.getAttribute('src') ||
          (event?.type === 'suspend' && video.readyState === HTMLMediaElement.HAVE_ENOUGH_DATA)) finish();
    }
    events.forEach(event => video.addEventListener(event, check));
    signal.addEventListener('abort', finish, {once: true});
    check();
  });
}

function activateMedia(media) {
  media.forEach(video => {
    video.preload = 'auto';
    video.src = video.dataset.src;
    video.load();
  });
}

function queueVideoBatch(media, start = () => activateMedia(media)) {
  const controller = new AbortController();
  mediaQueue = mediaQueue.then(async () => {
    if (controller.signal.aborted || media.some(video => !video.isConnected)) return;
    start();
    await Promise.all(media.map(video => waitForVideoBuffer(video, controller.signal)));
  });
  return () => controller.abort();
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function resultsTable(data, decimals = 2) {
  const table = element('table');
  const caption = element('caption', `${data.label || 'Real-world'} success rates (%)`, 'sr-only');
  table.append(caption);
  const head = table.createTHead().insertRow();
  ['Method', ...data.columns].forEach((label) => {
    const th = element('th', label); th.scope = 'col'; head.append(th);
  });
  const maxima = data.columns.map((_, i) => Math.max(...data.rows.map(r => r.values[i] ?? -Infinity)));
  const body = table.createTBody();
  data.rows.forEach(row => {
    const tr = body.insertRow();
    if (row.ours) tr.className = 'ours';
    const th = element('th', row.method); th.scope = 'row';
    if (row.ours) th.append(element('small', 'Ours'));
    tr.append(th);
    row.values.forEach((v, i) => {
      tr.append(element('td', v === null ? '—' : v.toFixed(decimals), v === null ? 'missing' : v === maxima[i] ? 'best' : ''));
    });
  });
  return table;
}

function selectTab(button, selector, panel) {
  document.querySelectorAll(selector).forEach(b => {
    const active = b === button;
    b.setAttribute('aria-selected', String(active));
    b.tabIndex = active ? 0 : -1;
  });
  $(panel).setAttribute('aria-labelledby', button.id);
}

function renderBenchmark(key) {
  const data = results.benchmarks[key];
  $('#simulation-table').replaceChildren(resultsTable(data));
}

const viewNames = {global: 'Global', left_wrist: 'Left wrist', right_wrist: 'Right wrist'};
const successCriteria = {
  cable: 'A trial succeeds if the Ethernet connector remains fully inserted in the port after the gripper releases it.',
  charger: 'A trial succeeds if the charger remains fully inserted in the socket after the gripper releases it.',
  block: 'After the gripper releases the green block, an operator lifts it. The trial succeeds if the orange block stays attached.'
};
let videoGeneration = 0;
let allEvalPromise;
let evaluationTask = 'cable';
let videoMode = 'cable';
let restartComparison;
let cancelQueuedComparison = () => {};

function visibleVideos() { return [...document.querySelectorAll('#video-grid video')]; }

function updatePlaybackButton() {
  if (videoMode !== 'all') return;
  const playing = visibleVideos().some(v => !v.paused && !v.ended);
  $('#play-all').textContent = playing ? 'Pause' : 'Play';
}

function synchronizeComparison(media, generation) {
  let waiting = true;
  let cycle = 0;

  function startWhenReady() {
    if (!waiting || generation !== videoGeneration ||
        media.some(v => v.seeking || v.readyState < HTMLMediaElement.HAVE_FUTURE_DATA)) return;
    waiting = false;
    const startedCycle = cycle;
    Promise.all(media.map(v => v.play())).catch(() => {
      if (generation !== videoGeneration || startedCycle !== cycle) return;
      media.forEach(v => v.pause());
      $('#playback-status').textContent = 'Select Reset all to restart playback.';
    });
  }

  function restart() {
    cycle++;
    waiting = true;
    $('#playback-status').textContent = '';
    media.forEach(v => {
      v.pause();
      if (v.currentTime !== 0) v.currentTime = 0;
    });
    startWhenReady();
  }

  for (const v of media) {
    v.addEventListener('canplay', startWhenReady);
    v.addEventListener('seeked', startWhenReady);
    v.addEventListener('ended', () => {
      if (generation === videoGeneration && media.every(clip => clip.ended)) restart();
    });
  }
  restartComparison = restart;
  startWhenReady();
}

function renderVideos(key, queued = false) {
  cancelQueuedComparison();
  videoMode = key;
  restartComparison = undefined;
  $('#play-all').hidden = key !== 'all';
  $('#all-eval-options').hidden = key !== 'all';
  $('#restart-all').textContent = key === 'all' ? 'Reset' : 'Reset all';
  $('#video-grid').classList.toggle('comparison-columns', key !== 'all');
  if (key === 'all') { renderAllEval(evaluationTask); return; }
  $('#video-note').textContent = '';
  const task = videos.tasks.find(t => t.id === key);
  const generation = ++videoGeneration;
  visibleVideos().forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
  $('#playback-status').textContent = '';
  const rows = task.clips.map(clip => {
    const article = element('article', undefined, `video-card trial-${clip.outcome}`);
    const label = element('div', undefined, 'video-label');
    label.append(element('h3', clip.label));
    label.append(element('span', `Episode ${clip.trial}`, 'trial-label'));
    const outcome = element('span', undefined, 'trial-outcome');
    const icon = element('span', clip.outcome === 'success' ? '✓' : '×', 'outcome-icon');
    icon.setAttribute('aria-hidden', 'true');
    outcome.append(icon, document.createTextNode(clip.outcome === 'success' ? 'Success' : 'Failure'));
    label.append(outcome);
    article.append(label);
    const frame = element('div', undefined, 'video-frame');
    frame.style.aspectRatio = `${clip.width} / ${clip.height}`;
    const video = element('video');
    video.dataset.src = clip.src; video.playsInline = true; video.disablePictureInPicture = true;
    video.muted = true; video.preload = 'none'; video.poster = clip.poster;
    video.setAttribute('aria-label', `${task.name}, ${clip.label}, episode ${clip.trial}, ${clip.outcome}, multiple camera views`);
    video.addEventListener('error', () => {
      if (video.getAttribute('src')) $('#playback-status').textContent = 'A video could not load. Refresh the page to retry.';
    });
    frame.append(video);
    article.append(frame);
    const cameras = element('div', undefined, 'camera-captions');
    const viewHeight = (clip.height - 8 * (clip.views.length - 1)) / clip.views.length;
    clip.views.forEach((view, i) => {
      const caption = element('span', viewNames[view]);
      caption.style.top = `calc(${100 * i * (viewHeight + 8) / clip.height}% + 8px)`;
      cameras.append(caption);
    });
    frame.append(cameras);
    return article;
  });
  $('#video-grid').replaceChildren(...rows);
  synchronizeComparison(visibleVideos(), generation);
  const media = visibleVideos();
  if (queued) cancelQueuedComparison = queueVideoBatch(media);
  else activateMedia(media); // An explicit task selection need not wait for the queue.
}

async function renderAllEval(key) {
  cancelQueuedComparison();
  evaluationTask = key;
  const generation = ++videoGeneration;
  visibleVideos().forEach(v => {v.pause(); v.removeAttribute('src'); v.load();});
  $('#video-grid').replaceChildren();
  $('#playback-status').textContent = 'Loading evaluation overview…';
  document.querySelectorAll('[data-eval-task]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.evalTask === key)));
  $('#video-note').textContent = '';
  updatePlaybackButton();
  try {
    if (!allEvalPromise) allEvalPromise = fetch('data/all-eval.json?v=20261120-episodes', {cache:'no-store'}).then(r => {
      if (!r.ok) throw new Error('Evaluation overview is unavailable.'); return r.json();
    }).catch(error => {allEvalPromise = undefined; throw error;});
    const data = await allEvalPromise;
    if (generation !== videoGeneration) return;
    const task = data.tasks.find(t => t.id === key);
    const note = $('#video-note');
    note.textContent = successCriteria[key];
    if (task.fullRecording) {
      const link = element('a', 'full evaluation video');
      link.href = task.fullRecording;
      link.target = '_blank';
      link.rel = 'noopener';
      note.append(' For this comparison, we show selected moments from the ', link, '.');
    }
    const article = element('article', undefined, 'eval-overview');
    const heading = element('div', undefined, 'eval-heading');
    heading.append(element('h3', `${task.name} · All 90 trials`), element('span', `${viewNames[task.view]} camera`, 'eval-camera'));
    article.append(heading);
    const frame = element('div', undefined, 'video-frame eval-frame');
    frame.style.aspectRatio = `${task.width} / ${task.height}`;
    const video = element('video');
    video.src = task.src; video.poster = task.poster; video.controls = true;
    video.preload = 'none'; video.muted = true; video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('aria-label', `${task.name}: 90 evaluation trials, three methods, ten columns and nine rows`);
    ['play','pause','ended'].forEach(event => video.addEventListener(event,updatePlaybackButton));
    video.addEventListener('error',()=>{if(video.getAttribute('src')) $('#playback-status').textContent='The overview could not load. Refresh to retry.';});
    frame.append(video); article.append(frame);
    const summary = element('div', undefined, 'eval-summary');
    task.methods.forEach(m => summary.append(element('span', `${m.name}: ${m.successes}/${m.trials} successes`)));
    article.append(summary);
    $('#video-grid').replaceChildren(article);
    $('#playback-status').textContent = '';
    updatePlaybackButton();
  } catch (error) {
    if (generation === videoGeneration) $('#playback-status').textContent = `${error.message} Select a task to retry.`;
  }
}

async function toggleVideos() {
  const media = visibleVideos();
  const generation = videoGeneration;
  if (media.some(v => !v.paused && !v.ended)) {
    media.forEach(v => v.pause());
    return;
  }
  if (media.every(v => v.ended)) media.forEach(v => { v.currentTime = 0; });
  $('#playback-status').textContent = 'Loading videos…';
  const played = await Promise.allSettled(media.filter(v => !v.ended).map(v => v.play()));
  if (generation !== videoGeneration) return;
  $('#playback-status').textContent = played.some(r => r.status === 'rejected')
    ? 'Use the individual video controls if playback does not start.' : '';
  updatePlaybackButton();
}

function setupTabKeyboard(selector) {
  const buttons = [...document.querySelectorAll(selector)];
  buttons.forEach((button, index) => button.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = buttons.length - 1;
    if (next !== undefined) { event.preventDefault(); buttons[next].focus(); buttons[next].click(); }
  }));
}

function setupTrialStrip() {
  const video = $('.trial-strip video');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let enabled = false;

  function update() {
    if (!enabled || !visible || reducedMotion.matches || document.hidden) {
      video.pause();
      if (reducedMotion.matches && video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.play().catch(() => {});
  }
  reducedMotion.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(video);
  update();
  return () => {
    enabled = true;
    if (!reducedMotion.matches) activateMedia([video]);
    update();
  };
}

async function init() {
  const activateTrialStrip = setupTrialStrip();
  document.querySelectorAll('.robot-demos video').forEach(video => {
    video.defaultPlaybackRate = 2;
    video.playbackRate = 2;
  });
  // The small background belongs to the first screen too; do not make it
  // wait for all four hero recordings to finish buffering.
  queueVideoBatch([...document.querySelectorAll('.robot-demos video'), $('.trial-strip video')], activateTrialStrip);
  try {
    [results, videos] = await Promise.all(['data/results.json', 'data/videos.json'].map(async url => {
      const response = await fetch(`${url}?v=20261120-episodes`, {cache: 'no-store'});
      if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
      return response.json();
    }));
    renderBenchmark('seen');
    $('#simulation-protocol').textContent = results.simulation_protocol;
    $('#real-table').replaceChildren(resultsTable(results.real_world, 1));
    renderVideos('cable', true);
    const table = element('table', undefined, 'ablation-table');
    table.append(element('caption', 'Readout and fusion ablation: mean success rate (%)', 'sr-only'));
    const head = table.createTHead().insertRow();
    results.ablation.columns.forEach(c => { const th = element('th', c); th.scope = 'col'; head.append(th); });
    const body = table.createTBody();
    results.ablation.rows.forEach((row, index) => {
      const tr = body.insertRow(); if (index === 0) tr.className = 'ours';
      row.forEach((v, i) => { const cell = element(i === 0 ? 'th' : 'td', typeof v === 'number' ? v.toFixed(2) : v); if(i === 0) cell.scope = 'row'; tr.append(cell); });
    });
    $('#ablation-table').replaceChildren(table);
    document.querySelectorAll('[data-benchmark]').forEach(button => button.addEventListener('click', () => {
      selectTab(button, '[data-benchmark]', '#simulation-panel'); renderBenchmark(button.dataset.benchmark);
    }));
    document.querySelectorAll('[data-task]').forEach(button => button.addEventListener('click', () => {
      selectTab(button, '[data-task]', '#video-panel'); renderVideos(button.dataset.task);
    }));
    document.querySelectorAll('[data-eval-task]').forEach(button => button.addEventListener('click', () => {
      if (videoMode === 'all') renderAllEval(button.dataset.evalTask);
    }));
    $('#play-all').addEventListener('click', toggleVideos);
    $('#restart-all').addEventListener('click', () => {
      if (restartComparison) { restartComparison(); return; }
      visibleVideos().forEach(v => { v.pause(); if (v.readyState > 0) v.currentTime = 0; });
      $('#playback-status').textContent = '';
      updatePlaybackButton();
    });
    setupTabKeyboard('[data-benchmark]'); setupTabKeyboard('[data-task]');
  } catch (error) {
    $('#load-error').hidden = false;
    console.error(error);
  }
  queueVideoBatch([...document.querySelectorAll('.whiteboard-pair video')]);
  queueVideoBatch([...document.querySelectorAll('.task-gallery video')]);
  const navLinks = [...document.querySelectorAll('.nav-links a')];
  const sections = navLinks.map(link => document.getElementById(link.hash.slice(1)));
  let scheduled = false;
  function updateNavigation() {
    let active = 'overview';
    const threshold = $('.top-nav').getBoundingClientRect().height + 70;
    sections.forEach(section => { if (section.getBoundingClientRect().top <= threshold) active = section.id; });
    if (Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight) {
      active = sections[sections.length - 1].id;
    }
    navLinks.forEach(link => {
      if (link.hash === `#${active}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    scheduled = false;
  }
  window.addEventListener('scroll', () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(updateNavigation); }
  }, {passive:true});
  window.addEventListener('resize', updateNavigation);
  updateNavigation();
}
init();
