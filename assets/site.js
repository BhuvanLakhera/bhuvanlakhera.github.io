'use strict';
// Preserve native playback and avoid multiple simultaneously playing recordings.
const videos = [...document.querySelectorAll('video')];
for (const video of videos) {
  video.addEventListener('play', () => videos.forEach(v => { if (v !== video) v.pause(); }));
  const error = video.parentElement.querySelector('.video-error');
  video.addEventListener('error', () => { if (error) error.hidden = false; });
}
for (const section of document.querySelectorAll('details')) {
  section.addEventListener('toggle', () => { if (!section.open) section.querySelectorAll('video').forEach(v => v.pause()); });
}
for (const button of document.querySelectorAll('[data-copy-email]')) {
  button.addEventListener('click', async () => {
    const input = document.getElementById('email-address');
    const status = document.getElementById('copy-status');
    try { await navigator.clipboard.writeText(input.value); status.textContent = 'Email copied.'; }
    catch (_) { input.focus(); input.select(); status.textContent = 'Address selected. Press Ctrl+C or Command+C to copy.'; }
  });
}
for (const img of document.querySelectorAll('.media-cover img')) {
  const hide = () => { img.hidden = true; };
  img.addEventListener('error', hide);
  if (img.complete && !img.naturalWidth) hide();
}
// Support the old single-page anchors without altering the new project navigation.
if (document.body.dataset.page === 'home') {
  const legacy = {'#research':'projects/quadruped/evaluation.html','#demos':'projects/quadruped/index.html#chapters','#experience':'experience.html','#top':'#about'};
  if (legacy[location.hash]) location.replace(legacy[location.hash]);
}
