// Shared 3D set-up: renderer, studio light from an HDR photograph, shadows, resizing,
// pausing when off screen and clean-up. Models and textures are loaded once and reused.
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/loaders/GLTFLoader.js';
import { RGBELoader } from '../../vendor/addons/loaders/RGBELoader.js';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make().catch(e => { cache.delete(key); throw e; }));
  return cache.get(key);
};
export const model = name => once(name, async () => (await new GLTFLoader().loadAsync(`assets/models/${name}.glb`)).scene);
const hdr = () => once('hdr', () => new RGBELoader().loadAsync('assets/studio.hdr'));
export const texture = (name, repeatX = 1, repeatY = 1, colour = false) => once(`${name}:${repeatX}:${repeatY}`, async () => {
  const t = await new THREE.TextureLoader().loadAsync(`assets/tex/${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});
export async function surface(name, rx, ry, extra = {}) {
  const [map, normalMap, roughnessMap] = await Promise.all([
    texture(`${name}_color`, rx, ry, true), texture(`${name}_normal`, rx, ry), texture(`${name}_rough`, rx, ry)]);
  return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, ...extra });
}
// A copy of a loaded model that casts and receives shadows.
export async function prop(name, { scale = 1, position = [0, 0, 0], turn = 0 } = {}) {
  const object = (await model(name)).clone(true);
  object.scale.setScalar(scale);
  object.position.set(...position);
  object.rotation.y = turn;
  object.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return object;
}

export async function mount(element, { background, build }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;  // nothing that casts a shadow moves once built
  renderer.setClearColor(background);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.5, 0.05, 100);
  let gone = false, frame = 0, visible = true, view, pmrem, env, observers = [];
  const destroy = () => {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', wake);
    observers.forEach(o => o.disconnect());
    view?.dispose?.();
    env?.dispose();
    pmrem?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(await hdr());
    scene.environment = env.texture;
    view = await build({ scene, camera, renderer, wake: () => wake() });
  } catch (e) {
    destroy();
    throw e;
  }
  const draw = now => {
    frame = 0;
    if (gone) return;
    const again = view.update?.(now, calm()) === true;
    renderer.render(scene, camera);
    element.classList.add('ready');
    if (again) wake();
  };
  function wake() { if (!frame && visible && !gone && !document.hidden) frame = requestAnimationFrame(draw); }

  element.prepend(renderer.domElement);
  document.addEventListener('visibilitychange', wake);
  const size = new ResizeObserver(() => {
    const w = element.clientWidth, h = element.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.resize?.();
    wake();
  });
  size.observe(element);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  seen.observe(element);
  observers = [size, seen];
  renderer.shadowMap.needsUpdate = true;
  return { destroy, renderer, view, wake };
}

// Which tagged object (userData.pick) is under the pointer.
export function picker(canvas, camera, targets) {
  const ray = new THREE.Raycaster(), point = new THREE.Vector2();
  return e => {
    const r = canvas.getBoundingClientRect();
    point.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(point, camera);
    let o = ray.intersectObjects(targets, true)[0]?.object;
    while (o && !o.userData.pick) o = o.parent;
    return o?.userData.pick ?? null;
  };
}
export { THREE };
