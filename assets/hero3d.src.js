import {
  WebGLRenderer, Scene, PerspectiveCamera, Shape, ExtrudeGeometry, ShapeGeometry, Group, Mesh, LineLoop,
  BufferGeometry, MeshPhysicalMaterial, MeshBasicMaterial, LineBasicMaterial, TextureLoader, SRGBColorSpace,
  PMREMGenerator, DirectionalLight, AmbientLight, MathUtils, LinearMipmapLinearFilter, LinearFilter
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const IMAGES = [1, 2, 3, 4].map(n => new URL(`./work/work-${n}.webp`, import.meta.url).href);
const W = 1, H = 1 / 0.68, R = 0.08, T = 0.036;      // card width, height, corner radius, glass thickness
const ANGLES = [0.42, 0.14, -0.14, -0.42];           // fan spread (matches still poster order)

function roundedRect(w, h, r) {
  const s = new Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function start(box) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  box.appendChild(canvas);

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (_) {
    canvas.remove();
    return;
  }

  renderer.outputColorSpace = SRGBColorSpace;
  const cap = () => Math.min(window.devicePixelRatio || 1, 2); // cap pixel ratio at 2
  renderer.setPixelRatio(cap());

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = new RoomEnvironment();
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  env.dispose();
  pmrem.dispose();

  scene.add(new AmbientLight(0xfffaf8, 0.6));
  const key = new DirectionalLight(0xffffff, 1.5);
  key.position.set(-2.2, 3.2, 4.5);
  scene.add(key);
  const rim = new DirectionalLight(0xffe8e2, 0.9);
  rim.position.set(3, -1.5, 2.5);
  scene.add(rim);

  const camera = new PerspectiveCamera(28, 1, 0.1, 50);
  const fan = new Group();
  scene.add(fan);

  // Shared geometry: beveled glass slab, inset work artwork, crisp edge highlight
  const slabGeo = new ExtrudeGeometry(roundedRect(W, H, R), {
    depth: T,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 4,
    curveSegments: 18
  });
  slabGeo.translate(0, 0, -T / 2);

  const inset = 0.032, iw = W - inset * 2, ih = H - inset * 2;
  const imgGeo = new ShapeGeometry(roundedRect(iw, ih, R - inset * 0.55), 18);
  const uv = imgGeo.attributes.uv, pos = imgGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / iw + 0.5, pos.getY(i) / ih + 0.5);

  const edgeGeo = new BufferGeometry().setFromPoints(
    roundedRect(W + 0.016, H + 0.016, R + 0.008).getPoints(24).map(p => ({ x: p.x, y: p.y, z: 0 }))
  );

  const glassMat = new MeshPhysicalMaterial({
    color: 0xe6dedb,
    transparent: true,
    opacity: 0.28,
    roughness: 0.06,
    metalness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    reflectivity: 1,
    envMapIntensity: 2.3,
    depthWrite: false
  });
  const backMat = new MeshBasicMaterial({ color: 0xe9e2df });
  const edgeMat = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });

  const loader = new TextureLoader();
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  let loadedCount = 0;
  let ready = false;

  const cards = IMAGES.map((url, i) => {
    const pivot = new Group();
    const card = new Group();
    card.position.y = H / 2;
    card.position.z = i * 0.095;

    const tex = loader.load(url, () => {
      loadedCount++;
      if (loadedCount === IMAGES.length) ready = true;
    });
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;

    const imgMat = new MeshBasicMaterial({ map: tex, toneMapped: false });
    const img = new Mesh(imgGeo, imgMat);
    img.position.z = T / 2 - 0.002;

    const back = new Mesh(imgGeo, backMat);
    back.position.z = -T / 2 + 0.002;
    back.rotation.y = Math.PI;

    const slab = new Mesh(slabGeo, glassMat);
    slab.renderOrder = 2;

    const edge = new LineLoop(edgeGeo, edgeMat);
    edge.position.z = T / 2 + 0.009;
    edge.renderOrder = 3;

    card.add(back, img, slab, edge);
    pivot.add(card);
    pivot.rotation.z = ANGLES[i];
    fan.add(pivot);
    return pivot;
  });

  fan.position.y = -H * 0.52;
  fan.rotation.y = -0.18;
  fan.rotation.x = 0.04;

  function resize() {
    const w = Math.max(box.clientWidth, 1), h = Math.max(box.clientHeight, 1);
    renderer.setPixelRatio(cap());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const fh = MathUtils.degToRad(camera.fov) / 2;
    const needH = H * 1.32, needW = 2.65;
    const d = Math.max(needH / (2 * Math.tan(fh)), needW / (2 * Math.tan(fh) * camera.aspect));
    camera.position.set(0, 0.04, d);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(box);
  resize();

  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => {
    ptr.tx = (e.clientX / innerWidth - 0.5) * 2;
    ptr.ty = (e.clientY / innerHeight - 0.5) * 2;
  }, { passive: true });

  let raf = 0, visible = false, live = false, stopped = false;
  const mq = matchMedia('(prefers-reduced-motion: reduce)');

  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function frame(ms) {
    if (stopped) return;
    box._frames = (box._frames || 0) + 1;
    const t = ms / 1000;
    ptr.x += (ptr.tx - ptr.x) * 0.05;
    ptr.y += (ptr.ty - ptr.y) * 0.05;
    fan.rotation.y = -0.16 + Math.sin(t * 0.4) * 0.09 + ptr.x * 0.16;
    fan.rotation.x = 0.04 + ptr.y * 0.06;
    cards.forEach((p, i) => {
      p.rotation.z = ANGLES[i] + Math.sin(t * 0.7 + i * 0.9) * 0.012;
    });
    renderer.render(scene, camera);
    if (!live && ready) {
      live = true;
      box.classList.add('is-live');
    }
    raf = requestAnimationFrame(frame);
  }

  function update() {
    if (stopped || mq.matches) {
      stopLoop();
      if (mq.matches) box.classList.remove('is-live');
      return;
    }
    const run = visible && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(frame);
    else if (!run) stopLoop();
  }

  new IntersectionObserver(es => {
    visible = es[0].isIntersecting;
    update();
  }, { threshold: 0 }).observe(box);
  document.addEventListener('visibilitychange', update);
  if (mq.addEventListener) mq.addEventListener('change', update);

  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    stopped = true;
    stopLoop();
    box.classList.remove('is-live');
  });
}
