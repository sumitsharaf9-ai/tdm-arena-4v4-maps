// three.js model builders: merged map mesh, low-poly characters, guns, effects pools.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEAM_HEX, TEAM_CSS, WEAPONS } from './config';
import type { MapDef } from './maps';

function makeTileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e6e6e6';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) {
    const v = 200 + Math.random() * 55;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 62, 62);
  g.strokeStyle = 'rgba(0,0,0,0.07)';
  g.beginPath();
  g.moveTo(0, 32);
  g.lineTo(64, 32);
  g.moveTo(32, 0);
  g.lineTo(32, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildMapMesh(def: MapDef): { mesh: THREE.Mesh; ground: THREE.Mesh } {
  const geos: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  for (const s of def.specs) {
    const w = s[3] - s[0],
      h = s[4] - s[1],
      d = s[5] - s[2];
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const scales: [number, number][] = [
      [d, h], [d, h], [w, d], [w, d], [w, h], [w, h],
    ];
    for (let f = 0; f < 6; f++)
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        uv.setXY(i, (uv.getX(i) * scales[f][0]) / 2, (uv.getY(i) * scales[f][1]) / 2);
      }
    g.translate((s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2);
    const colors = new Float32Array(24 * 3);
    col.setHex(s[6]);
    const shade = [0.88, 0.8, 1.0, 0.55, 0.92, 0.84];
    for (let f = 0; f < 6; f++)
      for (let v = 0; v < 4; v++) {
        const k = (f * 4 + v) * 3;
        // vertical faces get a darker base to fake ambient occlusion
        let sh = shade[f];
        if (f !== 2 && f !== 3) {
          const vy = (g.getAttribute('position') as THREE.BufferAttribute).getY(f * 4 + v);
          sh *= vy <= s[1] + 0.01 ? 0.78 : 1;
        }
        colors[k] = col.r * sh;
        colors[k + 1] = col.g * sh;
        colors[k + 2] = col.b * sh;
      }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: makeTileTexture() });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  const gt = makeTileTexture();
  gt.repeat.set(def.half * 1.5, def.half * 1.5);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(def.half * 3, def.half * 3),
    new THREE.MeshLambertMaterial({ color: def.ground, map: gt }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.matrixAutoUpdate = false;
  ground.updateMatrix();
  return { mesh, ground };
}

export function buildSky(def: MapDef): THREE.Mesh {
  const g = new THREE.SphereGeometry(180, 12, 8);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(def.sky[0]),
    bot = new THREE.Color(def.sky[1]),
    c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 120));
    c.copy(bot).lerp(top, Math.pow(t, 0.7));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10;
  return m;
}

// ---------- characters ----------
const UBOX = new THREE.BoxGeometry(1, 1, 1);
const mats = {
  skin: new THREE.MeshLambertMaterial({ color: 0xd9a37a }),
  pants: new THREE.MeshLambertMaterial({ color: 0x2c3340 }),
  gear: new THREE.MeshLambertMaterial({ color: 0x3a3f47 }),
  gun: new THREE.MeshLambertMaterial({ color: 0x23262b }),
  gunLight: new THREE.MeshLambertMaterial({ color: 0x555b63 }),
  wood: new THREE.MeshLambertMaterial({ color: 0x7a5530 }),
  team: [new THREE.MeshLambertMaterial({ color: TEAM_HEX[0] }), new THREE.MeshLambertMaterial({ color: TEAM_HEX[1] })],
  teamDark: [new THREE.MeshLambertMaterial({ color: 0x1d4f94 }), new THREE.MeshLambertMaterial({ color: 0x9a3d14 })],
  visor: new THREE.MeshBasicMaterial({ color: 0x0b1018 }),
  flash: new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
};

