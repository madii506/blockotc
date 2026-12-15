/* BLOCK 3D: the mark as two extruded halves split along the stepped seam, flat studio shading, a crisp white seam light,
   and a black core that hides the gap while the halves are locked. Shared by the intro and the hero. */
import * as THREE from '/assets/vendor/three.module.min.js';
export { THREE };

export function makeBlock() {
  const s = 0.17, A = (0.5 - s) * 2 - 1, Bx = (0.5 + s) * 2 - 1, bev = 0.014;
  const shapeL = new THREE.Shape([new THREE.Vector2(-1, -1), new THREE.Vector2(A, -1), new THREE.Vector2(A, 0), new THREE.Vector2(Bx, 0), new THREE.Vector2(Bx, 1), new THREE.Vector2(-1, 1)]);
  const shapeD = new THREE.Shape([new THREE.Vector2(A, -1), new THREE.Vector2(1, -1), new THREE.Vector2(1, 1), new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, 0), new THREE.Vector2(A, 0)]);
  const ext = { depth: 2 - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 1 };
  const gL = new THREE.ExtrudeGeometry(shapeL, ext), gD = new THREE.ExtrudeGeometry(shapeD, ext);
  gL.translate(0, 0, -1 + bev); gD.translate(0, 0, -1 + bev);
  const v3 = h => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
  const mat = (top, f0, f1, side, inn) => new THREE.ShaderMaterial({
    uniforms: { uTop: { value: v3(top) }, uF0: { value: v3(f0) }, uF1: { value: v3(f1) }, uSide: { value: v3(side) }, uIn: { value: v3(inn) }, uA: { value: A }, uB: { value: Bx }, uFade: { value: 1 } },
    transparent: true,
    vertexShader: 'varying vec3 vN; varying vec3 vL; void main(){ vN = normalize(normalMatrix * normal); vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uTop; uniform vec3 uF0; uniform vec3 uF1; uniform vec3 uSide; uniform vec3 uIn; uniform float uA; uniform float uB; uniform float uFade; varying vec3 vN; varying vec3 vL;' +
      'void main(){ vec3 n = normalize(vN); vec3 fr = mix(uF1, uF0, clamp((vL.y + 1.0) * 0.5, 0.0, 1.0));' +
      'float wt = smoothstep(0.5, 0.93, n.y), wf = smoothstep(0.45, 0.93, n.z), ws = smoothstep(0.45, 0.93, abs(n.x));' +
      'vec3 c = uIn; c = mix(c, uSide * (0.86 + 0.14 * step(0.0, -n.x)), ws); c = mix(c, fr, wf); c = mix(c, uTop, wt);' +
      'float dA = abs(vL.x - uA) + step(0.06, vL.y), dB = abs(vL.x - uB) + step(0.06, -vL.y), dS = abs(vL.y) + step(0.06, uA - vL.x) + step(0.06, vL.x - uB);' +
      'float seam = 1.0 - smoothstep(0.0, 0.035, min(min(dA, dB), dS)); c = mix(c, vec3(0.012), seam * (1.0 - wf * 0.92));' +
      'gl_FragColor = vec4(c, uFade); }'
  });
  const L = new THREE.Mesh(gL, mat(0xffffff, 0xf0f0f0, 0xc6c6c6, 0xb2b2b2, 0x4a4a4a)), D = new THREE.Mesh(gD, mat(0x9c9c9c, 0x767676, 0x444444, 0x3c3c3c, 0x1d1d1d));
  const group = new THREE.Group(); group.add(L, D);
  // the seam light: a crisp white core and a faint band, on the front face and across the top
  const seamG = new THREE.Group();
  const strip = (p, q, w, plane) => { const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) + Math.min(w, 0.02), g = new THREE.PlaneGeometry(plane === 'top' ? w : len, plane === 'top' ? len : w); const m = new THREE.Mesh(g);
    if (plane === 'front') { m.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, 1.004); if (Math.abs(dx) < 1e-6) m.rotation.z = Math.PI / 2; } else { m.rotation.x = -Math.PI / 2; m.position.set(p.x, 1.004, (p.y + q.y) / 2); } return m; };
  const pts = [[A, -1], [A, 0], [Bx, 0], [Bx, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  const core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const band = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 3; i++) seamG.add(strip(pts[i], pts[i + 1], 0.017, 'front'), strip(pts[i], pts[i + 1], 0.075, 'front'));
  seamG.add(strip(new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, -1), 0.017, 'top'), strip(new THREE.Vector2(Bx, 1), new THREE.Vector2(Bx, -1), 0.075, 'top'));
  seamG.children.forEach((m, i) => { m.material = i % 2 ? band : core; m.renderOrder = 2; });
  group.add(seamG);
  const fill = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.9), new THREE.MeshBasicMaterial({ color: 0x000000 })); group.add(fill);
  const GAP = 0.032;
  return {
    group, L, D, GAP,
    setSeam(v) { core.opacity = Math.max(0, Math.min(1, v)); band.opacity = Math.max(0, Math.min(0.32, v * 0.16)); },
    setSplit(dx, dy) { L.position.set(-dx, dy, 0); D.position.set(dx, -dy, 0); fill.visible = dx < 0.07 && dy < 0.07; },
    setFade(f) { L.material.uniforms.uFade.value = f; D.material.uniforms.uFade.value = f; }
  };
}

// a renderer that falls back quietly when WebGL isn't available
export function makeRenderer(canvas, mobile) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  if (!r.getContext()) throw new Error('no gl');
  r.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2)); r.setClearColor(0x000000, 0); return r;
}
