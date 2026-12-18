
'use strict';

const recordings = [...document.querySelectorAll('.video-card video')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const hover = matchMedia('(any-hover: hover)');
const automaticToggle = document.querySelector('[data-autoplay-toggle]');
const siteHeader = document.querySelector('.site-header');
const storageKey = 'portfolio-autoplay';
const states = new Map();
let preference = null;
try { preference = localStorage.getItem(storageKey); } catch {}
let scheduled = false;

function automaticEnabled() {
  return preference === 'on' || (preference !== 'off' && !motion.matches);
}

function syncToggle() {
  automaticToggle?.setAttribute('aria-pressed', String(automaticEnabled()));
}

function schedulePlayback() {
  if (scheduled || !recordings.length) return;
  scheduled = true;
  requestAnimationFrame(refreshPlayback);
}

// Measure the visible part against the smaller of the video and usable viewport.
function visibility(video) {
  if (video.closest('details:not([open])') || !video.getClientRects().length) return {fraction: 0, height: 0};
  const rect = video.getBoundingClientRect();
  const view = visualViewport;
  const top = Math.max(view?.offsetTop ?? 0, siteHeader?.getBoundingClientRect().bottom ?? 0);
  const bottom = (view?.offsetTop ?? 0) + (view?.height ?? innerHeight);
  const left = view?.offsetLeft ?? 0;
  const right = left + (view?.width ?? innerWidth);
  const height = Math.max(0, Math.min(bottom, rect.bottom) - Math.max(top, rect.top));
  const width = Math.max(0, Math.min(right, rect.right) - Math.max(left, rect.left));
  const available = Math.min(bottom - top, rect.height);
  if (available <= 0 || width < rect.width / 2) return {fraction: 0, height: 0};
  return {fraction: height / available, height};
}

function stopAutomatic(video, state) {
  if (state.mode !== 'automatic') return;
  state.attempt++;
  state.mode = 'idle';
  video.loop = false;
  if (!video.paused) {
    state.expectedPauses++;
    video.pause();
  }
}

function showFailure(state, error, automatic) {
  if (error.name === 'NotAllowedError' && automatic) {
    state.denied = true;
    state.playButton.hidden = false;
  } else if (error.name !== 'AbortError' && error.name !== 'NotAllowedError' && state.error) {
    state.error.hidden = false;
  }
}

function startPlayback(video, state, automatic) {
  const attempt = ++state.attempt;
  state.mode = automatic ? 'automatic' : 'manual';
  video.defaultMuted = true;
  video.muted = true;
  video.playsInline = true;
  video.loop = automatic;
  video.play()?.catch(error => {
    if (attempt !== state.attempt) return;
    state.mode = 'idle';
    video.loop = false;
    // A new visibility entry can retry an interrupted request. Policy denials wait for a gesture.
    state.interrupted = automatic;
    showFailure(state, error, automatic);
    schedulePlayback();
  });
}

function refreshPlayback() {
  scheduled = false;
  const manual = [...states].some(([video, state]) => state.mode === 'manual' && !video.paused);
  const eligible = [];
  for (const [video, state] of states) {
    const {fraction, height} = visibility(video);
    if (height === 0) {
      state.interrupted = false;
      state.hovered = false;
    }
    const onScreen = fraction >= .4 && height >= 36;
    const pointerOver = state.hovered && hover.matches && height > 0;
    if (automaticEnabled() && !document.hidden && !manual && (onScreen || pointerOver) &&
        !state.held && !state.denied && !state.interrupted && !video.error) {
      eligible.push({video, state, score: fraction + (pointerOver ? 2 : 0)});
    }
  }
  eligible.sort((a, b) => b.score - a.score);
  const selected = new Set(eligible.slice(0, 2).map(entry => entry.video));
  for (const [video, state] of states) {
    if (!selected.has(video)) stopAutomatic(video, state);
  }
  for (const video of selected) {
    const state = states.get(video);
    if (video.paused && state.mode === 'idle') startPlayback(video, state, true);
  }
}

for (const video of recordings) {
  const playButton = document.createElement('button');
  playButton.type = 'button';
  playButton.className = 'btn secondary video-play-fallback';
  playButton.textContent = 'Play video';
  playButton.hidden = true;
  video.after(playButton);
  const state = {
    mode: 'idle', attempt: 0, expectedPauses: 0, held: false, hovered: false,
    denied: false, interrupted: false, playButton,
    error: video.closest('.video-card')?.querySelector('.video-error')
  };
  states.set(video, state);
  video.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    state.hovered = true;
    schedulePlayback();
  });
  video.addEventListener('pointerleave', () => {
    state.hovered = false;
    schedulePlayback();
  });
  video.addEventListener('play', () => {
    if (video.paused || state.mode === 'automatic') return;
    state.mode = 'manual';
    state.held = false;
    state.denied = false;
    state.interrupted = false;
    video.loop = false;
    playButton.hidden = true;
    schedulePlayback();
  });
  video.addEventListener('pause', () => {
    if (state.expectedPauses) {
      state.expectedPauses--;
      return;
    }
    if (video.paused) {
      state.attempt++;
      state.held = true;
      state.mode = 'idle';
      video.loop = false;
      schedulePlayback();
    }
  });
  video.addEventListener('ended', () => {
    state.mode = 'idle';
    state.held = true;
    schedulePlayback();
  });
  video.addEventListener('error', () => {
    stopAutomatic(video, state);
    state.mode = 'idle';
    if (state.error) state.error.hidden = false;
    schedulePlayback();
  });
  video.addEventListener('loadeddata', () => { if (state.error) state.error.hidden = true; });
  const playManually = (reload) => {
    state.held = false;
    state.denied = false;
    state.interrupted = false;
    if (reload) video.load();
    startPlayback(video, state, false);
  };
  playButton.addEventListener('click', () => playManually(false));
  state.error?.querySelector('button')?.addEventListener('click', () => playManually(true));
}