function part(parent: THREE.Object3D, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(UBOX, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function buildGun(id: number): THREE.Group {
  const w = WEAPONS[id];
  const g = new THREE.Group();
  const L = w.len;
  switch (w.cls) {
    case 'Pistol':
    case 'Machine Pistol':
      part(g, mats.gun, 0.05, 0.07, L, 0, 0, -L / 2);
      part(g, mats.gun, 0.04, 0.12, 0.05, 0, -0.08, -0.04);
      if (w.cls === 'Machine Pistol') part(g, mats.gunLight, 0.03, 0.14, 0.04, 0, -0.1, -L * 0.5);
      break;
    case 'Shotgun':
      part(g, mats.gun, 0.06, 0.08, L, 0, 0, -L / 2);
      part(g, mats.gunLight, 0.045, 0.045, L * 0.6, 0, -0.06, -L * 0.62);
      part(g, mats.wood, 0.06, 0.1, 0.2, 0, -0.02, 0.08);
      break;
    case 'Sniper':
      part(g, mats.gun, 0.05, 0.07, L, 0, 0, -L / 2 + 0.1);
      part(g, mats.gunLight, 0.05, 0.05, 0.28, 0, 0.075, -0.3);
      part(g, mats.wood, 0.06, 0.1, 0.25, 0, -0.01, 0.1);
      part(g, mats.gun, 0.02, 0.02, 0.22, 0, 0.0, -L + 0.05);
      break;
    case 'LMG':
      part(g, mats.gun, 0.07, 0.09, L, 0, 0, -L / 2);
      part(g, mats.gunLight, 0.12, 0.12, 0.12, 0, -0.1, -0.25);
      part(g, mats.gun, 0.06, 0.1, 0.2, 0, -0.01, 0.1);
      break;
    default:
      part(g, mats.gun, 0.055, 0.085, L, 0, 0, -L / 2);
      part(g, mats.gunLight, 0.04, 0.13, 0.07, 0, -0.1, -0.28);
      part(g, mats.gun, 0.05, 0.09, 0.2, 0, -0.01, 0.1);
      if (w.cls === 'Marksman') part(g, mats.gunLight, 0.04, 0.04, 0.2, 0, 0.07, -0.25);
      else part(g, mats.gunLight, 0.03, 0.03, 0.06, 0, 0.065, -0.22);
  }
  g.userData.muzzle = L;
  return g;
}

const nameCache = new Map<string, THREE.CanvasTexture>();
function nameTexture(name: string, team: number) {
  const k = name + team;
  let t = nameCache.get(k);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.strokeText(name, 128, 42);
  g.fillStyle = TEAM_CSS[team];
  g.fillText(name, 128, 42);
  t = new THREE.CanvasTexture(c);
  nameCache.set(k, t);
  return t;
}

export class CharModel {
  root = new THREE.Group();
  upper = new THREE.Group();
  legL = new THREE.Group();
  legR = new THREE.Group();
  gunHolder = new THREE.Group();
  gun: THREE.Group | null = null;
  gunId = -1;
  flash: THREE.Mesh;
  tag: THREE.Sprite | null = null;
  shadow: THREE.Mesh;
  phase = Math.random() * 6;
  flashT = 0;
  deadT = 0;
  crouchK = 0;
  team: number;

  constructor(team: number) {
    this.team = team;
    const tm = mats.team[team];
    this.root.add(this.legL, this.legR, this.upper);
    this.legL.position.set(-0.13, 0.82, 0);
    this.legR.position.set(0.13, 0.82, 0);
    part(this.legL, mats.pants, 0.2, 0.82, 0.22, 0, -0.41, 0);
    part(this.legR, mats.pants, 0.2, 0.82, 0.22, 0, -0.41, 0);
    part(this.legL, mats.gear, 0.22, 0.12, 0.3, 0, -0.76, -0.03);
    part(this.legR, mats.gear, 0.22, 0.12, 0.3, 0, -0.76, -0.03);
    this.upper.position.set(0, 1.1, 0);
    part(this.upper, tm, 0.52, 0.62, 0.3, 0, 0.0, 0);
    part(this.upper, mats.teamDark[team], 0.54, 0.2, 0.32, 0, -0.22, 0);
    part(this.upper, mats.gear, 0.4, 0.34, 0.1, 0, 0.04, 0.2); // backpack
    part(this.upper, mats.skin, 0.24, 0.26, 0.24, 0, 0.45, 0);
    part(this.upper, tm, 0.3, 0.14, 0.3, 0, 0.6, 0); // helmet
    part(this.upper, mats.visor, 0.26, 0.09, 0.05, 0, 0.47, -0.13);
    // arms hold the gun forward
    part(this.upper, mats.teamDark[team], 0.14, 0.14, 0.5, -0.3, 0.1, -0.22);
    part(this.upper, mats.teamDark[team], 0.14, 0.14, 0.5, 0.2, 0.1, -0.3);
    this.upper.add(this.gunHolder);
    this.gunHolder.position.set(0.08, 0.06, -0.12);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), mats.flash);
    this.flash.visible = false;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 10), mats.shadow);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.03;
    this.root.add(this.shadow);
  }

  setGun(id: number) {
    if (id === this.gunId) return;
    this.gunId = id;
    if (this.gun) this.gunHolder.remove(this.gun);
    this.gun = buildGun(id);
    this.gunHolder.add(this.gun);
    this.flash.position.set(0, 0, -(this.gun.userData.muzzle as number) - 0.12);
    this.gun.add(this.flash);
  }

  showTag(name: string) {
    if (this.tag) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture(name, this.team), depthTest: false, transparent: true }));
    sp.scale.set(1.5, 0.375, 1);
    sp.position.set(0, 2.15, 0);
    sp.renderOrder = 20;
    this.root.add(sp);
    this.tag = sp;
  }

  /** speed in m/s, pitch radians */
  update(dt: number, speed: number, crouch: boolean, alive: boolean, pitch: number, ground: boolean) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.visible = this.flashT > 0;
      this.flash.rotation.z = Math.random() * 6;
    }
    if (!alive) {
      this.deadT = Math.min(1, this.deadT + dt * 3);
      this.root.rotation.x = -this.deadT * 1.5;
      this.root.position.y = 0;
      this.shadow.visible = false;
      return;
    }
    this.deadT = 0;
    this.root.rotation.x = 0;
    this.shadow.visible = true;
    const k = crouch ? 1 : 0;
    this.crouchK += (k - this.crouchK) * Math.min(1, dt * 12);
    this.root.scale.y = 1 - this.crouchK * 0.32;
    this.shadow.scale.y = 1 / this.root.scale.y;
    this.phase += dt * Math.min(speed, 7) * 2.3;
    const amp = ground ? Math.min(1, speed / 4) * 0.9 : 0.5;
    this.legL.rotation.x = Math.sin(this.phase) * amp;
    this.legR.rotation.x = -Math.sin(this.phase) * amp;
    this.upper.rotation.x = pitch * 0.8;
  }
}

