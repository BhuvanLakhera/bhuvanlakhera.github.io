
'use strict';

const recordings = [...document.querySelectorAll('video')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const automaticToggle = document.querySelector('[data-autoplay-toggle]');
const storageKey = 'portfolio-autoplay';
let preference;
try { preference = localStorage.getItem(storageKey); } catch {}
let enabled = preference === 'off' ? false : preference === 'on' || !motion.matches;
const states = new Map();
const visibleDetails = video =>
  ![...document.querySelectorAll('details:not([open])')].some(details => details.contains(video));

function stop(video, state) {
  if (state.auto || !video.paused) {
    state.stopped = !video.paused;
    state.auto = false;
    video.pause();
    video.loop = false;
  }
}

function refreshPlayback() {
  const manual = [...states].some(([video, state]) => !video.paused && !state.auto);
  const eligible = enabled && !document.hidden && !manual
    ? [...states].filter(([video, state]) => state.ratio >= .5 && !state.held && !state.blocked && visibleDetails(video))
      .sort((a, b) => b[1].ratio - a[1].ratio).slice(0, 2)
    : [];
  const selected = new Set(eligible.map(([video]) => video));
  for (const [video, state] of states) {
    if ((state.auto && !selected.has(video)) || (!visibleDetails(video) && !video.paused)) stop(video, state);
  }
  for (const [video, state] of eligible) {
    if (!video.paused || state.auto) continue;
    state.auto = true;
    video.muted = true;
    video.loop = true;
    const result = video.play();
    result?.catch(error => {
      if (error.name !== 'AbortError') state.blocked = true;
      if (video.paused) {
        state.auto = false;
        video.loop = false;
      }
    });
  }
}

for (const video of recordings) {
  const state = {ratio: 0, held: false, auto: false, stopped: false, blocked: false};
  states.set(video, state);
  const error = video.closest('.video-card')?.querySelector('.video-error');
  video.addEventListener('play', () => {
    if (!state.auto) {
      state.held = false;
      state.blocked = false;
      video.loop = false;
      refreshPlayback();
    }
  });
  video.addEventListener('pause', () => {
    if (!state.stopped && !video.ended) {
      state.held = true;
      state.auto = false;
      video.loop = false;
    }
    state.stopped = false;
    refreshPlayback();
  });
  video.addEventListener('ended', refreshPlayback);
  video.addEventListener('error', () => {
    state.auto = false;
    state.blocked = true;
    if (error) error.hidden = false;
    refreshPlayback();
  });
  video.addEventListener('loadeddata', () => { if (error) error.hidden = true; });
  error?.querySelector('button')?.addEventListener('click', () => {
    state.auto = false;
    state.blocked = false;
    state.held = false;
    video.load();
    video.play()?.catch(error => {
      if (error.name !== 'NotAllowedError') {
        const notice = video.closest('.video-card')?.querySelector('.video-error');
        if (notice) notice.hidden = false;
      }
    });
  });
}

if ('IntersectionObserver' in window && recordings.length) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      const state = states.get(video);
      if (entry.intersectionRatio < .5 && state.ratio >= .5) state.blocked = false;
      state.ratio = entry.intersectionRatio;
      if (state.ratio === 0 && !state.auto && !video.paused) stop(video, state);
    }
    refreshPlayback();
  }, {threshold: Array.from({length: 21}, (_, n) => n / 20)});
  recordings.forEach(video => observer.observe(video));
} else if (automaticToggle) {
  automaticToggle.disabled = true;
}

function updateToggle() {
  automaticToggle?.setAttribute('aria-pressed', String(enabled));
  refreshPlayback();
}
automaticToggle?.addEventListener('click', () => {
  enabled = !enabled;
  preference = enabled ? 'on' : 'off';
  try { localStorage.setItem(storageKey, preference); } catch {}
  for (const state of states.values()) state.blocked = false;
  updateToggle();
});
motion.addEventListener('change', () => {
  if (preference === 'on' || preference === 'off') return;
  enabled = !motion.matches;
  updateToggle();
});
document.addEventListener('visibilitychange', refreshPlayback);
updateToggle();

