/* BLOCK hero: the mark in 3D, sitting right of the copy (above it on phones). It locks with a seam flash when the page is ready,
   leans toward the cursor, comes apart as the hero scrolls away, and re-settles when clicked. */
import { THREE, makeBlock, makeRenderer } from '/assets/js/block3d.js';

const canvas = document.getElementById('heroGL'), hero = document.getElementById('top');
const H = document.documentElement, RM = H.classList.contains('rm'), GATED = H.classList.contains('gate-on');
const locked = () => { if (!window.__blockLocked) { window.__blockLocked = true; window.dispatchEvent(new CustomEvent('block:locked')); } };

function start() {
  const mobile = () => innerWidth <= 980;
  let renderer; try { renderer = makeRenderer(canvas, mobile()); } catch (e) { H.classList.add('no-gl'); locked(); return; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22, 1, 0.1, 200);
  const B = makeBlock(), block = B.group, GAP = B.GAP, rig = new THREE.Group(); rig.add(block); scene.add(rig);

  let W = 1, Hh = 1;
  const target = () => mobile() ? { ax: 0.5, ay: 0.23 } : { ax: 0.79, ay: 0.45 };
  const st = { dx: GATED ? GAP : 1.1, dy: GATED ? GAP : 0.3, rot: GATED ? 0 : -0.2, glow: GATED ? 1 : 0, scroll: 0, shake: 0, mx: 0, my: 0, tx: 0, ty: 0, born: performance.now(), ...target() };
  function size() { const r = hero.getBoundingClientRect(); W = Math.max(1, r.width); Hh = Math.max(1, r.height); renderer.setSize(W, Hh, false); camera.aspect = W / Hh; Object.assign(st, target()); cam(); }
  function cam() { const m = mobile(), frac = m ? 0.2 : Math.max(0.27, Math.min(0.34, 0.31 * (W / Hh) / 1.6)), tilt = 0.27, D = 2.45 / (frac * 2 * Math.tan(THREE.MathUtils.degToRad(11)));
    camera.position.set(0, Math.sin(tilt) * D, Math.cos(tilt) * D); camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, Hh, W / 2 - st.ax * W, Hh / 2 - st.ay * Hh, W, Hh); camera.updateProjectionMatrix(); hero.style.setProperty('--hx', (st.ax * 100) + '%'); }
  size(); addEventListener('resize', size); if ('ResizeObserver' in window) { let rw = 0; new ResizeObserver(es => { const w = Math.round(es[0].contentRect.width); if (w !== rw) { rw = w; size(); } }).observe(hero); }

  function snap(from, dur) { if (!window.gsap || RM) { st.dx = GAP; st.dy = GAP; st.rot = 0; st.glow = 1; locked(); return; }
    const tl = gsap.timeline(); if (from) tl.to(st, { dx: 0.42, dy: 0.12, rot: 0.08, glow: 0, duration: dur * 0.7, ease: 'power3.out' });
    tl.to(st, { dx: GAP, dy: GAP, rot: 0, duration: dur * 0.3, ease: 'power4.in' }).add(() => { st.shake = 1; locked(); })
      .to(st, { glow: 1.9, duration: 0.07, ease: 'none' }).to(st, { shake: 0, duration: 0.4, ease: 'power2.out' }, '<').to(st, { glow: 1, duration: 1, ease: 'power2.out' }); }
  if (GATED) { locked(); addEventListener('block:entering', () => { st.open = true; if (!window.gsap || RM) return; gsap.timeline().to(st, { glow: 2, duration: 0.12, delay: 0.35 }).to(st, { glow: 1, duration: 1.1, ease: 'power2.out' }); }, { once: true }); }
  else setTimeout(() => snap(true, 0.75), 120);
  setTimeout(locked, 2500);

  const onBlock = (cx, cy) => { const r = canvas.getBoundingClientRect(), x = (cx - r.left) / r.width, y = (cy - r.top) / r.height; return Math.hypot(x - st.ax, (y - st.ay) * Hh / W) < (mobile() ? .3 : .14); };
  addEventListener('pointermove', e => { st.tx = (e.clientX / innerWidth - 0.5); st.ty = (e.clientY / innerHeight - 0.5); canvas.style.cursor = onBlock(e.clientX, e.clientY) ? 'pointer' : 'default'; }, { passive: true });
  canvas.addEventListener('click', e => { if (!onBlock(e.clientX, e.clientY) || !window.gsap || RM || st.busy) return; st.busy = true;
    gsap.timeline({ onComplete: () => { st.busy = false; } }).to(st, { dx: 0.5, dy: 0.18, glow: 0, rot: (Math.random() - .5) * 0.5, duration: 0.45, ease: 'power3.out' }).to(st, { dx: GAP, dy: GAP, rot: 0, duration: 0.32, ease: 'power4.in' })
      .add(() => { st.shake = 1; }).to(st, { glow: 2, duration: 0.06 }).to(st, { shake: 0, duration: 0.35 }, '<').to(st, { glow: 1, duration: 0.9, ease: 'power2.out' }); });
  const onScroll = () => { const r = hero.getBoundingClientRect(); st.scroll = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height * 0.9))); };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  let visible = true, last = performance.now();
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(hero);
  function frame(now) { requestAnimationFrame(frame); if (!visible || document.hidden || (GATED && !st.open && H.classList.contains('gate-on'))) { last = now; return; } const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = (now - st.born) / 1000;
    st.mx += (st.tx - st.mx) * Math.min(1, dt * 3.2); st.my += (st.ty - st.my) * Math.min(1, dt * 3.2);
    const sp = st.scroll * st.scroll, idle = RM ? 0 : 1;
    B.setSplit(st.dx + sp * 1.25, st.dy + sp * 0.55); B.L.rotation.set(0, 0, -sp * 0.16); B.D.rotation.set(0, 0, sp * 0.12);
    rig.rotation.y = st.rot + st.mx * 0.42 + Math.sin(t * 0.35) * 0.05 * idle + sp * 0.5; rig.rotation.x = st.my * 0.16 + sp * 0.12;
    rig.position.y = Math.sin(t * 0.7) * 0.05 * idle + st.scroll * 1.1; const sh = st.shake * 0.035; rig.position.x = (Math.random() - .5) * sh; block.position.y = (Math.random() - .5) * sh;
    B.setSeam(st.glow * (1 - sp * 1.4)); renderer.render(scene, camera); }
  requestAnimationFrame(frame);
}
if (canvas && hero) { try { start(); } catch (e) { console.error(e); H.classList.add('no-gl'); locked(); } } else locked();
