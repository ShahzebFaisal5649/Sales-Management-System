// The stockroom: a steel shelving bay per product, filled with cartons in proportion to the
// stock, with a shelf card naming it. Bays that need reordering come first.
import { h } from '../ui.js';

const state = i => (i.stock === 0 ? 'out' : i.stock <= i.reorderAt ? 'low' : 'ok');
const WORDS = { out: 'Out of stock', low: 'Reorder now', ok: 'In stock' };
const INK = { out: '#c0392b', low: '#a15c00', ok: '#1d4a3a' };

// Shown when 3D is not available.
function plain(stage, items, onPick) {
  const most = Math.max(1, ...items.map(i => i.stock));
  stage.prepend(h('div', { class: 'flat' }, items.map(i => h('button', { type: 'button', onclick: () => onPick(i.sku) },
    h('i', { style: `height:${8 + (i.stock / most) * 84}px;background:${INK[state(i)]}` }), h('b', {}, String(i.stock)), h('span', {}, i.description)))));
}

function card(THREE, item) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 200;
  const g = c.getContext('2d'), kind = state(item);
  g.fillStyle = '#fbfdf9'; g.fillRect(0, 0, 512, 200);
  g.fillStyle = INK[kind]; g.fillRect(0, 0, 512, 16);
  g.fillStyle = '#142a22'; g.font = "700 38px 'Spectral', Georgia, serif";
  let name = item.description;
  while (g.measureText(name).width > 470 && name.length > 4) name = `${name.slice(0, -2)}\u2026`;
  g.fillText(name, 22, 70);
  g.font = "500 72px 'JetBrains Mono', monospace"; g.fillStyle = INK[kind];
  g.fillText(String(item.stock), 22, 160);
  const w = g.measureText(String(item.stock)).width;
  g.font = "600 30px 'Public Sans', sans-serif"; g.fillStyle = '#4c6157';
  g.fillText(WORDS[kind], 40 + w, 156);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function stockroom(items, onPick) {
  const sorted = [...items].sort((a, b) => ['out', 'low', 'ok'].indexOf(state(a)) - ['out', 'low', 'ok'].indexOf(state(b)) || a.description.localeCompare(b.description));
  const tip = h('p', { class: 'caption', 'aria-live': 'polite' }, items.length ? 'A full bay means four times the reorder level or more. Drag to look around, click a bay to open the product.' : 'Your shelves fill up as you add products.');
  const stage = h('div', { class: 'room', role: 'img', 'aria-label': `Stockroom with ${items.length} products. The stock page lists the same figures.` });
  const where = h('span', {}), prev = h('button', { type: 'button', class: 'btn small', onclick: () => turnPage(-1) }, 'Previous bays'), next = h('button', { type: 'button', class: 'btn small', onclick: () => turnPage(1) }, 'Next bays');
  const pager = h('div', { class: 'pager', hidden: true }, prev, where, next);
  const element = h('div', {}, stage, tip, pager);
  let made, gone = false, page = 0, turnPage = () => {};

  (async () => {
    const { THREE, mount, prop, surface, picker } = await import('./stage.js');
    await document.fonts.load("700 38px 'Spectral'").catch(() => {});
    const scene3d = await mount(stage, {
      background: '#cddccc',
      async build({ scene, camera, renderer, wake }) {
        scene.environmentIntensity = 0.6;
        const sun = new THREE.DirectionalLight('#fff3df', 2.2);
        sun.position.set(2.5, 5, 4);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.radius = 4;
        sun.shadow.bias = -0.0005;
        Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -3, far: 16 });
        scene.add(sun);
        const [floorMat, wallMat] = await Promise.all([
          surface('concrete_floor_painted', 5, 3, { color: '#e4e8de' }), surface('painted_plaster_wall', 6, 2, { color: '#c9d7c7' })]);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 12), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 6), wallMat);
        wall.position.set(0, 3, -0.34);
        wall.receiveShadow = true;
        scene.add(floor, wall);

        const carton = await prop('cardboard_box_01');  // keeps the model's own node transforms
        const probeUnit = await prop('steel_frame_shelves_01', { scale: 0.1 });
        probeUnit.updateMatrixWorld(true);
        const down = new THREE.Raycaster(new THREE.Vector3(0.11, 4, 0.03), new THREE.Vector3(0, -1, 0));
        const boards = [];
        for (const hit of down.intersectObject(probeUnit, true)) if (!boards.some(y => Math.abs(y - hit.point.y) < 0.1)) boards.push(hit.point.y);
        boards.sort((a, b) => a - b);

        const bays = new THREE.Group();
        scene.add(bays);
        let owned = [], per = 4, started = 0;
        const BAY = 1.28;
        const fill = () => {
          owned.forEach(o => o.dispose());
          owned = [];
          bays.clear();
          const shown = sorted.length ? sorted.slice(page * per, page * per + per) : Array.from({ length: per }, () => null);
          shown.forEach((item, n) => {
            const bay = new THREE.Group();
            bay.position.x = (n - (per - 1) / 2) * BAY;
            const unit = probeUnit.clone(true);
            bay.add(unit);
            if (item) {
              bay.userData.pick = item;
              // 9 places to a bay; a full bay means at least four times the reorder level.
              const count = item.stock === 0 ? 0 : Math.max(1, Math.min(9, Math.round((item.stock / (Math.max(1, item.reorderAt) * 4)) * 9)));
              for (let k = 0; k < count; k++) {
                const box = carton.clone(true);
                box.scale.setScalar(0.72);
                const slot = k % 3, row = Math.floor(k / 3);
                box.position.set((slot - 1) * 0.31, (boards[row] ?? row * 0.52) + 0.005, ((k * 7) % 3 - 1) * 0.012);
                box.rotation.y = (((k * 13 + n * 5) % 7) - 3) * 0.035;
                box.userData.home = box.position.y;
                box.userData.delay = n * 90 + k * 45;
                bay.add(box);
              }
              const map = card(THREE, item), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.8, envMapIntensity: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 });
              const face = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.375), mat);
              face.position.set(0, (boards[3] ?? 1.56) + 0.21, 0.265);
              face.castShadow = true;
              bay.add(face);
              owned.push(map, mat, face.geometry);
            }
            bays.add(bay);
          });
          started = performance.now();
          renderer.shadowMap.needsUpdate = true;
          where.textContent = sorted.length ? `${page * per + 1} to ${Math.min(sorted.length, (page + 1) * per)} of ${sorted.length}` : '';
          pager.hidden = sorted.length <= per;
          prev.disabled = page === 0;
          next.disabled = (page + 1) * per >= sorted.length;
          wake();
        };
        turnPage = step => { page = Math.max(0, Math.min(Math.ceil(sorted.length / per) - 1, page + step)); fill(); };

        let yaw = -0.16, pitch = 0.14, drag = null;
        return {
          resize() {
            const want = stage.clientWidth < 420 ? 2 : stage.clientWidth < 620 ? 3 : 4;
            if (want !== per || !bays.children.length) { const first = page * per; per = want; page = Math.floor(first / per); fill(); }
          },
          update(now, still) {
            let moving = false;
            for (const bay of bays.children) for (const o of bay.children) {
              if (o.userData.home === undefined) continue;
              const t = still ? 1 : Math.min(1, Math.max(0, (now - started - o.userData.delay) / 420));
              o.visible = t > 0;
              o.position.y = o.userData.home + (1 - t) ** 3 * 0.45;
              if (t < 1) moving = true;
            }
            if (moving || this.falling) renderer.shadowMap.needsUpdate = true;
            this.falling = moving;
            const half = Math.tan((camera.fov * Math.PI) / 360);
            const distance = Math.max((per * BAY * 0.53) / (half * camera.aspect), 1.22 / half);
            camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance, 0.98 + Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance);
            camera.lookAt(0, 1.04, 0);
            return moving;
          },
          bays,
          pick: picker(renderer.domElement, camera, [bays]),
          orbit: {
            down: e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; },
            move(e) {
              if (!drag) return false;
              const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
              yaw = Math.max(-0.75, Math.min(0.75, yaw - dx * 0.004));
              pitch = Math.max(0.02, Math.min(0.6, pitch + dy * 0.003));
              drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
              wake();
              return true;
            },
            up: () => { const moved = drag?.moved ?? 99; drag = null; return moved < 6; },
          },
          dispose() { owned.forEach(o => o.dispose()); floor.geometry.dispose(); wall.geometry.dispose(); },
        };
      },
    });
    if (gone) return scene3d.destroy();
    made = scene3d;
    const canvas = made.renderer.domElement, { orbit, pick } = made.view;
    canvas.addEventListener('pointerdown', e => { orbit.down(e); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (orbit.move(e)) return;
      const item = pick(e);
      canvas.style.cursor = item ? 'pointer' : 'grab';
      if (item) tip.textContent = `${item.description}: ${item.stock} in stock. ${WORDS[state(item)]}.`;
    });
    canvas.addEventListener('pointerup', e => { if (orbit.up()) { const item = pick(e); if (item) onPick(item.sku); } });
    canvas.addEventListener('pointercancel', () => orbit.up());
  })().catch(e => {
    console.warn('3D view unavailable:', e.message);
    if (gone) return;
    tip.textContent = items.length ? 'One bar per product, as tall as its stock. Click a bar to open it.' : 'Your shelves fill up as you add products.';
    plain(stage, sorted, onPick);
    stage.classList.add('ready', 'no3d');
  });

  return { element, destroy() { gone = true; made?.destroy(); } };
}
