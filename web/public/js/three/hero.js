// The shop counter: a photo-scanned cash register, ledger and lamp on a wooden counter,
// with stocked steel shelving behind. Click a thing to open the part of the app it stands for.
import { h } from '../ui.js';

const CAPTION = 'Click the till to start a sale, the ledger for invoices, or the shelves for stock.';

export function counterScene() {
  const stage = h('div', { class: 'hero-stage' }, h('img', { src: 'assets/counter.webp', alt: 'A wooden shop counter with a cash register, an open ledger and a desk lamp, with stocked shelves behind.' }));
  const caption = h('p', { class: 'caption' }, CAPTION);
  const element = h('figure', { class: 'hero-figure' }, stage, caption);
  let stage3d, gone = false;

  (async () => {
    const { THREE, mount, prop, surface, picker } = await import('./stage.js');
    const made = await mount(stage, {
      background: '#dfe9dd',
      async build({ scene, camera, renderer, wake }) {
        renderer.toneMappingExposure = 1.02;
        scene.environmentIntensity = 0.55;
        const sun = new THREE.DirectionalLight('#fff0da', 2.4);
        sun.position.set(-1.8, 3, 2.4);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.radius = 5;
        sun.shadow.bias = -0.0004;
        Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, far: 9 });
        scene.add(sun);
        const box = (w, hh, d, mat, x, y, z) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat);
          m.position.set(x, y, z);
          m.castShadow = m.receiveShadow = true;
          scene.add(m);
          return m;
        };
        const FLOOR = -0.98, WALL = -1.28;
        const [wood, wall, floor] = await Promise.all([
          surface('wood_table_001', 2, 0.8, { envMapIntensity: 1, color: '#ffe9d2' }),
          surface('painted_plaster_wall', 4, 2, { color: '#cfdccd' }),
          surface('concrete_floor_painted', 3, 3, { color: '#8f968c' })]);
        const green = new THREE.MeshStandardMaterial({ color: '#1d4a3a', roughness: 0.5 });
        box(3, 0.07, 0.86, wood, 0, -0.035, 0);
        box(2.84, 0.9, 0.05, green, 0, -0.52, 0.34);
        for (const x of [-0.95, 0, 0.95]) box(0.82, 0.62, 0.012, green, x, -0.5, 0.371);
        const trim = new THREE.MeshStandardMaterial({ color: '#c9a15a', roughness: 0.35, metalness: 0.8 });
        box(2.86, 0.018, 0.02, trim, 0, -0.12, 0.372);
        box(9, 4, 0.05, wall, 0, 0.9, WALL - 0.03);
        box(9, 0.05, 5, floor, 0, FLOOR - 0.025, 0);

        const shelfZ = WALL + 0.27, rows = [];
        const probe = new THREE.Raycaster();
        const shelves = [];
        for (const x of [-1.14, 0, 1.14]) {
          const unit = await prop('steel_frame_shelves_01', { scale: 0.1, position: [x, FLOOR, shelfZ] });
          unit.userData.pick = 'products';
          scene.add(unit);
          shelves.push(unit);
        }
        // Find the shelf boards by looking straight down through one unit.
        scene.updateMatrixWorld(true);
        probe.set(new THREE.Vector3(0.11, 3, shelfZ + 0.03), new THREE.Vector3(0, -1, 0));
        for (const hit of probe.intersectObject(shelves[1], true)) if (!rows.some(y => Math.abs(y - hit.point.y) < 0.1)) rows.push(hit.point.y);
        rows.sort((a, b) => a - b);
        const level = i => rows[Math.min(i, rows.length - 1)] ?? FLOOR + 0.52 * i;

        const put = async (name, options, pick) => {
          const o = await prop(name, options);
          if (pick) o.userData.pick = pick;
          scene.add(o);
          return o;
        };
        const jobs = [];
        const cartons = [[-1.34, 2, 0.72, 0.1], [-1.0, 2, 0.62, -0.15], [-1.22, 3, 0.66, 0.06], [0.82, 2, 0.6, 0.2], [1.12, 2, 0.6, -0.04], [1.4, 2, 0.6, 0.1],
          [1.0, 3, 0.7, -0.12], [-0.22, 3, 0.56, 0.18], [0.12, 3, 0.56, -0.08], [-0.05, 1, 0.75, 0.05], [-1.18, 1, 0.75, -0.06], [1.2, 1, 0.7, 0.14]];
        for (const [x, row, scale, turn] of cartons) jobs.push(put('cardboard_box_01', { scale, turn: turn + (jobs.length % 3 === 1 ? Math.PI : jobs.length % 5 === 2 ? Math.PI / 2 : 0), position: [x, level(row) + 0.004, shelfZ] }, 'products'));
        jobs.push(put('book_encyclopedia_set_01', { scale: 0.95, position: [-0.34, level(2), shelfZ] }, 'products'));
        jobs.push(put('CashRegister_01', { scale: 0.82, turn: -0.42, position: [0.58, 0, -0.06] }, 'new'));
        jobs.push(put('binder_notebook', { scale: 1.75, turn: 0.2, position: [-0.42, 0.002, 0.13] }, 'sales'));
        jobs.push(put('desk_lamp_arm_01', { scale: 0.72, turn: 0.95, position: [-0.98, 0.065, -0.2] }, 'money'));
        jobs.push(put('potted_plant_04', { scale: 1.25, position: [1.1, 0, 0.04] }));
        jobs.push(put('cardboard_box_01', { scale: 0.62, turn: 0.5, position: [-0.66, 0.004, -0.18] }, 'purchases'));
        jobs.push(put('wall_clock', { scale: 1.1, position: [0.02, 0.9, WALL + 0.001] }));
        await Promise.all(jobs);

        const target = new THREE.Vector3(0, 0.44, -0.3);
        let px = 0, py = 0, gx = 0, gy = 0;
        let born = 0;
        const place = (now, still) => {
          // A short walk up to the counter, then a slow sway.
          born ||= now;
          const t = still ? 1 : Math.min(1, (now - born) / 1800), back = (1 - t) ** 3;
          const sway = still ? 0 : Math.sin((now - born) / 3800) * 0.14 * t;
          // Keep about 2.6 m of the counter in frame whatever the shape of the box.
          const half = Math.tan((camera.fov * Math.PI) / 360);
          const distance = Math.max(1.27 / (half * camera.aspect), 0.86 / half) * (1 + back * 0.22);
          camera.position.set(0.3 + sway + back * 0.9 + px * 0.35, target.y + distance * 0.24 + py * 0.15, target.z + distance * 0.96 + 0.25);
          camera.lookAt(target);
        };
        stage.addEventListener('pointermove', e => {  // the view leans towards the pointer
          const r = stage.getBoundingClientRect();
          gx = (e.clientX - r.left) / r.width - 0.5;
          gy = 0.5 - (e.clientY - r.top) / r.height;
          wake();
        });
        stage.addEventListener('pointerleave', () => { gx = gy = 0; wake(); });
        return {
          scene,
          camera,
          update(now, still) {
            if (!still) { px += (gx - px) * 0.06; py += (gy - py) * 0.06; }
            place(now, still);
            return !still;
          },
          under: picker(renderer.domElement, camera, scene.children),
          dispose() { scene.traverse(o => { if (o.isMesh && o.geometry.type === 'BoxGeometry') o.geometry.dispose(); }); },
        };
      },
    });
    if (gone) return made.destroy();
    stage3d = made;
    const canvas = made.renderer.domElement;
    const words = { new: 'The till: start a new sale', sales: 'The ledger: invoices and payments', products: 'The shelves: your stock', money: 'The day book: money in and out', purchases: 'A delivery: purchase orders' };
    canvas.addEventListener('pointermove', e => {
      const hit = made.view.under(e);
      canvas.style.cursor = hit ? 'pointer' : 'default';
      caption.textContent = words[hit] || CAPTION;
    });
    canvas.addEventListener('click', e => { const hit = made.view.under(e); if (hit) location.hash = hit; });
  })().catch(e => { console.warn('3D view unavailable:', e.message); caption.textContent = 'A picture of the counter is shown because 3D is not available on this device.'; });

  return { element, destroy() { gone = true; stage3d?.destroy(); } };
}