automaticToggle?.addEventListener('click', () => {
  preference = automaticEnabled() ? 'off' : 'on';
  try { localStorage.setItem(storageKey, preference); } catch {}
  for (const state of states.values()) {
    state.interrupted = false;
    state.denied = false;
    if (preference === 'off') state.playButton.hidden = true;
  }
  syncToggle();
  schedulePlayback();
});

for (const event of ['scroll', 'resize', 'pageshow', 'load']) {
  addEventListener(event, schedulePlayback, {passive: true});
}
visualViewport?.addEventListener('resize', schedulePlayback);
visualViewport?.addEventListener('scroll', schedulePlayback);
motion.addEventListener('change', () => {
  syncToggle();
  schedulePlayback();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Hidden tabs may stop delivering animation frames.
    for (const [video, state] of states) stopAutomatic(video, state);
  } else {
    refreshPlayback();
  }
});
if ('ResizeObserver' in window && recordings.length) {
  const videoLayout = new ResizeObserver(schedulePlayback);
  recordings.forEach(video => videoLayout.observe(video));
  if (siteHeader) videoLayout.observe(siteHeader);
}
syncToggle();
schedulePlayback();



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
    schedulePlayback();
    updateTables();
  });
}
updateTables();

const figureLinks = [...document.querySelectorAll('.figure-preview, .figure-inspect')];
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
    const scale = zoom === 'fit'
      ? Math.min(1, pan.clientWidth / picture.naturalWidth, pan.clientHeight / picture.naturalHeight)
      : Number(zoom);
    picture.style.width = (picture.naturalWidth * scale) + 'px';
    picture.style.maxWidth = 'none';
    for (const button of zoomButtons) button.setAttribute('aria-pressed', String(zoom === button.dataset.zoom));
  }

  for (const link of figureLinks) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const preview = link.closest('figure')?.querySelector('.figure-preview img');
      if (!preview) return;
      event.preventDefault();
      origin = link;
      picture.alt = preview.alt;
      zoom = 'fit';
      dialog.querySelector('h2').textContent = preview.alt || 'Inspect figure';
      if (!picture.isConnected) pan.append(picture);
      picture.src = link.href;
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
    status.classList.remove('visually-hidden');
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Email copied.';
      clearTimeout(button.feedback);
      button.feedback = setTimeout(() => status.classList.add('visually-hidden'), 3200);
    }
    catch (_) { input.hidden = false; input.focus(); input.select(); status.textContent = 'Address selected. Copy it from the field above.'; }
  });
}
if (document.body.dataset.page === 'home') {
  const legacy = {'#research':'projects/quadruped/evaluation.html','#demos':'projects/quadruped/index.html#chapters','#experience':'experience.html','#top':'#about'};
  if (legacy[location.hash]) location.replace(legacy[location.hash]);
}

