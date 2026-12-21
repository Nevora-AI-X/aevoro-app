// AEVORO 3D: hero (particle assembly + cinematic rotation), interactive exploded view
// (scan beam, separate, select, reassemble) and concept product renders.
// Every device and part here is a CONCEPT placeholder until real models and specs exist.
import * as THREE from './lib/three.module.min.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { RoundedBoxGeometry } from './lib/RoundedBoxGeometry.js';
import { MeshSurfaceSampler } from './lib/MeshSurfaceSampler.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches;
const C = { blue: '#168BFF', ice: '#8BD9FF', cyan: '#35D9F5', ti: '#BFC9D4', chrome: '#8493A3', navy: '#071426' };
const $ = id => document.getElementById(id);
const clamp01 = x => Math.min(1, Math.max(0, x));
const easeIO = x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = x => 1 - Math.pow(1 - clamp01(x), 4);

// ---------- tween helper ----------
function tween(dur, fn, ease = easeIO) {
  return new Promise(res => {
    if (reduce || dur <= 0) { fn(1); return res(); }
    const t0 = performance.now();
    const step = now => { const k = clamp01((now - t0) / (dur * 1000)); fn(ease(k)); k < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  });
}
const wait = s => new Promise(r => setTimeout(r, reduce ? 0 : s * 1000));

// ---------- materials ----------
const MAT = {
  titanium: () => new THREE.MeshPhysicalMaterial({ color: '#E4E9EF', metalness: .9, roughness: .26, clearcoat: 1, clearcoatRoughness: .1 }),
  satin: () => new THREE.MeshPhysicalMaterial({ color: C.ti, metalness: .75, roughness: .42 }),
  chrome: () => new THREE.MeshPhysicalMaterial({ color: '#AEB9C6', metalness: 1, roughness: .18 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: '#0A1A30', metalness: .3, roughness: .05, clearcoat: 1, clearcoatRoughness: .02 }),
  pcb: () => new THREE.MeshPhysicalMaterial({ color: '#0E2A4A', metalness: .4, roughness: .55 }),
  cell: () => new THREE.MeshPhysicalMaterial({ color: '#3A4A5E', metalness: .85, roughness: .3, clearcoat: .6 }),
  glow: (c = C.ice) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }),
};

function lathe(pts, phiStart = 0, phiLen = Math.PI * 2, seg = 128) {
  const curve = new THREE.SplineCurve(pts.map(p => new THREE.Vector2(p[0], p[1])));
  return new THREE.LatheGeometry(curve.getPoints(140), seg, phiStart, phiLen);
}
const BODY = [[0.001, .16], [.42, .16], [.46, .22], [.46, .4], [.4, 1.0], [.315, 1.55], [.29, 1.92], [.33, 2.16], [.37, 2.28], [.001, 2.3]];

// ---------- concept device: handheld monitor, built from separable parts ----------
const PARTS = [
  { key: 'head', name: 'Display module', dir: [0, 1.55, .35], fn: 'Shows readings, guidance and device status to the user.', eng: 'Design intent: a curved glass display set in a titanium-tone bezel, angled toward the user’s eyes.', ben: 'Clear results at a glance, without needing a phone.', specs: [['Display type', 'TBC'], ['Size', 'TBC'], ['Touch input', 'TBC']] },
  { key: 'sensor', name: 'Sensor array', dir: [-1.65, 1.05, .2], fn: 'Captures the body signals the device measures.', eng: 'Design intent: a sealed sensing window with an optical lens ring.', ben: 'Quiet, non-invasive measurement.', specs: [['Signals measured', 'TBC'], ['Sampling rate', 'TBC'], ['Accuracy', 'TBC, after validation']] },
  { key: 'board', name: 'Main control board', dir: [1.85, .35, .25], fn: 'Runs the device and its on-device AI.', eng: 'Design intent: a compact board with a dedicated processor for AI inference.', ben: 'Fast insight that keeps working offline.', specs: [['Processor', 'TBC'], ['Memory', 'TBC'], ['Connectivity', 'TBC']] },
  { key: 'cell', name: 'Power system', dir: [-1.75, -.15, .35], fn: 'Stores energy and powers every system.', eng: 'Design intent: a rechargeable cell with protected charging.', ben: 'Long use between charges.', specs: [['Capacity', 'TBC'], ['Charge time', 'TBC'], ['Battery life', 'TBC']] },
  { key: 'frame', name: 'Internal structure', dir: [0, 0, 0], fn: 'Holds every component in exact alignment.', eng: 'Design intent: a rigid internal frame that locates parts precisely.', ben: 'Durability and consistent performance.', specs: [['Material', 'TBC'], ['Mass', 'TBC']] },
  { key: 'front', name: 'Outer housing · front', dir: [.75, 0, 1.6], fn: 'Encloses and protects the internals and forms the grip.', eng: 'Design intent: a two-piece precision shell with sealed seams.', ben: 'Comfortable to hold, easy to clean.', specs: [['Material', 'TBC'], ['Ingress protection', 'TBC'], ['Weight', 'TBC']] },
  { key: 'back', name: 'Outer housing · back', dir: [-.6, 0, -1.55], fn: 'Closes the housing and carries the charging contacts.', eng: 'Design intent: matched to the front shell with hidden fixings.', ben: 'A seamless, durable body.', specs: [['Material', 'TBC'], ['Finish', 'Titanium tone (concept)']] },
  { key: 'dock', name: 'Charging dock', dir: [0, -1.05, 0], fn: 'Holds and charges the device between uses.', eng: 'Design intent: a weighted base with a light ring that shows charge status.', ben: 'Always ready, always in the same place.', specs: [['Input power', 'TBC'], ['Charging method', 'TBC']] },
];

