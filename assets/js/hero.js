/* BLOCK hero: the mark in 3D. Two halves of one block fly in, lock along the stepped seam and the seam lights up.
   Scrolling out splits them apart again; a click re-settles them. Flat studio shading from the face direction, like the logo. */
import * as THREE from '/assets/vendor/three.module.min.js';

const canvas = document.getElementById('heroGL'), hero = document.getElementById('top');
const H = document.documentElement, RM = H.classList.contains('rm'), LONG = H.classList.contains('intro-long');
const locked = () => { if (!window.__blockLocked) { window.__blockLocked = true; window.dispatchEvent(new CustomEvent('block:locked')); } };

function start() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); if (!renderer.getContext()) throw new Error('no gl'); }
  catch (e) { H.classList.add('no-gl'); locked(); return; }
  const mobile = () => innerWidth <= 980;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 200);

  // ---- the two halves, extruded from the front profile (y up). Seam: x = A below the middle, x = Bx above it.
  const s = 0.17, A = (0.5 - s) * 2 - 1, Bx = (0.5 + s) * 2 - 1, bev = 0.014;
  const shapeL = new THREE.Shape([new THREE.Vector2(-1, -1), new THREE.Vector2(A, -1), new THREE.Vector2(A, 0), new THREE.Vector2(Bx, 0), new THREE.Vector2(Bx, 1), new THREE.Vector2(-1, 1)]);
  const shapeD = new THREE.Shape([new THREE.Vector2(A, -1), new THREE.Vector2(1, -1), new THREE.Vector2(1, 1), new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, 0), new THREE.Vector2(A, 0)]);
  const ext = { depth: 2 - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 1 };
  const gL = new THREE.ExtrudeGeometry(shapeL, ext), gD = new THREE.ExtrudeGeometry(shapeD, ext);
  gL.translate(0, 0, -1 + bev); gD.translate(0, 0, -1 + bev);
  const v3 = h => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
  const mat = (top, f0, f1, side, inn) => new THREE.ShaderMaterial({
    uniforms: { uTop: { value: v3(top) }, uF0: { value: v3(f0) }, uF1: { value: v3(f1) }, uSide: { value: v3(side) }, uIn: { value: v3(inn) }, uLift: { value: 0 }, uA: { value: A }, uB: { value: Bx } },
    vertexShader: 'varying vec3 vN; varying vec3 vL; void main(){ vN = normalize(normalMatrix * normal); vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uTop; uniform vec3 uF0; uniform vec3 uF1; uniform vec3 uSide; uniform vec3 uIn; uniform float uLift; uniform float uA; uniform float uB; varying vec3 vN; varying vec3 vL;' +
      'void main(){ vec3 n = normalize(vN); vec3 fr = mix(uF1, uF0, clamp((vL.y + 1.0) * 0.5, 0.0, 1.0));' +
      'float wt = smoothstep(0.5, 0.93, n.y), wf = smoothstep(0.45, 0.93, n.z), ws = smoothstep(0.45, 0.93, abs(n.x));' +
      'vec3 c = uIn; c = mix(c, uSide * (0.86 + 0.14 * step(0.0, -n.x)), ws); c = mix(c, fr, wf); c = mix(c, uTop, wt);' +
      // the walls inside the seam stay black, like the gap in the logo
      'float dA = abs(vL.x - uA) + step(0.06, vL.y), dB = abs(vL.x - uB) + step(0.06, -vL.y), dS = abs(vL.y) + step(0.06, uA - vL.x) + step(0.06, vL.x - uB);' +
      'float seam = 1.0 - smoothstep(0.0, 0.035, min(min(dA, dB), dS)); c = mix(c, vec3(0.012), seam * (1.0 - wf * 0.92));' +
      'c += uLift * 0.06; gl_FragColor = vec4(c, 1.0); }'
  });
  const mL = mat(0xffffff, 0xf0f0f0, 0xc6c6c6, 0xb2b2b2, 0x4a4a4a), mD = mat(0x9c9c9c, 0x767676, 0x444444, 0x3c3c3c, 0x1d1d1d);
  const half = { L: new THREE.Mesh(gL, mL), D: new THREE.Mesh(gD, mD) };
  const block = new THREE.Group(); block.add(half.L, half.D);

  // ---- the lit seam: a crisp core and a dim band on the front face and across the top (two bands, no bloom)
  const seamG = new THREE.Group();
  const strip = (p, q, w, plane) => { const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) + Math.min(w, 0.02), g = new THREE.PlaneGeometry(plane === 'top' ? w : len, plane === 'top' ? len : w); const m = new THREE.Mesh(g);
    if (plane === 'front') { m.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, 1.004); if (Math.abs(dx) < 1e-6) m.rotation.z = Math.PI / 2; }
    else { m.rotation.x = -Math.PI / 2; m.position.set(p.x, 1.004, (p.y + q.y) / 2); } return m; };
  const pts = [[A, -1], [A, 0], [Bx, 0], [Bx, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  const core = new THREE.MeshBasicMaterial({ color: 0xfff1de, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const band = new THREE.MeshBasicMaterial({ color: 0xffe9cc, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 3; i++) { seamG.add(strip(pts[i], pts[i + 1], 0.017, 'front'), strip(pts[i], pts[i + 1], 0.075, 'front')); }
  seamG.add(strip(new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, -1), 0.017, 'top'), strip(new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, -1), 0.075, 'top'));
  seamG.children.forEach((m, i) => { m.material = i % 2 ? band : core; m.renderOrder = 2; });
  block.add(seamG);
  // a black core fills the inside while the halves are locked, so the gap reads as a black seam instead of showing the page behind
  const core3 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.9), new THREE.MeshBasicMaterial({ color: 0x000000 })); block.add(core3);
  const rig = new THREE.Group(); rig.add(block); scene.add(rig);

  // ---- layout: front-on view. The block is born in the middle, then settles right of the copy (desktop) or above it (phone).
  let W = 1, Hh = 1;
  const target = () => mobile() ? { ax: 0.5, ay: 0.23 } : { ax: 0.79, ay: 0.45 };
  const st = { dx: LONG ? 3.6 : 1.1, dy: LONG ? 0.9 : 0.3, rot: LONG ? -0.6 : -0.2, glow: 0, lift: 0, scroll: 0, shake: 0, mx: 0, my: 0, tx: 0, ty: 0, born: performance.now(),
    ax: LONG ? 0.5 : target().ax, ay: LONG ? (mobile() ? 0.4 : 0.48) : target().ay, k: LONG ? (mobile() ? 1.7 : 1.5) : 1, gliding: false };
  function size() { const r = hero.getBoundingClientRect(); W = Math.max(1, r.width); Hh = Math.max(1, r.height); renderer.setSize(W, Hh, false); camera.aspect = W / Hh; if (!st.gliding && !LONG_PENDING()) { const T = target(); st.ax = T.ax; st.ay = T.ay; st.k = 1; } cam(); }
  function cam() { const m = mobile(), frac = (m ? 0.2 : Math.max(0.27, Math.min(0.34, 0.31 * (W / Hh) / 1.6))) * st.k, tilt = 0.27, D = 2.45 / (frac * 2 * Math.tan(THREE.MathUtils.degToRad(11)));
    camera.position.set(0, Math.sin(tilt) * D, Math.cos(tilt) * D); camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, Hh, W / 2 - st.ax * W, Hh / 2 - st.ay * Hh, W, Hh); camera.updateProjectionMatrix(); hero.style.setProperty('--hx', (st.ax * 100) + '%'); }
  let introDone = !LONG; const LONG_PENDING = () => !introDone;
  size(); addEventListener('resize', size);

  // ---- motion state
  const GAP = 0.032;
  function setSeam(v) { core.opacity = Math.min(1, v); band.opacity = Math.min(0.4, v * 0.2); }
  function glide() { const T = target(); if (!window.gsap || RM) { st.ax = T.ax; st.ay = T.ay; st.k = 1; introDone = true; cam(); locked(); return; }
    st.gliding = true; locked(); gsap.to(st, { ax: T.ax, ay: T.ay, k: 1, duration: 1.15, ease: 'power3.inOut', onComplete: () => { st.gliding = false; introDone = true; } }); }
  function lock(dur) { if (!window.gsap || RM) { st.dx = GAP; st.dy = GAP; st.rot = 0; st.glow = 1; setSeam(1); glide(); return; }
    const tl = gsap.timeline();
    tl.to(st, { dx: 0.42, dy: 0.12, rot: 0.08, duration: dur * 0.74, ease: 'power3.out' })
      .to(st, { dx: GAP, dy: GAP, rot: 0, duration: dur * 0.18, ease: 'power4.in' })
      .add(() => { st.shake = 1; if (!LONG) locked(); })
      .to(st, { glow: 1.9, duration: 0.07, ease: 'none' })
      .to(st, { shake: 0, duration: 0.4, ease: 'power2.out' }, '<')
      .to(st, { glow: 1, duration: 1.1, ease: 'power2.out' });
    if (LONG) tl.add(glide, '-=0.8');
    return tl; }
  function resettle() { if (!window.gsap || RM || st.busy) return; st.busy = true; const tl = gsap.timeline({ onComplete: () => { st.busy = false; } });
    tl.to(st, { dx: 0.5, dy: 0.18, glow: 0, rot: (Math.random() - .5) * 0.5, duration: 0.45, ease: 'power3.out' }).to(st, { dx: GAP, dy: GAP, rot: 0, duration: 0.32, ease: 'power4.in' })
      .add(() => { st.shake = 1; }).to(st, { glow: 2, duration: 0.06 }).to(st, { shake: 0, duration: 0.35 }, '<').to(st, { glow: 1, duration: 0.9, ease: 'power2.out' }); }
  setTimeout(() => lock(LONG ? 1.5 : 0.7), LONG ? 260 : 80);
  setTimeout(() => { if (!introDone && !st.gliding) glide(); else locked(); }, 3600); // the copy never waits on a stalled render

  // pointer: the block leans toward the cursor; a click re-settles it
  const onBlock = (cx, cy) => { const r = canvas.getBoundingClientRect(), x = (cx - r.left) / r.width, y = (cy - r.top) / r.height; return Math.hypot(x - st.ax, (y - st.ay) * Hh / W) < (mobile() ? .3 : .14); };
  addEventListener('pointermove', e => { st.tx = (e.clientX / innerWidth - 0.5); st.ty = (e.clientY / innerHeight - 0.5); canvas.style.cursor = onBlock(e.clientX, e.clientY) ? 'pointer' : 'default'; }, { passive: true });
  canvas.addEventListener('click', e => { if (onBlock(e.clientX, e.clientY)) resettle(); });

  // scroll-out: the halves come apart and drift up as the hero leaves
  function onScroll() { const r = hero.getBoundingClientRect(); st.scroll = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height * 0.9))); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  let visible = true, last = performance.now();
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(hero);
  function frame(now) { requestAnimationFrame(frame); if (!visible || document.hidden) { last = now; return; } const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = (now - st.born) / 1000;
    st.mx += (st.tx - st.mx) * Math.min(1, dt * 3.2); st.my += (st.ty - st.my) * Math.min(1, dt * 3.2);
    const sc = st.scroll, sp = sc * sc;
    const dx = st.dx + sp * 1.25, dy = st.dy + sp * 0.55;
    half.L.position.set(-dx, dy, 0); half.D.position.set(dx, -dy, 0); core3.visible = dx < 0.07 && dy < 0.07;
    half.L.rotation.set(0, 0, -sp * 0.16); half.D.rotation.set(0, 0, sp * 0.12);
    const idle = RM ? 0 : 1;
    rig.rotation.y = st.rot + st.mx * 0.42 + Math.sin(t * 0.35) * 0.05 * idle + sp * 0.5;
    rig.rotation.x = st.my * 0.16 + sp * 0.12;
    rig.position.y = Math.sin(t * 0.7) * 0.05 * idle + sc * 1.1;
    const sh = st.shake * 0.035; rig.position.x = (Math.random() - .5) * sh; block.position.y = (Math.random() - .5) * sh;
    setSeam(Math.max(0, st.glow * (1 - sp * 1.4)));
    if (st.gliding || !introDone) cam();
    renderer.render(scene, camera); }
  requestAnimationFrame(frame);
  window.__blockHero = { resettle, st };
}
if (canvas && hero) { try { start(); } catch (e) { console.error(e); H.classList.add('no-gl'); locked(); } } else locked();