// One navigation across the project pages and the landing page.
const menu = document.querySelector('.menu');
const navigation = document.querySelector('.topnav');
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  navigation.classList.toggle('open', open);
}
menu.addEventListener('click', () => setMenu(!navigation.classList.contains('open')));
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) setMenu(false);
});
document.addEventListener('focusin', e => {
  if (!siteHeader.contains(e.target)) setMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navigation.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
matchMedia('(max-width:760px)').addEventListener('change', () => setMenu(false));
const home = document.body.dataset.page === 'home';
const destinations = home ? ['about','featured-research','projects','work-experience','contact']
  .map(id => document.getElementById(id)) : [];
const topLinks = [...navigation.querySelectorAll('[data-nav]')];
function updateNavigation() {
  const bottom = document.documentElement.scrollHeight - innerHeight;
  siteHeader.classList.toggle('scrolled', scrollY > 8);
  if (!home) {
    siteHeader.style.setProperty('--progress', Math.min(1,Math.max(0,scrollY/(bottom||1))));
    return;
  }
  let here = 0;
  destinations.forEach((section,i) => {
    if (section.getBoundingClientRect().top < innerHeight*.35) here = i;
  });
  if (scrollY >= bottom - 4) here = destinations.length-1;
  topLinks.forEach((a,i) => {
    if (here === i) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  });
}
let ticking = false;
function queueUpdate() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { updateNavigation(); ticking = false; });
}
for (const event of ['scroll','resize','pageshow']) addEventListener(event, queueUpdate, {passive:true});
if (window.ResizeObserver) new ResizeObserver(queueUpdate).observe(document.body);
updateNavigation();

// Use native video controls. Opening the player is always an explicit choice.
const cinema = document.getElementById('cinema');
if (cinema?.showModal) {
  const player = cinema.querySelector('video');
  const clips = [...cinema.querySelectorAll('[data-clip]')];
  const close = cinema.querySelector('.close-cinema');
  const message = cinema.querySelector('.film-error');
  let trigger;
  function showClip(button) {
    const {clip, title, type, note, dest} = button.dataset;
    clips.forEach(item => item.setAttribute('aria-pressed',String(button===item)));
    cinema.querySelector('#film-caption').textContent = note;
    cinema.querySelector('#film-title').textContent = title;
    cinema.querySelector('#film-kind').textContent = type;
    cinema.querySelector('#film-source').href = dest;
    message.querySelector('a').href = dest;
    message.hidden = true;
    player.setAttribute('aria-label', title + ', ' + type);
    player.poster = 'media/recordings/' + clip + '.jpg';
    player.src = 'media/recordings/' + clip + '.mp4';
    player.play().catch(error => {
      if (error.name === 'NotSupportedError' && cinema.open) message.hidden = false;
    });
  }
  player.addEventListener('error', () => {
    if (player.hasAttribute('src')) message.hidden = false;
  });
  document.querySelectorAll('[data-watch]').forEach(link => {
    link.setAttribute('aria-haspopup','dialog');
    link.addEventListener('click', event => {
      if (event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
      event.preventDefault();
      trigger = link;
      cinema.showModal();
      cinema.scrollTop = 0;
      close.focus({preventScroll:true});
      showClip(clips.find(b => b.dataset.clip === link.dataset.watch));
    });
  });
  clips.forEach(b => b.addEventListener('click', () => showClip(b)));
  close.addEventListener('click', () => cinema.close());
  cinema.addEventListener('click', event => {
    if (event.target === cinema) cinema.close();
  });
  cinema.addEventListener('close', () => {
    player.pause();
    player.removeAttribute('src');
    player.load();
    trigger?.focus({preventScroll:true});
  });
  // Avoid a resumed clip when returning from a case study via browser history.
  addEventListener('pagehide', () => { if (cinema.open) cinema.close(); });
}

// Endpoint completion in the three conditions from the evaluation chapter.
const conditions = document.querySelector('.conditions');
if (conditions) {
  conditions.hidden=false;
  const bars=document.querySelectorAll('.trial-bars i');
  const values=document.querySelectorAll('.trial-bars b');
  const options=conditions.querySelectorAll('button');
  for (const option of options) {
    option.addEventListener('click', () => {
      for (const b of options) b.setAttribute('aria-pressed',String(b===option));
      const counts=option.dataset.results.split(',').map(Number);
      const caption = document.querySelector('.standard-label');
      caption.textContent = ['Standard conditions','Slippery material','Velocity disturbance'][Array.from(options).indexOf(option)];
      caption.nextElementSibling.querySelectorAll('strong').forEach((value,i) => {
        value.textContent = counts[i] + '/128';
      });
      counts.forEach((n,i)=>{
        bars[i].style.width=n/128*100+'%';
        values[i].firstChild.nodeValue=String(n);
      });
    });
  }
}