export function setTeamTint(_m: CharModel) {
  /* reserved */
}

// ---------- effects ----------
export class Tracers {
  meshes: THREE.Mesh[] = [];
  life: number[] = [];
  idx = 0;
  constructor(scene: THREE.Scene, n = 20) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const geo = new THREE.BoxGeometry(0.025, 0.025, 1);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.meshes.push(m);
      this.life.push(0);
    }
  }
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const i = this.idx++ % this.meshes.length;
    const m = this.meshes[i];
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 0.5) return;
    m.visible = true;
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    m.lookAt(bx, by, bz);
    m.scale.set(1, 1, len);
    this.life[i] = 0.07;
  }
  update(dt: number) {
    for (let i = 0; i < this.meshes.length; i++)
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        if (this.life[i] <= 0) this.meshes[i].visible = false;
      }
  }
}

export class Particles {
  geo: THREE.BufferGeometry;
  pos: Float32Array;
  col: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  n: number;
  idx = 0;
  active = 0;
  points: THREE.Points;
  constructor(scene: THREE.Scene, n = 192) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-999);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(this.geo, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  burst(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: number, count: number, speed = 3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.idx++ % this.n;
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = (nx + (Math.random() - 0.5) * 1.4) * speed * Math.random();
      this.vel[i * 3 + 1] = (ny + Math.random() * 0.8) * speed * Math.random();
      this.vel[i * 3 + 2] = (nz + (Math.random() - 0.5) * 1.4) * speed * Math.random();
      this.col[i * 3] = c.r;
      this.col[i * 3 + 1] = c.g;
      this.col[i * 3 + 2] = c.b;
      this.life[i] = 0.35 + Math.random() * 0.35;
    }
    this.active = 0.8;
  }
  update(dt: number) {
    if (this.active <= 0) return;
    this.active -= dt;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -999;
        continue;
      }
      this.vel[i * 3 + 1] -= 12 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.3;
      }
      this.active = 0.3;
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}

export const sharedBox = UBOX;
export const sharedMats = mats;