function buildDevice() {
  const root = new THREE.Group();
  const parts = {};
  const add = (key, ...meshes) => { const g = new THREE.Group(); meshes.forEach(m => g.add(m)); root.add(g); parts[key] = g; return g; };

  // housing halves
  const front = new THREE.Mesh(lathe(BODY, -Math.PI / 2, Math.PI), MAT.titanium());
  const back = new THREE.Mesh(lathe(BODY, Math.PI / 2, Math.PI), MAT.titanium());
  front.material.side = back.material.side = THREE.DoubleSide;
  const band = new THREE.Mesh(new THREE.TorusGeometry(.372, .012, 12, 128, Math.PI), MAT.glow(C.cyan)); band.rotation.set(Math.PI / 2, 0, Math.PI); band.position.y = 1.2;
  const btn = new THREE.Mesh(new THREE.CapsuleGeometry(.045, .16, 8, 24), MAT.chrome()); btn.position.set(0, 1.62, .32); btn.rotation.x = -.12;
  add('front', front, band, btn);
  const band2 = band.clone(); band2.rotation.z = 0;
  add('back', back, band2);

  // internal frame
  const fm = MAT.satin(); const frame = [];
  [.45, 1.15, 1.85].forEach(y => { const r = new THREE.Mesh(new THREE.TorusGeometry(y > 1.5 ? .26 : .33, .016, 10, 96), fm); r.rotation.x = Math.PI / 2; r.position.y = y; frame.push(r); });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const rod = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, 1.45, 10), fm); rod.position.set(Math.cos(a) * .27, 1.15, Math.sin(a) * .27); frame.push(rod); }
  add('frame', ...frame);

  // power cell
  const cell = new THREE.Mesh(new THREE.CapsuleGeometry(.18, .55, 12, 48), MAT.cell()); cell.position.y = .78;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .05, 32), MAT.chrome()); cap.position.y = 1.15;
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(.182, .008, 8, 64), MAT.glow(C.blue)); stripe.rotation.x = Math.PI / 2; stripe.position.y = .78;
  add('cell', cell, cap, stripe);

  // control board
  const pcb = new THREE.Mesh(new RoundedBoxGeometry(.4, .58, .04, 3, .015), MAT.pcb()); pcb.position.set(0, 1.55, 0);
  const chip = new THREE.Mesh(new RoundedBoxGeometry(.2, .2, .04, 2, .01), MAT.chrome()); chip.position.set(0, 1.58, .035);
  const ai = new THREE.Mesh(new THREE.PlaneGeometry(.08, .08), MAT.glow(C.cyan)); ai.position.set(0, 1.58, .057);
  const traces = [];
  for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.PlaneGeometry(.006, .18 + Math.random() * .1), MAT.glow(C.ice)); t.position.set(-.14 + i * .056, 1.36, .022); traces.push(t); }
  const small1 = new THREE.Mesh(new THREE.BoxGeometry(.07, .05, .03), MAT.satin()); small1.position.set(.12, 1.76, .03);
  const small2 = small1.clone(); small2.position.set(-.12, 1.76, .03);
  add('board', pcb, chip, ai, small1, small2, ...traces);

  // sensor array
  const sBody = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .1, 64), MAT.satin()); sBody.position.y = 2.12;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.11, 48), MAT.glass()); lens.rotation.x = -Math.PI / 2; lens.position.y = 2.172;
  const lring = new THREE.Mesh(new THREE.TorusGeometry(.17, .01, 8, 64), MAT.glow(C.cyan)); lring.rotation.x = Math.PI / 2; lring.position.y = 2.172;
  add('sensor', sBody, lens, lring);

  // display head
  const head = new THREE.Group(); head.position.set(0, 2.42, .06); head.rotation.x = -.5;
  const hs = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), MAT.titanium()); hs.scale.set(.6, .2, .48);
  const scr = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), MAT.glass()); scr.scale.set(.52, .16, .39); scr.position.y = .065;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .011, 10, 128), MAT.glow(C.ice)); ring.rotation.x = Math.PI / 2; ring.scale.set(.4, .29, 1); ring.position.y = .215;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(.07, 48), MAT.glow(C.cyan)); dot.rotation.x = -Math.PI / 2; dot.position.y = .228;
  head.add(hs, scr, ring, dot);
  add('head', head);

  // charging dock
  const dock = new THREE.Mesh(lathe([[0.001, 0], [.86, 0], [.92, .04], [.9, .12], [.62, .16], [.001, .16]]), MAT.satin());
  const dRing = new THREE.Mesh(new THREE.TorusGeometry(.9, .012, 10, 160), MAT.glow(C.cyan)); dRing.rotation.x = Math.PI / 2; dRing.position.y = .07;
  add('dock', dock, dRing);

  // base positions and unique materials for highlight
  for (const [k, g] of Object.entries(parts)) {
    g.userData = { key: k, base: g.position.clone() };
    g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.userData.part = k; o.userData.orig = { emissive: o.material.emissive?.clone(), ei: o.material.emissiveIntensity }; } });
  }
  return { root, parts };
}

