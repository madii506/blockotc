/* BLOCK intro: a screen of its own before the site. Two halves fly in and lock with a seam flash, BLOCK rises, and Enter
   splits the whole screen open along the block's own seam, revealing the site underneath. Once per session. */
import { THREE, makeBlock, makeRenderer } from '/assets/js/block3d.js';

const H = document.documentElement, gate = document.getElementById('gate');
const RM = H.classList.contains('rm');
const emit = n => window.dispatchEvent(new CustomEvent(n));
const AC = new AbortController(), on = (t, ev, f, o) => t.addEventListener(ev, f, Object.assign({ signal: AC.signal }, o || {}));
window.BLOCK_GATE = 1;
function bye() { AC.abort(); if (gate) gate.remove(); H.classList.remove('gate-on'); try { sessionStorage.setItem('block:gate', '1'); } catch (e) { } emit('block:entered'); }

if (!gate || !H.classList.contains('gate-on')) { if (gate) gate.remove(); }
else (function run() {
  const G = window.gsap, canvas = document.getElementById('gateGL'), L = gate.querySelector('.gate-l'), R = gate.querySelector('.gate-r'), ui = gate.querySelector('.gate-ui'), go = document.getElementById('gateGo');
  gate.classList.add('run');
  const mobile = innerWidth <= 980; let renderer = null, B = null, camera, scene, rig, W = innerWidth, Hh = innerHeight, raf = 0, done = false;
  const st = { dx: 4.4, dy: 1.15, rot: -0.9, rl: -1.1, rd: 1.1, glow: 0, shake: 0, mx: 0, my: 0, tx: 0, ty: 0, fade: 1, born: performance.now() };
  const AY = mobile ? 0.4 : 0.42;
  try { renderer = makeRenderer(canvas, mobile); B = makeBlock(); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(22, 1, 0.1, 200); rig = new THREE.Group(); rig.add(B.group); scene.add(rig); }
  catch (e) { renderer = null; gate.classList.add('gate-svg'); const m = gate.querySelector('.gate-mark'); if (m && window.B) m.innerHTML = window.B.mark(true); }

  // the doors follow the block's own seam: project it to the screen and cut the two halves of the screen along it
  function doors() { let xTop = W * 0.53, xBot = W * 0.47, yMid = Hh * AY;
    if (renderer) { rig.updateMatrixWorld(true); const s = 0.17, A = (0.5 - s) * 2 - 1, Bx = (0.5 + s) * 2 - 1, p = v => { const q = v.clone().applyMatrix4(B.group.matrixWorld).project(camera); return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * Hh }; };
      const top = p(new THREE.Vector3(Bx, 0.5, 1)), step = p(new THREE.Vector3((A + Bx) / 2, 0, 1)), bot = p(new THREE.Vector3(A, -0.5, 1)); xTop = top.x; xBot = bot.x; yMid = step.y; }
    L.style.clipPath = `polygon(0 0, ${xTop}px 0, ${xTop}px ${yMid}px, ${xBot}px ${yMid}px, ${xBot}px 100%, 0 100%)`;
    R.style.clipPath = `polygon(${xTop}px 0, 100% 0, 100% 100%, ${xBot}px 100%, ${xBot}px ${yMid}px, ${xTop}px ${yMid}px)`;
    gate.querySelectorAll('.gate-seam polyline').forEach(pl => pl.setAttribute('points', `${xBot},${Hh} ${xBot},${yMid} ${xTop},${yMid} ${xTop},0`));
    gate.querySelectorAll('.gate-seam').forEach(sv => sv.setAttribute('viewBox', `0 0 ${W} ${Hh}`)); }
  function size() { W = innerWidth; Hh = innerHeight; if (renderer) { renderer.setSize(W, Hh, false); camera.aspect = W / Hh;
      const frac = mobile ? 0.26 : 0.34, tilt = 0.27, D = 2.45 / (frac * 2 * Math.tan(THREE.MathUtils.degToRad(11)));
      camera.position.set(0, Math.sin(tilt) * D, Math.cos(tilt) * D); camera.lookAt(0, 0, 0); camera.setViewOffset(W, Hh, 0, Hh / 2 - AY * Hh, W, Hh); camera.updateProjectionMatrix(); }
    gate.style.setProperty('--ay', (AY * 100) + '%'); }
  size(); on(window, 'resize', () => { size(); if (st.locked) doors(); });

  function frame(now) { raf = requestAnimationFrame(frame); if (!renderer || document.hidden) return; const t = (now - st.born) / 1000;
    st.mx += (st.tx - st.mx) * 0.06; st.my += (st.ty - st.my) * 0.06;
    B.setSplit(st.dx, st.dy); B.L.rotation.set(0, st.rl, 0); B.D.rotation.set(0, st.rd, 0);
    rig.rotation.y = st.rot + st.mx * 0.35 + (st.locked ? Math.sin(t * 0.5) * 0.04 : 0); rig.rotation.x = st.my * 0.14;
    const sh = st.shake * 0.04; rig.position.set((Math.random() - .5) * sh, (st.locked ? Math.sin(t * 0.8) * 0.04 : 0) + (Math.random() - .5) * sh, 0);
    B.setSeam(st.glow); B.setFade(st.fade); renderer.render(scene, camera); }
  raf = requestAnimationFrame(frame);
  on(window, 'pointermove', e => { st.tx = e.clientX / innerWidth - 0.5; st.ty = e.clientY / innerHeight - 0.5; }, { passive: true });

  const letters = gate.querySelectorAll('.gate-word span'), kick = gate.querySelector('.gate-k');
  function intro() {
    if (!G || RM || performance.now() > 2000) { Object.assign(st, { dx: B ? B.GAP : 0, dy: B ? B.GAP : 0, rot: 0, rl: 0, rd: 0, glow: 1, locked: true }); doors(); letters.forEach(l => { l.style.transform = 'none'; l.style.opacity = 1; }); kick.style.opacity = 1; go.style.opacity = 1; gate.querySelectorAll('.gate-seam').forEach(e => { e.style.opacity = 0.16; }); return; }
    const GAP = B ? B.GAP : 0, tl = G.timeline({ delay: 0.25 });
    tl.to(st, { dx: 0.44, dy: 0.13, rot: 0.1, rl: 0, rd: 0, duration: 1.2, ease: 'power3.out' })
      .to(st, { dx: GAP, dy: GAP, rot: 0, duration: 0.22, ease: 'power4.in' })
      .add(() => { st.shake = 1; st.locked = true; doors(); })
      .to(st, { glow: 2.2, duration: 0.07, ease: 'none' })
      .fromTo('.gate-flash', { opacity: 0.0 }, { opacity: 0.16, duration: 0.06, ease: 'none' }, '<')
      .to('.gate-flash', { opacity: 0, duration: 0.6, ease: 'power2.out' })
      .to(st, { shake: 0, duration: 0.45, ease: 'power2.out' }, '<')
      .to(st, { glow: 1, duration: 1.1, ease: 'power2.out' }, '<')
      .fromTo(letters, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.8, stagger: 0.06, ease: 'power4.out' }, '-=1.35')
      .fromTo(kick, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.6 }, '-=0.6')
      .fromTo(go, { opacity: 0, y: 10, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'power3.out', onComplete: () => { try { go.focus({ preventScroll: true }); } catch (e) { } } }, '-=0.35')
      .to('.gate-seam', { opacity: 0.16, duration: 1.2, ease: 'power2.out' }, '-=0.5');
    if (!B) doors(); }
  intro();

  function exit() { if (done) return; done = true; doors();
    if (!G || RM) { emit('block:entering'); cancelAnimationFrame(raf); bye(); return; }
    const tl = G.timeline({ onComplete: () => { cancelAnimationFrame(raf); try { renderer && renderer.dispose(); } catch (e) { } bye(); } });
    tl.to(ui, { opacity: 0, y: -16, duration: 0.35, ease: 'power2.in' }, 0)
      .to(st, { glow: 2.4, duration: 0.08 }, 0)
      .to('.gate-seam', { opacity: 1, duration: 0.1 }, 0.02)
      .add(() => emit('block:entering'), 0.3)
      .to(L, { xPercent: -100, duration: 1.15, ease: 'power3.inOut' }, 0.16)
      .to(R, { xPercent: 100, duration: 1.15, ease: 'power3.inOut' }, 0.16)
      .to(st, { glow: 0, duration: 0.3, ease: 'power2.in' }, 0.14)
      .to(st, { dx: 9.5, dy: 0.06, rl: -0.35, rd: 0.35, duration: 1.15, ease: 'power3.inOut' }, 0.16)
      .to(st, { fade: 0, duration: 0.45, ease: 'power1.in' }, 0.62); }
  on(go, 'click', exit);
  on(window, 'keydown', e => { if (['Enter', ' ', 'Escape', 'ArrowDown', 'PageDown'].includes(e.key)) { e.preventDefault(); exit(); } });
  on(window, 'wheel', e => { if (Math.abs(e.deltaY) > 6) exit(); }, { passive: true });
  let ty0 = null; on(window, 'touchstart', e => { ty0 = e.touches[0].clientY; }, { passive: true }); on(window, 'touchmove', e => { if (ty0 != null && Math.abs(e.touches[0].clientY - ty0) > 24) exit(); }, { passive: true });
  setTimeout(() => { if (!done && !st.locked) { Object.assign(st, { dx: B ? B.GAP : 0, dy: B ? B.GAP : 0, rot: 0, rl: 0, rd: 0, glow: 1, locked: true }); doors(); } }, 4000);
})();