const tables = [...document.querySelectorAll('.table-scroll')];
function updateTable(wrapper) {
  const overflows = wrapper.clientWidth > 0 && wrapper.scrollWidth > wrapper.clientWidth + 1;
  const hint = wrapper.previousElementSibling;
  if (hint?.matches('[data-table-hint]')) hint.hidden = !overflows;
  wrapper.tabIndex = overflows ? 0 : -1;
}
function updateTables() { tables.forEach(updateTable); }
if ('ResizeObserver' in window) {
  const sizes = new ResizeObserver(updateTables);
  tables.forEach(wrapper => {
    sizes.observe(wrapper);
    if (wrapper.firstElementChild) sizes.observe(wrapper.firstElementChild);
  });
}
addEventListener('resize', updateTables);
document.fonts?.ready.then(updateTables);
for (const details of document.querySelectorAll('details')) {
  details.addEventListener('toggle', () => {
    refreshPlayback();
    updateTables();
  });
}
updateTables();

const figureLinks = [...document.querySelectorAll('.figure-preview')];
if (figureLinks.length && typeof HTMLDialogElement !== 'undefined' &&
    typeof HTMLDialogElement.prototype.showModal === 'function') {
  const dialog = document.createElement('dialog');
  dialog.className = 'figure-dialog';
  dialog.setAttribute('aria-labelledby', 'figure-viewer-title');
  dialog.innerHTML = '<header class="figure-toolbar"><h2 id="figure-viewer-title">Inspect figure</h2><button type="button" data-close>Close</button></header>' +
    '<div class="figure-toolbar" role="group" aria-label="Figure zoom"><button type="button" data-zoom="fit">Fit</button>' +
    '<button type="button" data-zoom="1">100%</button><button type="button" data-zoom="1.5">150%</button>' +
    '<button type="button" data-zoom="2">200%</button><button type="button" data-zoom="3">300%</button></div>' +
    '<div class="figure-pan" role="region" tabindex="0" aria-label="Figure. Scroll to pan when zoomed."></div>';
  document.body.append(dialog);
  const pan = dialog.querySelector('.figure-pan');
  const picture = document.createElement('img');
  const close = dialog.querySelector('[data-close]');
  const zoomButtons = [...dialog.querySelectorAll('[data-zoom]')];
  let origin;
  let zoom = 'fit';

  function size() {
    if (!picture.naturalWidth) return;
    picture.style.width = zoom === 'fit' ? '100%' : (picture.naturalWidth * Number(zoom)) + 'px';
    picture.style.maxWidth = zoom === 'fit' ? picture.naturalWidth + 'px' : 'none';
    for (const button of zoomButtons) button.setAttribute('aria-pressed', String(zoom === button.dataset.zoom));
  }

  for (const link of figureLinks) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const preview = link.querySelector('img');
      if (!preview) return;
      event.preventDefault();
      origin = link;
      picture.alt = preview.alt;
      zoom = 'fit';
      dialog.querySelector('h2').textContent = preview.alt || 'Inspect figure';
      if (!picture.isConnected) pan.append(picture);
      picture.src = preview.currentSrc || preview.src;
      dialog.showModal();
      size();
      pan.scrollTo(0, 0);
      close.focus();
    });
  }
  picture.addEventListener('load', size);
  addEventListener('resize', () => { if (dialog.open) size(); });
  for (const button of zoomButtons) {
    button.addEventListener('click', () => {
      zoom = button.dataset.zoom;
      size();
      pan.scrollTo(0, 0);
      pan.focus();
    });
  }
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => origin?.focus());
}

for (const button of document.querySelectorAll('[data-copy-email]')) {
  button.addEventListener('click', async () => {
    const input = document.getElementById('email-address');
    const status = document.getElementById('copy-status');
    try { await navigator.clipboard.writeText(input.value); status.textContent = 'Email copied.'; }
    catch (_) { input.focus(); input.select(); status.textContent = 'Address selected. Press Ctrl+C or Command+C to copy.'; }
  });
}
if (document.body.dataset.page === 'home') {
  const legacy = {'#research':'projects/quadruped/evaluation.html','#demos':'projects/quadruped/index.html#chapters','#experience':'experience.html','#top':'#about'};
  if (legacy[location.hash]) location.replace(legacy[location.hash]);
}
