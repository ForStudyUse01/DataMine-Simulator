// Loaded in <head>, so the saved colour theme is in place before the first paint.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = motion.matches; // every script after this one reads it

(() => {
  const root = document.documentElement;
  let saved;
  try { saved = localStorage.getItem('theme'); } catch { /* storage can be blocked */ }
  if (['navy', 'blush'].includes(saved)) root.dataset.theme = saved;

  addEventListener('DOMContentLoaded', () => {
    const picker = document.querySelector('.themes');
    if (root.dataset.theme) picker.querySelector(`[value="${root.dataset.theme}"]`).checked = true;
    picker.onchange = ({ target: { value } }) => {
      const apply = () => {
        root.dataset.theme = value;
        dispatchEvent(new Event('themechange'));
      };
      // One cross-fade between two snapshots is far cheaper than blending every colour each frame.
      // A skipped fade (a second click, a hidden tab) rejects `ready`; the theme changes all the same.
      if (document.startViewTransition && !motion.matches) document.startViewTransition(apply).ready.catch(() => {});
      else apply();
      try { localStorage.setItem('theme', value); } catch { /* not remembered */ }
    };
  });
})();
