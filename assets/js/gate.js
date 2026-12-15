/* BLOCK head script: runs before first paint. Marks js and reduced motion, and on the home page decides whether the
   intro screen plays: once per browser session, never on a deep link, ?nointro skips it, ?intro forces it. */
(function () {
  var h = document.documentElement, q = location.search, me = document.currentScript;
  h.classList.add('js');
  var rm = false; try { rm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (rm) h.classList.add('rm');
  if (!me || !me.hasAttribute('data-gate')) return;
  var seen = false; try { seen = sessionStorage.getItem('block:gate') === '1'; } catch (e) {}
  var deep = !!location.hash && location.hash.length > 1;
  var on = !seen && !deep && !rm;
  if (/[?&]nointro\b/.test(q)) on = false;
  if (/[?&]intro\b/.test(q)) on = true;
  if (on) { h.classList.add('gate-on'); try { history.scrollRestoration = 'manual'; } catch (e) {} }
})();
