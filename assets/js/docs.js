/* BLOCK docs: table of contents that follows the page, live numbers, copyable tag */
(function () {
  B.boot({ slot: true });
  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a')), secs = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  function on() { var y = innerHeight * 0.3, act = 0; secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < y) act = i; }); links.forEach(function (a, i) { a.classList.toggle('on', i === act); }); }
  addEventListener('scroll', on, { passive: true }); on();
  B.on('stats', function (s) { document.querySelectorAll('[data-live-tag]').forEach(function (el) { el.textContent = s.tag; el.title = 'Copy'; el.onclick = function () { B.copy(s.tag, 'Tag address copied'); }; }); });
})();
