import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Harbor County Prison (#213) dressing, in local metres around (CX=340, CZ=-268). */
export function dressPrison(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });

  const concrete = std(0x8a9096, 0.84);
  const darkConcrete = std(0x4b5158, 0.78);
  const steel = std(0x5d6770, 0.42, 0.62);
  const darkSteel = std(0x283038, 0.45, 0.65);
  const safetyOrange = std(0xe67e22, 0.5, 0.15);
  const charcoal = std(0x22262b, 0.65, 0.2);
  const mattress = std(0x4f6173, 0.9);
  const courtLine = std(0xe5e7eb, 0.8);

  const windowGlass = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x3b5868, roughness: 0.14, metalness: 0.5, emissive: 0xffdfaa }),
    'emissiveIntensity',
    0.04,
    0.6
  );
  const amberBeacon = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xff9f1c, emissive: 0xff8c00, roughness: 0.2 }),
    'emissiveIntensity',
    0.65,
    2.6
  );
  const floodGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xfff1c4, roughness: 0.2 }),
    'emissiveIntensity',
    0.55,
    2.5
  );
  const tubeGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xdceeff, roughness: 0.35 }),
    'emissiveIntensity',
    0.45,
    1.5
  );
  const crtGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x2f6a60, emissive: 0x45d6b8, roughness: 0.2 }),
    'emissiveIntensity',
    0.45,
    1.25
  );
  const bulletGlass = new THREE.MeshStandardMaterial({
    color: 0x80b5c4,
    roughness: 0.08,
    metalness: 0.3,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const chainMeshMat = new THREE.MeshStandardMaterial({
    color: eraGrade(0x6b747d),
    roughness: 0.5,
    metalness: 0.7,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const cyl = (mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, seg = 10) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 1.5);
    l.position.set(x, y, z);
    group.add(l);
  };
  const signFace = (title: string, sub: string, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(charcoal, w + 0.24, h + 0.2, 0.16, x, y, z);
    backing.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(64, Math.round(512 * (h / w)));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1f252c';
    ctx.fillRect(0, 0, 512, canvas.height);
    ctx.strokeStyle = '#e67e22';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, canvas.height - 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(canvas.height * 0.36)}px Arial, sans-serif`;
    ctx.fillText(title, 256, canvas.height * 0.48, 464);
    ctx.fillStyle = '#f5a642';
    ctx.font = `bold ${Math.round(canvas.height * 0.2)}px Arial, sans-serif`;
    ctx.fillText(sub, 256, canvas.height * 0.78, 464);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x + Math.sin(yaw) * 0.09, y, z + Math.cos(yaw) * 0.09);
    m.rotation.y = yaw;
    group.add(m);
  };

  /* ---------------- Perimeter Compound: 4 Guard Watchtowers, Razor-Wire Fence, Sally-Port Gatehouse ---------------- */
  const watchtower = (tx: number, tz: number) => {
    // 4 open-frame steel legs (y = 0..8)
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]] as const) {
      box(steel, 0.24, 8.0, 0.24, tx + dx, 4.0, tz + dz);
    }
    // Horizontal brace rings
    for (const y of [2.6, 5.3, 7.9]) {
      box(steel, 3.2, 0.14, 0.14, tx, y, tz - 1.5);
      box(steel, 3.2, 0.14, 0.14, tx, y, tz + 1.5);
      box(steel, 0.14, 0.14, 3.2, tx - 1.5, y, tz);
      box(steel, 0.14, 0.14, 3.2, tx + 1.5, y, tz);
    }
    // Elevated guard booth deck, knee-wall, wrap-around glass, overhanging roof & searchlights
    box(darkConcrete, 3.8, 0.24, 3.8, tx, 8.0, tz);
    for (const [w, d, ox, oz] of [
      [3.6, 0.18, 0, -1.7], [3.6, 0.18, 0, 1.7], [0.18, 3.6, -1.7, 0], [0.18, 3.6, 1.7, 0],
    ] as const) {
      box(concrete, w, 1.05, d, tx + ox, 8.62, tz + oz);
    }
    for (const [w, d, ox, oz] of [
      [3.3, 0.08, 0, -1.68], [3.3, 0.08, 0, 1.68], [0.08, 3.3, -1.68, 0], [0.08, 3.3, 1.68, 0],
    ] as const) {
      box(windowGlass, w, 1.25, d, tx + ox, 9.75, tz + oz);
    }
    for (const [dx, dz] of [[-1.68, -1.68], [1.68, -1.68], [-1.68, 1.68], [1.68, 1.68]] as const) {
      box(darkSteel, 0.16, 2.4, 0.16, tx + dx, 9.3, tz + dz);
    }
    box(darkConcrete, 4.4, 0.26, 4.4, tx, 10.55, tz);
    // Corner roof floodlights
    for (const [dx, dz] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]] as const) {
      box(floodGlow, 0.34, 0.24, 0.34, tx + dx, 10.8, tz + dz);
    }
    light(0xfff1c4, 9, 26, tx, 10.5, tz);
  };
  watchtower(-27, 31);
  watchtower(27, 31);
  watchtower(-27, -35);
  watchtower(27, -35);

  // Perimeter fence segments with concrete curb, steel posts, chain-link mesh & razor-wire top rail
  const fenceX = (x0: number, x1: number, z: number) => {
    const len = x1 - x0;
    const cx = (x0 + x1) / 2;
    box(darkConcrete, len, 0.7, 0.35, cx, 0.35, z);
    box(chainMeshMat, len, 3.4, 0.08, cx, 2.4, z);
    box(steel, len, 0.12, 0.12, cx, 4.15, z);
    box(steel, len, 0.16, 0.38, cx, 4.45, z); // razor-wire bar
    for (let x = x0; x <= x1 + 0.1; x += 4.5) box(darkSteel, 0.14, 4.4, 0.14, Math.min(x, x1), 2.2, z);
  };
  const fenceZ = (z0: number, z1: number, x: number) => {
    const len = z1 - z0;
    const cz = (z0 + z1) / 2;
    box(darkConcrete, 0.35, 0.7, len, x, 0.35, cz);
    box(chainMeshMat, 0.08, 3.4, len, x, 2.4, cz);
    box(steel, 0.12, 0.12, len, x, 4.15, cz);
    box(steel, 0.38, 0.16, len, x, 4.45, cz);
    for (let z = z0; z <= z1 + 0.1; z += 4.5) box(darkSteel, 0.14, 4.4, 0.14, x, 2.2, Math.min(z, z1));
  };
  fenceX(-25.2, -5.5, 31);
  fenceX(5.5, 25.2, 31);
  fenceX(-25.2, 25.2, -35);
  fenceZ(-33.2, 29.2, -27);
  fenceZ(-33.2, 29.2, 27);

  // Main South Sally-Port Gatehouse Archway (z = +31, open 11 m vehicle/foot bay)
  for (const x of [-5.5, 5.5]) {
    box(darkConcrete, 1.3, 6.2, 1.3, x, 3.1, 31);
    box(amberBeacon, 0.42, 0.42, 0.42, x, 6.45, 31);
  }
  box(darkSteel, 12.6, 0.45, 1.5, 0, 6.1, 31);
  signFace('HARBOR COUNTY PRISON', 'MAXIMUM SECURITY PENITENTIARY  ·  DEPT. OF CORRECTIONS', 11.4, 1.6, 0, 7.25, 31.1, 0);
  light(0xffe9b5, 10, 22, 0, 5.5, 31.5);

  /* ---------------- Main Cellblock Building Exterior ---------------- */
  // Concrete pilasters, belt courses, safety-orange institutional band & barred windows
  for (const y of [4.2, 8.2, 11.45]) {
    for (const [w, d, x, z] of [
      [38.5, 0.38, 0, 12.12], [38.5, 0.38, 0, -12.12],
      [0.38, 24.5, -19.12, 0], [0.38, 24.5, 19.12, 0],
    ] as const) {
      box(y > 10 ? darkConcrete : concrete, w, y > 10 ? 0.5 : 0.26, d, x, y, z);
    }
  }
  for (const [w, d, x, z] of [
    [38.6, 0.14, 0, 12.2], [38.6, 0.14, 0, -12.2],
    [0.14, 24.6, -19.2, 0], [0.14, 24.6, 19.2, 0],
  ] as const) {
    box(safetyOrange, w, 0.22, d, x, 11.1, z);
  }

  // Barred prison cellblock windows along facades
  const barredWin = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    wg.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), windowGlass));
    for (const [fw, fh, fx, fy] of [
      [w + 0.14, 0.1, 0, h / 2], [w + 0.14, 0.1, 0, -h / 2],
      [0.1, h, -w / 2, 0], [0.1, h, w / 2, 0],
    ] as const) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.16), darkSteel);
      f.position.set(fx, fy, 0.03);
      wg.add(f);
    }
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.06), darkSteel);
      bar.position.set((i / 3) * (w * 0.45), 0, 0.08);
      wg.add(bar);
    }
    group.add(wg);
  };
  for (const y of [6.2, 9.7]) {
    for (const x of [-14.0, -7.5, 0, 7.5, 14.0]) {
      barredWin(3.2, 1.5, x, y, 12.06, 0);
      barredWin(3.2, 1.5, x, y, -12.06, Math.PI);
    }
    for (const z of [-7.5, 0, 7.5]) {
      barredWin(3.2, 1.5, -19.06, y, z, -Math.PI / 2);
      barredWin(3.2, 1.5, 19.06, y, z, Math.PI / 2);
    }
  }

  // South Main Entrance canopy & Intake marquee + North Yard doorway frame
  box(darkConcrete, 8.6, 0.38, 3.2, 0, 3.8, 13.6);
  for (const x of [-3.9, 3.9]) box(steel, 0.24, 3.65, 0.24, x, 1.82, 14.9);
  signFace('INTAKE & CELLBLOCK', 'CHECK-IN  ·  VISITATION  ·  SECURITY', 7.8, 1.15, 0, 4.75, 15.15, 0);
  for (const x of [-2.15, 2.15]) {
    box(darkSteel, 0.18, 3.45, 0.48, x, 1.72, 12.0);
    box(darkSteel, 0.18, 3.45, 0.48, x, 1.72, -12.0);
  }
  box(darkSteel, 4.48, 0.2, 0.48, 0, 3.45, 12.0);
  box(darkSteel, 4.48, 0.2, 0.48, 0, 3.45, -12.0);
  signFace('EXERCISE YARD', 'INMATES ONLY  ·  YARD ACCESS', 5.4, 0.9, 0, 4.3, -12.22, Math.PI);
  light(0xeef6ff, 8, 16, 0, 3.3, 14.2);
  light(0xfff1c4, 7, 16, 0, 3.6, -13.8);

  /* ---------------- Interior: Metal Detector, Intake, Central Guard Control Booth, Cell Blocks A & B ---------------- */
  // Metal detector arch just inside south door
  for (const x of [-1.25, 1.25]) box(darkSteel, 0.18, 2.35, 0.55, x, 1.18, 9.8);
  box(darkSteel, 2.7, 0.24, 0.58, 0, 2.42, 9.8);
  box(amberBeacon, 0.22, 0.12, 0.22, 0, 2.6, 9.8);

  // Bulletproof glass on Intake & Visitation counters
  for (const cx of [-6.8, 6.8]) {
    box(bulletGlass, 5.2, 1.65, 0.06, cx, 2.0, 8.05);
    for (const ox of [-2.55, 0, 2.55]) box(darkSteel, 0.1, 1.75, 0.1, cx + ox, 2.0, 8.05);
    box(darkSteel, 5.3, 0.1, 0.12, cx, 2.86, 8.05);
  }

  // Central Guard Control Booth (centered at z = -1.8, aligned with Cell Blocks A & B)
  const cbZ = -1.8;
  for (const [w, d, x, z] of [
    [4.4, 0.06, 0, cbZ + 1.65], [4.4, 0.06, 0, cbZ - 1.65],
    [0.06, 3.2, -2.2, cbZ], [0.06, 3.2, 2.2, cbZ],
  ] as const) {
    box(bulletGlass, w, 1.8, d, x, 2.05, z);
  }
  for (const [x, z] of [[-2.2, cbZ - 1.65], [2.2, cbZ - 1.65], [-2.2, cbZ + 1.65], [2.2, cbZ + 1.65]] as const) {
    box(darkSteel, 0.14, 1.9, 0.14, x, 2.08, z);
  }
  box(darkConcrete, 4.8, 0.2, 3.6, 0, 3.08, cbZ);
  for (const ox of [-1.2, 0, 1.2]) {
    box(std(0xd6d2c6, 0.5), 0.44, 0.36, 0.4, ox, 1.38, cbZ + 0.8);
    box(crtGlow, 0.34, 0.26, 0.04, ox, 1.39, cbZ + 1.01);
  }
  signFace('CENTRAL CONTROL', 'CELLBLOCK COMMAND', 4.2, 0.72, 0, 3.65, cbZ + 1.75, 0);

  // Barred cell fronts, full enclosure ceiling/bulkhead & cell lighting for Cell Block A (west) and Cell Block B (east) (#230)
  for (const side of [-1, 1] as const) {
    const barX = side * 11.3;
    // Heavy steel end-posts & divider mullions anchoring the bars into the north/south end walls & concrete partitions
    for (const pz of [-10.0, -6.0, -2.0, 2.0, 6.4]) {
      box(darkSteel, 0.22, 5.6, 0.22, barX, 2.8, pz);
    }
    for (let i = 0; i < 48; i++) {
      box(steel, 0.055, 3.6, 0.055, barX, 1.8, -9.8 + i * 0.34);
    }
    for (const y of [0.15, 1.8, 3.55]) {
      box(darkSteel, 0.14, 0.11, 16.5, barX, y, -1.8);
    }
    // Concrete cellblock ceiling slab & upper security bulkhead closing the top from y=3.6 to the 5.6m soffit
    box(darkConcrete, 7.55, 0.28, 16.2, side * 14.95, 3.74, -1.8);
    box(concrete, 0.32, 1.88, 16.4, side * 11.42, 4.74, -1.8);
    // Steel header trim stripe along the bulkhead fascia
    box(darkSteel, 0.16, 0.14, 16.72, barX - side * 0.04, 3.76, -1.8);
    const label = side < 0 ? 'CELL BLOCK A' : 'CELL BLOCK B';
    const yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    signFace(label, 'CELLS 1 – 4  ·  RESTRICTED', 5.6, 0.85, barX - side * 0.14, 4.65, -1.8, yaw);
    // Mattresses, stainless toilets & overhead cell fluorescent strip in each of the 4 cells
    for (const cz of [-8.0, -4.0, 0.0, 4.0]) {
      box(mattress, 0.82, 0.12, 2.0, side * 17.3, 0.62, cz);
      box(steel, 0.46, 0.44, 0.46, side * 17.3, 0.22, cz + 1.45);
      box(darkSteel, 0.26, 0.06, 1.2, side * 14.8, 3.56, cz);
      box(tubeGlow, 0.18, 0.04, 1.05, side * 14.8, 3.52, cz);
    }
    // Cellblock interior point lights so cells & concrete walls read crisply at dusk and night
    light(0xfff1dc, 8, 14, side * 14.5, 3.2, -6.0);
    light(0xfff1dc, 8, 14, side * 14.5, 3.2, 2.0);
  }

  // Interior ceiling fluorescent troffers & warm-cool institutional lighting
  for (const [x, z] of [[0, 7.5], [-6.5, -1.8], [6.5, -1.8], [0, -7.8]] as const) {
    box(darkSteel, 2.4, 0.08, 0.3, x, 5.4, z);
    box(tubeGlow, 2.2, 0.05, 0.2, x, 5.34, z);
  }
  light(0xeef6ff, 10, 20, 0, 4.8, 7.5);
  light(0xeef6ff, 10, 22, -6.5, 4.8, -1.8);
  light(0xeef6ff, 10, 22, 6.5, 4.8, -1.8);
  light(0xeef6ff, 9, 18, 0, 4.8, -7.8);

  /* ---------------- North Exercise Yard: Basketball Half-Court & Weight Rack ---------------- */
  // Painted half-court boundary & key markings
  box(courtLine, 12.0, 0.02, 0.14, 0, 0.055, -20.0);
  box(courtLine, 12.0, 0.02, 0.14, 0, 0.055, -31.5);
  box(courtLine, 0.14, 0.02, 11.6, -6.0, 0.055, -25.75);
  box(courtLine, 0.14, 0.02, 11.6, 6.0, 0.055, -25.75);
  // Basketball stanchion, backboard & orange rim
  cyl(darkSteel, 0.12, 3.8, 0, 1.9, -31.6, 8);
  box(darkSteel, 0.14, 0.14, 1.1, 0, 3.65, -31.05);
  box(std(0xf3f4f6, 0.6), 1.8, 1.1, 0.08, 0, 3.65, -30.5);
  box(safetyOrange, 0.6, 0.06, 0.6, 0, 3.25, -30.15);

  // Yard weight-lifting bench & barbell rack (west yard)
  box(darkSteel, 0.45, 0.5, 1.5, -12.0, 0.25, -20.5);
  for (const dx of [-0.6, 0.6]) box(darkSteel, 0.1, 1.25, 0.1, -12.0 + dx, 0.62, -21.0);
  cyl(steel, 0.04, 2.2, -12.0, 1.15, -21.0, 8).rotation.z = Math.PI / 2;
  for (const dx of [-0.95, 0.95]) {
    cyl(charcoal, 0.24, 0.12, -12.0 + dx, 1.15, -21.0, 10).rotation.z = Math.PI / 2;
  }
}
