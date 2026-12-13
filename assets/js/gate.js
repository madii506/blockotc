/* BLOCK gate: runs in the head before first paint. Marks js, reduced motion, and whether the long entrance plays (once per session). */
(function () {
  var h = document.documentElement, q = location.search;
  h.classList.add('js');
  var rm = false; try { rm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (rm) h.classList.add('rm');
  var seen = false; try { seen = sessionStorage.getItem('block:intro') === '1'; sessionStorage.setItem('block:intro', '1'); } catch (e) {}
  var deep = !!location.hash && location.hash.length > 1;
  if (/[?&]intro\b/.test(q)) { seen = false; deep = false; }
  if (/[?&]nointro\b/.test(q) || rm || deep) seen = true;
  h.classList.add(seen ? 'intro-short' : 'intro-long');
})();