// other concept products (for shop renders)
function buildWearable() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(lathe([[0.001, 0], [.62, 0], [.82, .06], [.9, .18], [.86, .3], [.7, .42], [.38, .5], [.001, .52]]), MAT.titanium()); g.add(shell);
  const face = new THREE.Mesh(new THREE.SphereGeometry(.5, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2), MAT.glass()); face.scale.set(1, .18, 1); face.position.y = .44; g.add(face);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.52, .014, 12, 128), MAT.glow(C.cyan)); ring.rotation.x = Math.PI / 2; ring.position.y = .445; g.add(ring);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new RoundedBoxGeometry(.7, .08, .7, 4, .04), MAT.cell()); st.position.set(s * 1.1, .12, 0); g.add(st); }
  g.rotation.x = .5; g.position.y = .6; const h = new THREE.Group(); h.add(g); return h;
}
function buildHub() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(1.9, .26, 1.1, 6, .12), MAT.satin()); base.position.y = .13; g.add(base);
  const neck = new THREE.Mesh(new RoundedBoxGeometry(.34, .7, .24, 4, .1), MAT.titanium()); neck.position.set(0, .55, -.2); neck.rotation.x = -.18; g.add(neck);
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.1, 1.35, .2, 8, .09), MAT.titanium()); body.position.set(0, 1.45, -.05); body.rotation.x = -.14; g.add(body);
  const scr = new THREE.Mesh(new RoundedBoxGeometry(1.86, 1.12, .04, 6, .05), MAT.glass()); scr.position.z = .1; body.add(scr);
  [.35, .6, .45, .8, .55].forEach((h, i) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(.16, h * .7), MAT.glow(i === 3 ? C.cyan : C.ice)); b.position.set(-.6 + i * .3, -.35 + h * .35, .125); body.add(b); });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.5, .02, .02), MAT.glow(C.cyan)); strip.position.set(0, .2, .56); g.add(strip);
  return g;
}

// ---------- shared scene bits ----------
function makeRenderer(canvas, opts = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, ...opts });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.outputColorSpace = THREE.SRGBColorSpace;
  return r;
}
function studio(scene, renderer, dark) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  const key = new THREE.DirectionalLight('#ffffff', dark ? 2.4 : 2.0); key.position.set(-4, 6, 5); scene.add(key);
  const rim = new THREE.PointLight(C.blue, dark ? 40 : 26, 12); rim.position.set(2.5, 2.6, -3); scene.add(rim);
  const rim2 = new THREE.PointLight(C.cyan, dark ? 18 : 8, 10); rim2.position.set(-3, 1.2, -2); scene.add(rim2);
  return { key, rim };
}
function softTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, inner); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const DOT = softTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
const SHADOW = softTexture('rgba(16,28,44,.35)', 'rgba(16,28,44,0)');
function contactShadow(w) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ map: SHADOW, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .002; return m;
}
function setOpacity(root, a) {
  root.traverse(o => { if (o.isMesh) { o.material.transparent = a < 1; o.material.opacity = a; o.material.depthWrite = a > .5; } });
}

