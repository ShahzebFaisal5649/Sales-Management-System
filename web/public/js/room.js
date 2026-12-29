// The stockroom: one shelf bay per product, one carton for every few units in stock. Bays at
// or below their reorder level turn amber, empty ones red. Drag to look around; click a bay.
import { h } from './ui.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const colourOf = i => (i.stock === 0 ? '#d4553c' : i.stock <= i.reorderAt ? '#f2b84b' : '#3fa78f');

function flat(stage, items, onPick, tip) {
  tip.textContent = items.length ? 'One bar per product, as tall as its stock. Click a bar to open it.' : 'Your shelves fill up as you add products.';
  const most = Math.max(1, ...items.map(i => i.stock));
  stage.prepend(h('div', { class: 'flat' }, items.map(i => h('button', {
    type: 'button', style: `height:${12 + (i.stock / most) * 80}%;background:${colourOf(i)}`, 'aria-label': `${i.description}: ${i.stock} in stock`,
    onclick: () => onPick(i.sku), onmouseenter: () => (tip.textContent = `${i.description}: ${i.stock} in stock`),
  }))));
  return () => {};
}

export function stockroom(items, onPick) {
  const tip = h('div', { class: 'tip' }, items.length ? 'Drag to look around. Click a shelf to open the product.' : 'Your shelves fill up as you add products.');
  const stage = h('div', { class: 'room', role: 'img', 'aria-label': `Stockroom with ${items.length} products. The products page lists the same figures.` }, tip);
  let stop = () => {}, gone = false;
  start().catch(e => { console.warn('3D view unavailable:', e.message); if (!gone) stop = flat(stage, items, onPick, tip); });

  async function start() {
    const THREE = await import('three');
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    if (gone) return renderer.dispose();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor('#25303d');
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    stage.prepend(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 2, 0.1, 300);
    scene.add(new THREE.HemisphereLight('#fdf8ec', '#3a4656', 2));
    const sun = new THREE.DirectionalLight('#fff4df', 2.2);
    sun.position.set(8, 16, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const shown = items.length ? items.slice(0, 60) : Array.from({ length: 8 }, () => null);
    const columns = Math.ceil(Math.sqrt(shown.length * 2)), rows = Math.ceil(shown.length / columns);
    const BAY = 2.6, AISLE = 3.2, width = columns * BAY, depth = rows * AISLE;
    const span = Math.max(width, depth);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: 80 });

    const box = new THREE.BoxGeometry(1, 1, 1);
    const material = colour => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75 });
    const steel = material('#8894a3'), plank = material('#596677'), tape = material('#e9e3d3');
    const part = (mat, sx, sy, sz, x, y, z, parent) => {
      const mesh = new THREE.Mesh(box, mat);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const room = new THREE.Group();
    scene.add(room);
    part(material('#46566b'), width + 6, 0.3, depth + 5, 0, -0.16, 0, room);

    const bays = [], cartons = [], mats = new Map();
    const most = Math.max(12, ...items.map(i => i.stock));
    shown.forEach((item, n) => {
      const bay = new THREE.Group();
      bay.position.set((n % columns) * BAY - width / 2 + BAY / 2, 0, Math.floor(n / columns) * AISLE - depth / 2 + AISLE / 2);
      room.add(bay);
      for (const x of [-1.1, 1.1]) for (const z of [-0.55, 0.55]) part(steel, 0.08, 2.7, 0.08, x, 1.35, z, bay);
      for (const y of [0.18, 1.05, 1.92]) part(plank, 2.28, 0.07, 1.18, 0, y, 0, bay);
      bay.userData = { item };
      bays.push(bay);
      if (!item) return;
      const colour = colourOf(item);
      if (!mats.has(colour)) mats.set(colour, material(colour));
      // 18 cartons fill a bay; each stands for a share of the largest stock level.
      const count = item.stock === 0 ? 0 : Math.max(1, Math.round((item.stock / most) * 18));
      for (let k = 0; k < count; k++) {
        const level = Math.floor(k / 6), slot = k % 6;
        const x = (slot % 3) * 0.68 - 0.68, z = slot < 3 ? 0.27 : -0.27, y = [0.18, 1.05, 1.92][level] + 0.34;
        const carton = new THREE.Group();
        part(mats.get(colour), 0.6, 0.58, 0.48, 0, 0, 0, carton);
        part(tape, 0.14, 0.02, 0.49, 0, 0.29, 0, carton);
        carton.position.set(x, y, z);
        carton.userData = { home: y, delay: n * 60 + k * 25 };
        bay.add(carton);
        cartons.push(carton);
      }
      if (item.stock === 0) part(mats.get(colour), 2.28, 0.08, 0.1, 0, 0.26, 0.6, bay);
    });

    let turn = -0.5, tilt = 0.62, frame = 0, visible = true, drag = null, hover = null;
    const born = performance.now();
    const place = () => {
      const fov = (camera.fov * Math.PI) / 360;
      const radius = Math.hypot(width, depth, 3) / 2;
      const distance = Math.max((radius / Math.sin(fov)) * 0.7, (radius / Math.tan(fov) / camera.aspect) * 0.88);
      camera.position.set(Math.sin(turn) * Math.cos(tilt) * distance, Math.sin(tilt) * distance + 1, Math.cos(turn) * Math.cos(tilt) * distance);
      camera.lookAt(0, 0.8, 0);
    };
    const tick = now => {
      frame = 0;
      let moving = false;
      if (!calm()) for (const c of cartons) {
        const t = Math.min(1, Math.max(0, (now - born - c.userData.delay) / 500));
        c.visible = t > 0;
        c.position.y = c.userData.home + (1 - t) ** 3 * 2.5;
        if (t < 1) moving = true;
      }
      if (!calm() && !drag && !hover) { turn = -0.5 + Math.sin(now / 5000) * 0.22; moving = true; }
      place();
      renderer.render(scene, camera);
      if (moving) wake();
    };
    const wake = () => { if (!frame && visible && !gone) frame = requestAnimationFrame(tick); };
    const size = new ResizeObserver(() => {
      const w = stage.clientWidth, tall = stage.clientHeight;
      if (!w) return;
      renderer.setSize(w, tall);
      camera.aspect = w / tall;
      camera.updateProjectionMatrix();
      wake();
    });
    size.observe(stage);
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    seen.observe(stage);

    const canvas = renderer.domElement, ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const under = e => {
      const r = canvas.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      let object = ray.intersectObjects(bays, true)[0]?.object;
      while (object && !('item' in object.userData)) object = object.parent;
      return object?.userData.item || null;
    };
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (drag) {
        turn += (drag.x - e.clientX) * 0.006;
        tilt = Math.max(0.25, Math.min(1.3, tilt + (e.clientY - drag.y) * 0.004));
        drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(e.clientX - drag.x) };
      } else {
        hover = under(e);
        if (hover) tip.textContent = `${hover.description}: ${hover.stock} in stock${hover.stock <= hover.reorderAt ? ', time to reorder' : ''}`;
      }
      wake();
    });
    canvas.addEventListener('pointerup', e => { const was = drag; drag = null; if (was && was.moved < 6) { const item = under(e); if (item) onPick(item.sku); } });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('pointerleave', () => { hover = null; wake(); });

    stop = () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      box.dispose();
      [steel, plank, tape, ...mats.values()].forEach(m => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }
  return { element: stage, destroy() { gone = true; stop(); } };
}