// ---------- DNA HELIX (decorative, behind the hero device) ----------
// A slow, transparent double helix in the brand blues. The side turned away from the camera
// and both ends fade out, a soft highlight travels up the strands, and phones get fewer
// segments and a lighter tint. With reduced motion it is drawn once and stays still.
// DNA double helix drawn as particle dust: two strands, base pairs and a few drifting motes.
// Depth of field: points away from the focal depth grow larger, softer and fainter, so the
// strand facing the viewer stays crisp while the far one dissolves into bokeh.
function dnaHelix() {
  const R = .8, L = 10.4, TURN = 3.1, twist = Math.PI * 2 / TURN;
  const NS = small ? 4200 : 11000, PAIRS = small ? 46 : 70, PER = small ? 26 : 54, MOTES = small ? 240 : 650, HAZE = small ? 260 : 640;
  const n = NS * 2 + PAIRS * PER + MOTES + HAZE * 2;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n), kind = new Float32Array(n);
  const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
  let i = 0;
  const put = (x, y, z, k) => { pos.set([x, y, z], i * 3); seed[i] = Math.random(); kind[i] = k; i++; };
  for (const phase of [0, Math.PI]) for (let j = 0; j < NS; j++) {       // strands: a dense core with a few strays
    const y = -L / 2 + L * (j + Math.random()) / NS, a = y * twist + phase, s = Math.random() < .1 ? .12 : .04;
    put(R * Math.cos(a) + gauss() * s, y + gauss() * s * .6, R * Math.sin(a) + gauss() * s, 0);
  }
  for (let j = 0; j < PAIRS; j++) {                                        // base pairs: a fine line of dust across
    const y = -L / 2 + L * (j + .5) / PAIRS, a = y * twist;
    for (let k = 0; k < PER; k++) {
      const v = 1 - 2 * (.08 + .84 * Math.random());
      put(R * Math.cos(a) * v + gauss() * .01, y + gauss() * .01, R * Math.sin(a) * v + gauss() * .01, 1);
    }
  }
  for (let j = 0; j < MOTES; j++) {                                        // motes drifting around the helix
    const r = R * (1.25 + Math.random() * 1.8), a = Math.random() * Math.PI * 2;
    put(r * Math.cos(a), -L / 2 + L * Math.random(), r * Math.sin(a), 2);
  }
  for (const phase of [0, Math.PI]) for (let j = 0; j < HAZE; j++) {     // a soft glow along each strand
    const y = -L / 2 + L * (j + Math.random()) / HAZE, a = y * twist + phase;
    put(R * Math.cos(a) + gauss() * .04, y, R * Math.sin(a) + gauss() * .04, 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  const U = {
    uTime: { value: 0 }, uFade: { value: 0 }, uPulse: { value: 1e9 }, uScale: { value: 1 }, uFocus: { value: 12 }, uRange: { value: R * 1.5 },
    uHalfL: { value: L / 2 }, uMotion: { value: reduce ? 0 : 1 }, uLight: { value: small ? .95 : 1 },
    uNear: { value: new THREE.Color('#1D6FE0') }, uMid: { value: new THREE.Color('#5BB0FF') }, uFar: { value: new THREE.Color('#CDE8FF') }, uGlint: { value: new THREE.Color('#FFFFFF') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      uniform float uTime, uFade, uPulse, uScale, uFocus, uRange, uHalfL, uMotion, uLight;
      uniform vec3 uNear, uMid, uFar, uGlint;
      attribute float aSeed, aKind;
      varying float vAlpha, vBlur; varying vec3 vColor;
      void main() {
        vec3 p = position;
        if (aKind > 1.5) {                       // motes drift upwards and wrap around
          p.y = mod(p.y + uHalfL + uTime * (.04 + .07 * aSeed) * uMotion, 2. * uHalfL) - uHalfL;
          p.x += sin(uTime * .35 + aSeed * 40.) * .06 * uMotion;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float depth = -mv.z;
        float blur = clamp(abs(depth - uFocus) / uRange, 0., 1.);
        float ends = clamp((uHalfL - abs(p.y)) / 1.5, 0., 1.);
        float glow = exp(-pow(p.y - uPulse, 2.) / .3);
        float glint = aSeed > .975 ? pow(max(0., sin(uTime * (.6 + aSeed) * uMotion + aSeed * 500.)), 14.) : 0.;
        float tw = .75 + .25 * sin(uTime * (1. + 2. * aSeed) * uMotion + aSeed * 90.);
        float base = aKind < .5 ? .7 : (aKind < 1.5 ? .6 : (aKind < 2.5 ? .32 : .055));
        vAlpha = uFade * uLight * ends * (base * tw * (1. - .7 * blur) + (glow * .35 + glint * .9) * step(aKind, 1.5));
        vBlur = aKind > 2.5 ? 1. : blur;
        float size = (aKind < .5 ? 1. : (aKind < 1.5 ? .7 : (aKind < 2.5 ? .85 : 6.))) * (.55 + .9 * aSeed * aSeed) * (1. + 2.6 * blur) * (1. + 1.6 * glint);
        gl_PointSize = uScale * size / depth;
        vColor = blur < .5 ? mix(uNear, uMid, blur * 2.) : mix(uMid, uFar, blur * 2. - 1.);
        vColor = mix(vColor, uGlint, glint);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vAlpha, vBlur; varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        if (d > 1.) discard;
        float crisp = 1. - smoothstep(.45, 1., d);
        float soft = exp(-d * d * 2.6) * (1. - d * d);
        gl_FragColor = vec4(vColor, mix(crisp, soft * .75, vBlur) * vAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false;
  const group = new THREE.Group(), spin = new THREE.Group(); spin.add(points); group.add(spin);
  group.traverse(o => { o.renderOrder = -1; });

  const v = new THREE.Vector3();
  // Call after the camera or canvas size changes. h: drawing-buffer height in pixels.
  function resize(cam, h) {
    cam.updateMatrixWorld(); group.updateMatrixWorld(true);
    group.getWorldPosition(v).applyMatrix4(cam.matrixWorldInverse);
    U.uFocus.value = -v.z - R * .55;                                  // focus on the strand nearest the viewer
    U.uScale.value = (small ? .025 : .019) * h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  }
  // Called every frame. fade: 0..1 entrance; t: seconds since load.
  function update(t, fade) {
    spin.rotation.y = reduce ? .5 : t * .18;
    U.uTime.value = t; U.uFade.value = clamp01(fade);
    U.uPulse.value = reduce ? 1e9 : ((t * .8) % (L + 4)) - L / 2 - 2;   // a highlight travelling upwards
  }
  return { group, update, resize };
}

// ---------- HERO ----------
function hero() {
  const canvas = $('hero3d'); if (!canvas) return;
  const box = canvas.parentElement;
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  studio(scene, renderer, false);
  const { root } = buildDevice();
  const holder = new THREE.Group(); holder.add(root); scene.add(holder);
  root.position.y = -1.25;
  const shadow = contactShadow(3.2); shadow.position.y = -1.25; scene.add(shadow);

  // B moment: particle assembly. Sample the device surface.
  root.updateMatrixWorld(true);
  const N = small ? 2200 : 5200, target = new Float32Array(N * 3), start = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  const meshes = []; root.traverse(o => { if (o.isMesh && o.geometry.attributes.position.count > 60) meshes.push(o); });
  const area = meshes.map(m => { m.geometry.computeBoundingBox(); const s = new THREE.Vector3(); m.geometry.boundingBox.getSize(s); const sc = new THREE.Vector3(); m.getWorldScale(sc); return Math.max(.02, s.x * sc.x * s.y * sc.y + s.y * sc.y * s.z * sc.z + s.x * sc.x * s.z * sc.z); });
  const tot = area.reduce((a, b) => a + b, 0);
  let k = 0; const p = new THREE.Vector3();
  meshes.forEach((m, i) => {
    const n = i === meshes.length - 1 ? N - k : Math.round(N * area[i] / tot);
    const sampler = new MeshSurfaceSampler(m).build();
    for (let j = 0; j < n && k < N; j++, k++) {
      sampler.sample(p); p.applyMatrix4(m.matrixWorld);
      target.set([p.x, p.y, p.z], k * 3);
      const r = 3 + Math.random() * 3, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      start.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * .6, r * Math.sin(ph) * Math.sin(th)], k * 3);
    }
  });
  pos.set(start);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ map: DOT, color: C.blue, size: small ? .03 : .024, transparent: true, opacity: .95, depthWrite: false });
  const points = new THREE.Points(pg, pm); holder.add(points);
  // orbiting holographic ring
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.75, .004, 8, 256), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: .45 }));
  halo.rotation.x = Math.PI / 2 - .2; halo.position.y = -.2; scene.add(halo);
  // DNA helix behind the device, tilted, pushed back so the device stays in front
  const dna = dnaHelix();
  dna.group.position.set(small ? .1 : .35, -.15, -2.9); dna.group.rotation.z = -.38; scene.add(dna.group);

  const cam = new THREE.PerspectiveCamera(28, 1, .1, 50);
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.position.set(0, .45, 9.6 / Math.min(1, cam.aspect)); cam.lookAt(0, -.05, 0); cam.updateProjectionMatrix(); dna.resize(cam, renderer.getDrawingBufferSize(new THREE.Vector2()).y); };
  fit(); const ro = new ResizeObserver(fit); ro.observe(box);

  let mx = 0, my = 0, tx = 0, ty = 0;
  addEventListener('pointermove', e => { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5; }, { passive: true });
  let visible = true; new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(box);
  const deg = $('deg');

  const t0 = performance.now();
  const ASSEMBLE = 2.2, MORPH = .9;
  setOpacity(root, reduce ? 1 : 0);
  if (reduce) points.visible = false;
  let solid = reduce;
  function render(now) {
    const t = (now - t0) / 1000;
    if (!solid) {
      const a = easeIO(clamp01(t / ASSEMBLE)), arr = pg.attributes.position.array;
      for (let i = 0; i < N * 3; i++) arr[i] = start[i] + (target[i] - start[i]) * a;
      pg.attributes.position.needsUpdate = true;
      const m = clamp01((t - ASSEMBLE + .25) / MORPH);
      setOpacity(root, m); pm.opacity = .95 * (1 - m);
      if (m >= 1) { solid = true; points.visible = false; setOpacity(root, 1); }
    }
    mx += (tx - mx) * .06; my += (ty - my) * .06;
    const spin = reduce ? .6 : .6 + t * .32;
    holder.rotation.y = spin + mx * .9;
    holder.rotation.x = my * .25;
    holder.position.y = reduce ? 0 : Math.sin(t * 1.1) * .05;
    halo.rotation.z = t * .15;
    dna.update(t, reduce ? 1 : easeOut((t - ASSEMBLE + .6) / 1.8));
    if (deg) deg.textContent = String(Math.round(((spin * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0') + '°';
    renderer.render(scene, cam);
  }
  renderer.compile(scene, cam);
  render(performance.now());
  canvas.classList.add('on');
  if (!reduce) renderer.setAnimationLoop(now => { if (visible && !document.hidden) render(now); });
}

// ---------- EXPLODED VIEW ----------
function exploded() {
  const canvas = $('explode3d'); if (!canvas) return;
  const box = $('xcanvas');
  const renderer = makeRenderer(canvas);
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  studio(scene, renderer, true);
  const { root, parts } = buildDevice();
  const spin = new THREE.Group(); spin.add(root); scene.add(spin);
  root.position.y = -1.2;

  // floor rings
  const floor = new THREE.Group(); floor.position.y = -1.2; scene.add(floor);
  [1.3, 1.7, 2.3].forEach((r, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - .006, r + .006, 160), new THREE.MeshBasicMaterial({ color: i ? C.ice : C.cyan, transparent: true, opacity: i ? .25 : .7, side: THREE.DoubleSide, toneMapped: false })); m.rotation.x = -Math.PI / 2; floor.add(m); });

  // B moment: scanning beam
  const beam = new THREE.Group(); beam.visible = false; scene.add(beam);
  const bc = document.createElement('canvas'); bc.width = 4; bc.height = 64; const bg = bc.getContext('2d');
  const gr = bg.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(53,217,245,0)'); gr.addColorStop(.85, 'rgba(53,217,245,.55)'); gr.addColorStop(1, 'rgba(220,250,255,1)'); bg.fillStyle = gr; bg.fillRect(0, 0, 4, 64);
  const btex = new THREE.CanvasTexture(bc);
  const sheet = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, .5, 96, 1, true), new THREE.MeshBasicMaterial({ map: btex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sheet.position.y = .25; beam.add(sheet);
  const bring = new THREE.Mesh(new THREE.TorusGeometry(1.15, .008, 8, 160), MAT.glow('#DFFAFF')); bring.rotation.x = Math.PI / 2; beam.add(bring);
  const blight = new THREE.PointLight(C.cyan, 0, 3); beam.add(blight);

  const cam = new THREE.PerspectiveCamera(32, 1, .1, 60);
  const look = new THREE.Vector3(0, .3, 0);
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; const d = 11.5 / Math.min(1, cam.aspect * .95); cam.position.set(d * .4, 2.4, d * .9); cam.lookAt(look); cam.updateProjectionMatrix(); };
  fit(); new ResizeObserver(fit).observe(box);

  // state
  const S = { ex: 0, rot: .35, sel: null, busy: false, auto: false };
  const stageTxt = $('stageTxt');
  const setStage = (n, t) => { stageTxt.textContent = `Stage ${n} · ${t}`; };

  // labels + part buttons
  const lblWrap = $('labels'), btnWrap = $('partBtns');
  const lbl = {}, pbtn = {};
  for (const P of PARTS) {
    const l = document.createElement('button'); l.className = 'lbl'; l.type = 'button'; l.textContent = P.name; l.addEventListener('click', () => select(P.key)); lblWrap.appendChild(l); lbl[P.key] = l;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = P.name; b.addEventListener('click', async () => { if (S.ex < .9) await separate(); select(P.key); }); btnWrap.appendChild(b); pbtn[P.key] = b;
  }

  function select(key) {
    S.sel = key;
    const P = PARTS.find(p => p.key === key);
    for (const [k, g] of Object.entries(parts)) g.traverse(o => {
      if (!o.isMesh || !o.material.emissive) return;
      if (k === key) { o.material.emissive.set(C.blue); o.material.emissiveIntensity = .35; }
      else { o.material.emissive.copy(o.userData.orig.emissive); o.material.emissiveIntensity = o.userData.orig.ei; }
    });
    for (const [k, g] of Object.entries(parts)) setOpacity(g, !key || k === key ? 1 : .28);
    Object.entries(lbl).forEach(([k, el]) => el.classList.toggle('sel', k === key));
    Object.entries(pbtn).forEach(([k, el]) => el.classList.toggle('on', k === key));
    if (!P) { $('pIdx').textContent = 'Component'; $('pName').textContent = 'Select a component'; return; }
    const i = PARTS.indexOf(P) + 1;
    $('pIdx').textContent = `Component ${String(i).padStart(2, '0')} of ${String(PARTS.length).padStart(2, '0')} · concept`;
    $('pName').textContent = P.name; $('pFn').textContent = P.fn; $('pEng').textContent = P.eng; $('pBen').textContent = P.ben;
    const tb = $('pSpecs').tBodies[0]; tb.textContent = '';
    for (const [a, b] of P.specs) { const tr = tb.insertRow(); tr.insertCell().textContent = a; tr.insertCell().textContent = b; }
    if (S.ex > .5) setStage(4, 'Interactive explanation');
  }
  const clearSel = () => select(null);

  async function scan() {
    beam.visible = true;
    await tween(1.5, k => { beam.position.y = 1.6 - k * 2.9; blight.intensity = 30 * Math.sin(k * Math.PI); sheet.material.opacity = Math.sin(k * Math.PI); bring.material.opacity = 1; }, x => x);
    beam.visible = false;
  }
  async function separate() {
    if (S.busy && !S.auto) return; S.busy = true; clearSel();
    setStage(2, 'Deconstruction · scanning');
    await scan();
    setStage(2, 'Deconstruction');
    const from = S.ex; await tween(1.6, k => { S.ex = from + (1 - from) * k; });
    setStage(3, 'Component exploration'); S.busy = false;
  }
  async function reassemble() {
    if (S.busy && !S.auto) return; S.busy = true; clearSel();
    setStage(5, 'Reassembly');
    const from = S.ex; await tween(1.4, k => { S.ex = from * (1 - k); });
    setStage(6, 'Final product reveal');
    const r0 = S.rot; await tween(1.6, k => { S.rot = r0 + k * Math.PI * 2; flare = Math.sin(k * Math.PI); }, easeOut);
    S.busy = false;
  }
  async function explore() {
    if (S.busy) return; S.auto = true; S.busy = true;
    setButtons('bExplore');
    clearSel();
    if (S.ex > .01) { const f = S.ex; await tween(1, k => { S.ex = f * (1 - k); }); }
    setStage(1, 'Complete device');
    const r0 = S.rot; await tween(2.4, k => { S.rot = r0 + k * Math.PI * 2; });
    await separate(); S.busy = true;
    await wait(.8);
    for (const key of ['board', 'sensor', 'cell']) { if (!S.auto) return; select(key); await wait(2); }
    if (!S.auto) return;
    await reassemble();
    S.auto = false; S.busy = false; setButtons(null);
  }
  const setButtons = id => ['bExplore', 'bSeparate', 'bReassemble'].forEach(b => $(b).classList.toggle('on', b === id));
  const stopAuto = () => { S.auto = false; S.busy = false; };
  $('bExplore').addEventListener('click', () => { touched = true; explore(); });
  $('bSeparate').addEventListener('click', () => { touched = true; stopAuto(); setButtons('bSeparate'); separate(); });
  $('bReassemble').addEventListener('click', () => { touched = true; stopAuto(); setButtons('bReassemble'); reassemble(); });

  // scroll-triggered storytelling: first time the stage enters view, run the sequence
  let touched = false, played = false;
  new IntersectionObserver(es => { if (es[0].isIntersecting && !played && !touched) { played = true; setTimeout(() => { if (!touched) explore(); }, 400); } }, { threshold: .55 }).observe(box);

  // drag to rotate, click to pick
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null, dragRot = 0, flare = 0;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, r: S.rot, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (down) { const dx = e.clientX - down.x; if (Math.abs(dx) > 4) { down.moved = true; touched = true; } S.rot = down.r + dx * .008; return; }
    const hit = pick(e); canvas.classList.toggle('pick', !!hit && S.ex > .5);
  });
  canvas.addEventListener('pointerup', e => { const d = down; down = null; if (d && !d.moved) { const hit = pick(e); if (hit && S.ex > .5) { touched = true; stopAuto(); select(hit); } else if (S.ex > .5) clearSel(); } });
  function pick(e) {
    const b = canvas.getBoundingClientRect(); ndc.set((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height * 2 - 1));
    ray.setFromCamera(ndc, cam); const h = ray.intersectObject(root, true)[0];
    return h ? h.object.userData.part : null;
  }

  let visible = true; new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(box);
  const tmp = new THREE.Vector3();
  const t0 = performance.now();
  function render(now) {
    const t = (now - t0) / 1000;
    const e = S.ex;
    for (const P of PARTS) {
      const g = parts[P.key], b = g.userData.base;
      const bob = reduce ? 0 : Math.sin(t * 1.3 + P.dir[0] * 3) * .04 * e;
      g.position.set(b.x + P.dir[0] * e, b.y + P.dir[1] * e + bob, b.z + P.dir[2] * e);
      g.rotation.y = (P.dir[0] ? Math.sign(P.dir[0]) * .35 : 0) * e;
    }
    if (!S.auto && !down && !reduce && e < .5 && !S.busy) S.rot += .0025;
    spin.rotation.y = S.rot;
    floor.rotation.y = -t * .05;
    renderer.toneMappingExposure = 1.1 + flare * .35;
    renderer.render(scene, cam);
    // labels
    const w = box.clientWidth, h = box.clientHeight, show = e > .6;
    for (const P of PARTS) {
      const el = lbl[P.key];
      el.classList.toggle('show', show && !small);
      if (!show) continue;
      const g = parts[P.key]; const bb = new THREE.Box3().setFromObject(g); bb.getCenter(tmp); tmp.y = bb.max.y + .12;
      tmp.project(cam);
      el.style.left = ((tmp.x + 1) / 2 * w) + 'px'; el.style.top = ((1 - tmp.y) / 2 * h) + 'px';
    }
  }
  renderer.compile(scene, cam);
  render(performance.now());
  renderer.setAnimationLoop(now => { if (visible && !document.hidden) render(now); });
}

// ---------- concept product renders for the shop ----------
function productShots() {
  const imgs = document.querySelectorAll('img[data-shot]');
  if (!imgs.length) return;
  const W = 880, H = 605;
  const r = makeRenderer(undefined, { preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false);
  const make = {
    d1: () => { const { root } = buildDevice(); root.position.y = -1.2; root.rotation.y = .6; return [root, [0, .6, 8.4], [0, -.05, 0], 3.2]; },
    d2: () => { const g = buildWearable(); g.rotation.y = .5; return [g, [0, 2.2, 4.6], [0, .45, 0], 3]; },
    d3: () => { const g = buildHub(); g.rotation.y = -.45; return [g, [0, 1.7, 5.6], [0, .85, 0], 3.6]; },
  };
  for (const img of imgs) {
    const f = make[img.dataset.shot]; if (!f) continue;
    const s = new THREE.Scene(); studio(s, r, false);
    const [obj, cp, lk, sh] = f(); s.add(obj);
    const shadow = contactShadow(sh); shadow.position.y = img.dataset.shot === 'd1' ? -1.2 : 0;
    if (img.dataset.shot === 'd0') { const halo = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.115, 160), MAT.glow(C.blue)); halo.rotation.x = -Math.PI / 2; s.add(halo); } s.add(shadow);
    const cam = new THREE.PerspectiveCamera(30, W / H, .1, 50); cam.position.set(...cp); cam.lookAt(...lk);
    r.render(s, cam);
    img.src = r.domElement.toDataURL('image/png'); img.hidden = false;
  }
  r.dispose(); r.forceContextLoss?.();
}

for (const f of [productShots, hero, exploded]) {
  try { f(); } catch (e) { console.warn('AEVORO 3D step failed:', f.name, e); }
}
