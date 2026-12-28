import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ARENA, OBSTACLES } from "./map";

/* ============================== Colour geometry ============================== */

export interface BoxSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: number;
  ry?: number;
  /** Darkening applied to the bottom vertices for a baked ambient-occlusion look. */
  ao?: number;
}

function tint(hex: number, f: number): number {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
}

/**
 * Merge a list of vertex-coloured boxes into one mesh. This is the reason the
 * whole yard, and every scenery silhouette, costs only a couple of draw calls.
 */
export function buildColoredGeometry(boxes: BoxSpec[], defaultAo = 0.82): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  for (const b of boxes) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d);
    if (b.ry) g.rotateY(b.ry);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    color.setHex(b.color);
    const ao = b.ao ?? defaultAo;
    for (let i = 0; i < pos.count; i++) {
      const localY = pos.getY(i) + b.h / 2;
      const t = Math.min(1, Math.max(0, localY / Math.max(0.0001, b.h)));
      const f = ao + (1 - ao) * t;
      colors[i * 3] = color.r * f;
      colors[i * 3 + 1] = color.g * f;
      colors[i * 3 + 2] = color.b * f;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.translate(b.x, b.y, b.z);
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false) ?? new THREE.BufferGeometry();
  for (const g of geos) g.dispose();
  return merged;
}

/* ================================= Textures ================================= */

function makeCanvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  return { c, ctx };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  // Normalise so callers can pass any two corners as (x, y, w, h).
  if (w < 0) {
    x += w;
    w = -w;
  }
  if (h < 0) {
    y += h;
    h = -h;
  }
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function makeFloorTexture(): THREE.CanvasTexture {
  const { c, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#b7a384";
  ctx.fillRect(0, 0, 256, 256);
  // Concrete grain.
  for (let i = 0; i < 1200; i++) {
    const v = 90 + Math.floor(Math.random() * 120);
    ctx.fillStyle = `rgba(${v},${v - 8},${v - 24},${0.05 + Math.random() * 0.09})`;
    const s = 1 + Math.random() * 3;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  // Expansion joints.
  ctx.strokeStyle = "rgba(60,48,34,.34)";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 253, 253);
  ctx.strokeStyle = "rgba(255,240,214,.12)";
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, 248, 248);
  // A few tyre scuffs.
  ctx.strokeStyle = "rgba(50,40,30,.10)";
  ctx.lineWidth = 5;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 40, y + (Math.random() - 0.5) * 40, x + 90 + Math.random() * 60, y + (Math.random() - 0.5) * 60);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5.5, 3.7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A single transparent decal plane: baked contact shadows, lanes, rings, spawn zones. */
function makeFloorOverlayTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 704;
  const { c, ctx } = makeCanvas(W, H);
  const px = (x: number) => ((x + 33) / 66) * W;
  const pz = (z: number) => ((z + 22) / 44) * H;
  const sx = (m: number) => (m / 66) * W;
  const sz = (m: number) => (m / 44) * H;
  ctx.clearRect(0, 0, W, H);

  // Baked soft shadows for every cover piece (no real-time shadow maps needed).
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.62)";
  ctx.shadowBlur = 13;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "rgba(28,20,12,.46)";
  for (const o of OBSTACLES) {
    roundRect(ctx, px(o.x - o.hx) - 5, pz(o.z - o.hz) - 5, sx(2 * o.hx) + 10, sz(2 * o.hz) + 10, 10);
    ctx.fill();
  }
  ctx.restore();

  // Spawn zones.
  const zone = (team: number, xa: number, xb: number) => {
    const x0 = Math.min(xa, xb); // outer edge, nearest the wall
    const x1 = Math.max(xa, xb); // inner edge, toward the yard
    const col = team === 0 ? "63,224,208" : "255,106,61";
    const left = Math.min(px(x0), px(x1));
    const width = Math.abs(px(x1) - px(x0));
    ctx.save();
    ctx.fillStyle = `rgba(${col},.075)`;
    roundRect(ctx, left, pz(-11), width, pz(11) - pz(-11), 16);
    ctx.fill();
    ctx.strokeStyle = `rgba(${col},.55)`;
    ctx.lineWidth = 3;
    roundRect(ctx, left, pz(-11), width, pz(11) - pz(-11), 16);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${col},.28)`;
    ctx.lineWidth = 2;
    // Chevrons sit near the yard-facing edge and point toward the middle of the map.
    const dir = team === 0 ? 1 : -1;
    const facing = team === 0 ? x1 : x0;
    const edge = px(facing - dir * 1.15);
    const tip = px(facing + dir * 0.2);
    for (let i = 0; i < 4; i++) {
      const z = -7.2 + i * 4.8;
      ctx.beginPath();
      ctx.moveTo(edge, pz(z - 0.9));
      ctx.lineTo(tip, pz(z));
      ctx.lineTo(edge, pz(z + 0.9));
      ctx.stroke();
    }
    ctx.restore();
  };
  zone(0, -30.6, -23.6);
  zone(1, 30.6, 23.6);

  // Lane guides.
  const dashedLine = (x0: number, z0: number, x1: number, z1: number, alpha: number, width: number, dash: number) => {
    ctx.save();
    ctx.strokeStyle = `rgba(244,236,214,${alpha})`;
    ctx.lineWidth = width;
    ctx.setLineDash([dash, dash * 0.85]);
    ctx.beginPath();
    ctx.moveTo(px(x0), pz(z0));
    ctx.lineTo(px(x1), pz(z1));
    ctx.stroke();
    ctx.restore();
  };
  dashedLine(-29, -9, 29, -9, 0.14, 2, 18);
  dashedLine(-29, 9, 29, 9, 0.14, 2, 18);
  dashedLine(-24, 0, 24, 0, 0.2, 2, 22);

  // Centre ring emblem.
  ctx.save();
  ctx.translate(px(0), pz(0));
  ctx.strokeStyle = "rgba(244,236,214,.32)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, sx(4.4), sz(4.4), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,138,61,.5)";
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.ellipse(0, 0, sx(3.1), sz(3.1), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Angular chevrons pointing toward the centre.
  ctx.fillStyle = "rgba(244,236,214,.16)";
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(-sx(0.9), -sz(1.6));
    ctx.lineTo(sx(1.1), 0);
    ctx.lineTo(-sx(0.9), sz(1.6));
    ctx.lineTo(-sx(0.2), sz(1.6));
    ctx.lineTo(sx(1.8), 0);
    ctx.lineTo(-sx(0.2), -sz(1.6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Tactical ticks along the side walls.
  ctx.save();
  ctx.strokeStyle = "rgba(244,236,214,.16)";
  ctx.lineWidth = 2;
  for (let z = -16; z <= 16; z += 4) {
    ctx.beginPath();
    ctx.moveTo(px(-30.4), pz(z));
    ctx.lineTo(px(-29.4), pz(z));
    ctx.moveTo(px(30.4), pz(z));
    ctx.lineTo(px(29.4), pz(z));
    ctx.stroke();
  }
  ctx.restore();

  // Amber hazard corners at the four container zones.
  ctx.save();
  ctx.globalAlpha = 0.35;
  const hazard = (x: number, z: number, w: number, d: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(x - w / 2), pz(z - d / 2), sx(w), sz(d));
    ctx.clip();
    ctx.strokeStyle = "#f0b23a";
    ctx.lineWidth = 7;
    for (let k = -4; k < 6; k++) {
      ctx.beginPath();
      ctx.moveTo(px(x - w / 2 + k * 1.2), pz(z - d / 2));
      ctx.lineTo(px(x - w / 2 + k * 1.2 + d), pz(z + d / 2));
      ctx.stroke();
    }
    ctx.restore();
  };
  hazard(-17.2, -4.2, 0.8, 5.6);
  hazard(17.2, 4.2, 0.8, 5.6);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeGlowTexture(): THREE.CanvasTexture {
  const { c, ctx } = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,238,190,.95)");
  g.addColorStop(0.55, "rgba(255,190,90,.35)");
  g.addColorStop(1, "rgba(255,160,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeNameplateTexture(name: string, colorCss: string): THREE.CanvasTexture {
  const { c, ctx } = makeCanvas(256, 56);
  ctx.clearRect(0, 0, 256, 56);
  ctx.font = "600 30px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(4,8,10,.72)";
  ctx.strokeText(name, 128, 26);
  ctx.fillStyle = colorCss;
  ctx.fillText(name, 128, 26);
  // Tiny chevron under the name.
  ctx.fillStyle = colorCss;
  ctx.beginPath();
  ctx.moveTo(118, 46);
  ctx.lineTo(128, 52);
  ctx.lineTo(138, 46);
  ctx.lineTo(138, 50);
  ctx.lineTo(128, 55);
  ctx.lineTo(118, 50);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/* ================================= Sky dome ================================= */

function buildSky(scene: THREE.Scene): void {
  const uniforms = {
    topColor: { value: new THREE.Color(0x0b3450) },
    midColor: { value: new THREE.Color(0x6fb0c4) },
    horizonColor: { value: new THREE.Color(0xf0b377) },
    hazeColor: { value: new THREE.Color(0xd9b489) },
    sunColor: { value: new THREE.Color(0xffd7a0) },
    sunDir: { value: new THREE.Vector3(-0.52, 0.24, -0.82).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 hazeColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        float t1 = smoothstep(0.0, 0.2, h);
        float t2 = smoothstep(0.12, 0.62, h);
        vec3 col = mix(horizonColor, midColor, t1);
        col = mix(col, topColor, t2);
        col = mix(col, hazeColor, smoothstep(0.02, -0.12, h) * 0.85);
        float s = max(dot(dir, sunDir), 0.0);
        col += sunColor * (pow(s, 1200.0) * 3.0 + pow(s, 40.0) * 0.22 + pow(s, 7.0) * 0.055);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  scene.add(sky);
}

/* ================================ Arena build =============================== */

/**
 * Builds the whole static world and adds it to the scene. Geometry is merged
 * into one lit mesh (vertex colours) plus one unlit mesh for emissive trims.
 */
export function buildArena(scene: THREE.Scene): void {
  const lit: BoxSpec[] = [];
  const glow: BoxSpec[] = [];
  const addLit = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0) => {
    lit.push({ x, y, z, w, h, d, color, ry });
  };
  const addGlow = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0) => {
    glow.push({ x, y, z, w, h, d, color, ry, ao: 0.96 });
  };

  /* ---- floor + baked decals ---- */
  const floorMat = new THREE.MeshLambertMaterial({ map: makeFloorTexture() });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(66, 44), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  scene.add(floor);

  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(460, 460),
    new THREE.MeshLambertMaterial({ color: 0xb2946b }),
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = -0.07;
  scene.add(sand);

  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 44),
    new THREE.MeshBasicMaterial({
      map: makeFloorOverlayTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    }),
  );
  overlay.rotation.x = -Math.PI / 2;
  overlay.position.y = 0.012;
  overlay.renderOrder = 1;
  scene.add(overlay);

  /* ---- perimeter walls ---- */
  const wallColor = 0x9b8970;
  const panelColor = 0x8a7860;
  const wallDark = 0x625544;
  const wallH = ARENA.wallH;
  // x walls
  for (const s of [-1, 1]) {
    addLit(s * ARENA.wallX, wallH / 2, 0, 1.4, wallH, 44.4, wallColor);
    addLit(s * ARENA.wallX, wallH + 0.16, 0, 1.7, 0.32, 44.8, wallDark);
    addLit(s * ARENA.wallX, 0.22, 0, 1.62, 0.44, 44.5, tint(wallColor, 0.72));
    for (let z = -18; z <= 18; z += 6) {
      addLit(s * (ARENA.wallX - 0.75), 2.9, z, 0.16, wallH - 0.7, 0.85, panelColor);
    }
    // team-coloured wall banners near the spawns
    addLit(s * (ARENA.wallX - 0.82), 3.35, 0, 0.08, 1.5, 11, s < 0 ? 0x2d8c86 : 0xb44d2c);
    addLit(s * (ARENA.wallX - 0.86), 3.35, 0, 0.06, 0.16, 9.5, s < 0 ? 0x7ff2e4 : 0xffb48a);
    addGlow(s * (ARENA.wallX - 0.86), 4.35, -4.4, 0.06, 0.12, 1.2, s < 0 ? 0x3fe0d0 : 0xff6a3d);
    addGlow(s * (ARENA.wallX - 0.86), 4.35, 4.4, 0.06, 0.12, 1.2, s < 0 ? 0x3fe0d0 : 0xff6a3d);
  }
  // z walls
  for (const s of [-1, 1]) {
    addLit(0, wallH / 2, s * ARENA.wallZ, 63.8, wallH, 1.4, wallColor);
    addLit(0, wallH + 0.16, s * ARENA.wallZ, 64.2, 0.32, 1.7, wallDark);
    addLit(0, 0.22, s * ARENA.wallZ, 63.8, 0.44, 1.62, tint(wallColor, 0.72));
    for (let x = -27; x <= 27; x += 7.5) {
      addLit(x, 2.9, s * (ARENA.wallZ - 0.75), 0.85, wallH - 0.7, 0.16, panelColor);
    }
    addLit(0, 3.2, s * (ARENA.wallZ - 0.82), 14, 1.3, 0.08, 0x3a4a50);
    addGlow(0, 3.2, s * (ARENA.wallZ - 0.87), 7.5, 0.1, 0.05, 0xffa24a);
  }
  // corner towers
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addLit(sx * 31.0, 3.3, sz * 19.0, 4.8, 6.6, 4.8, 0x7c6c57);
      addLit(sx * 31.0, 6.85, sz * 19.0, 5.4, 0.45, 5.4, 0x4d4235);
      addLit(sx * 30.2, 4.9, sz * 18.2, 0.5, 0.5, 0.5, 0x2c3338);
      addGlow(sx * 29.85, 5.05, sz * 17.85, 0.2, 0.26, 0.12, 0xffb13d);
    }
  }

  /* ---- cover props ---- */
  for (const o of OBSTACLES) {
    const hx = o.hx;
    const hz = o.hz;
    const accent = o.accent ?? 0xf0b23a;
    const dark = tint(o.color, 0.66);
    addLit(o.x, o.h / 2, o.z, 2 * hx, o.h, 2 * hz, o.color);
    addLit(o.x, 0.1, o.z, 2 * hx + 0.12, 0.2, 2 * hz + 0.12, 0x3b3b37);
    // corner posts
    const pxo = Math.max(0.08, hx - 0.08);
    const pzo = Math.max(0.08, hz - 0.08);
    if (hx > 0.55 && hz > 0.55) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addLit(o.x + sx * pxo, o.h / 2 + 0.02, o.z + sz * pzo, 0.16, o.h + 0.05, 0.16, dark);
        }
      }
    }
    if (o.kind === "container") {
      const alongX = hx >= hz;
      const len = alongX ? hx : hz;
      addLit(o.x, o.h + 0.055, o.z, 2 * hx + 0.12, 0.12, 2 * hz + 0.12, dark);
      // corrugation on the two long faces
      const ribs = Math.max(3, Math.round((2 * len) / 0.72));
      for (let i = 0; i < ribs; i++) {
        const along = -len + 0.25 + (i * (2 * len - 0.5)) / Math.max(1, ribs - 1);
        for (const s of [-1, 1]) {
          if (alongX) addLit(o.x + along, o.h * 0.52, o.z + s * (hz + 0.018), 0.09, o.h * 0.76, 0.04, tint(o.color, 0.72));
          else addLit(o.x + s * (hx + 0.018), o.h * 0.52, o.z + along, 0.04, o.h * 0.76, 0.09, tint(o.color, 0.72));
        }
      }
      // painted band + end doors
      for (const s of [-1, 1]) {
        if (alongX) {
          addLit(o.x, o.h * 0.8, o.z + s * (hz + 0.03), 2 * hx * 0.86, 0.13, 0.03, accent);
          addLit(o.x + s * (hx + 0.03), o.h * 0.5, o.z, 0.04, o.h * 0.74, 2 * hz * 0.7, tint(o.color, 0.85));
          addGlow(o.x + s * (hx + 0.055), o.h * 0.86, o.z + (hz * 0.5), 0.04, 0.1, 0.14, accent);
        } else {
          addLit(o.x + s * (hx + 0.03), o.h * 0.8, o.z, 0.03, 0.13, 2 * hz * 0.86, accent);
          addLit(o.x, o.h * 0.5, o.z + s * (hz + 0.03), 2 * hx * 0.7, o.h * 0.74, 0.04, tint(o.color, 0.85));
          addGlow(o.x + (hx * 0.5), o.h * 0.86, o.z + s * (hz + 0.055), 0.14, 0.1, 0.04, accent);
        }
      }
      // little roof units
      addLit(o.x + (alongX ? len * 0.45 : 0), o.h + 0.2, o.z + (alongX ? 0 : len * 0.45), alongX ? 1.1 : 0.7, 0.2, alongX ? 0.7 : 1.1, 0x49565a);
    } else if (o.kind === "crate") {
      addLit(o.x, o.h + 0.05, o.z, 2 * hx + 0.1, 0.1, 2 * hz + 0.1, dark);
      const diag = Math.atan2(2 * hz, 2 * hx);
      const length = Math.sqrt((2 * hx) ** 2 + (2 * hz) ** 2) * 0.94;
      addLit(o.x, o.h + 0.115, o.z, length, 0.045, 0.1, tint(accent, 0.9), diag);
      addLit(o.x, o.h + 0.125, o.z, length, 0.045, 0.1, tint(accent, 0.9), -diag);
      // metal banding
      addLit(o.x, o.h * 0.55, o.z, 2 * hx + 0.05, 0.09, 2 * hz + 0.05, 0x394247);
    } else if (o.kind === "barrier") {
      addLit(o.x, o.h + 0.045, o.z, 2 * hx + 0.08, 0.09, 2 * hz + 0.08, tint(o.color, 0.82));
      const alongX = hx >= hz;
      const segs = Math.max(2, Math.round((alongX ? 2 * hx : 2 * hz) / 1.15));
      for (let i = 0; i < segs; i++) {
        const t = -1 + (2 * (i + 0.5)) / segs;
        const color = i % 2 === 0 ? 0xf0b23a : 0x33383a;
        if (alongX) {
          for (const s of [-1, 1]) addLit(o.x + t * hx, o.h - 0.16, o.z + s * (hz + 0.012), (2 * hx) / segs * 0.72, 0.16, 0.025, color);
        } else {
          for (const s of [-1, 1]) addLit(o.x + s * (hx + 0.012), o.h - 0.16, o.z + t * hz, 0.025, 0.16, (2 * hz) / segs * 0.72, color);
        }
      }
    } else {
      // bunker
      addLit(o.x, o.h + 0.08, o.z, 2 * hx + 0.2, 0.16, 2 * hz + 0.2, dark);
      addLit(o.x, 0.3, o.z, 2 * hx + 0.25, 0.6, 2 * hz + 0.25, tint(o.color, 0.8));
      for (const s of [-1, 1]) {
        addGlow(o.x, o.h * 0.77, o.z + s * (hz + 0.035), Math.min(2 * hx * 0.55, 2.4), 0.09, 0.05, accent);
        addGlow(o.x + s * (hx + 0.035), o.h * 0.77, o.z, 0.05, 0.09, Math.min(2 * hz * 0.55, 2.2), accent);
        addLit(o.x + s * (hx * 0.62), o.h + 0.6, o.z, 0.16, 1.05, 0.16, 0x323b40);
      }
      addGlow(o.x, o.h + 0.42, o.z, 0.28, 0.28, 0.28, accent);
      addLit(o.x, o.h + 0.2, o.z, 0.12, 0.24, 0.12, 0x2a3236);
    }
  }

  /* ---- background industrial silhouettes ---- */
  addLit(-48, 7, 8, 16, 14, 28, 0x8a7862);
  addLit(-48, 14.3, 8, 17, 0.6, 29, 0x51463a);
  addLit(-39.6, 4.2, 2, 0.3, 8.4, 4.6, 0x4d4238);
  addLit(-39.6, 4.2, 14, 0.3, 8.4, 4.6, 0x4d4238);
  addLit(48, 7, -8, 16, 14, 28, 0x8a7862);
  addLit(48, 14.3, -8, 17, 0.6, 29, 0x51463a);
  addLit(39.6, 4.2, -2, 0.3, 8.4, 4.6, 0x4d4238);
  addLit(39.6, 4.2, -14, 0.3, 8.4, 4.6, 0x4d4238);
  // far skyline blocks
  addLit(0, 5, -54, 70, 10, 12, 0x7a6c5c);
  addLit(0, 5, 54, 70, 10, 12, 0x7a6c5c);
  addLit(-20, 8.5, -53.5, 20, 17, 10, 0x84725e);
  addLit(20, 8.5, 53.5, 20, 17, 10, 0x84725e);
  // gantry beams beyond each end
  for (const z of [-34, 34]) {
    addLit(0, 10.6, z, 84, 0.8, 1.0, 0x4b4f50);
    addLit(0, 9.4, z, 82, 0.18, 0.5, 0x30363a);
    for (const x of [-38, -19, 0, 19, 38]) {
      addLit(x, 5.3, z, 0.8, 10.6, 1.2, 0x565a5a);
      addGlow(x, 8.6, z + 0.66, 0.7, 0.18, 0.06, 0xffc26a);
    }
  }
  // floodlight masts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 36.5;
      const z = sz * 23.8;
      addLit(x, 4.8, z, 0.3, 9.6, 0.3, 0x444b4d);
      addLit(x, 9.75, z - 0.2 * sz, 2.2, 0.55, 0.7, 0x2c3336);
      addGlow(x, 9.72, z - 0.58 * sz, 1.8, 0.34, 0.08, 0xffd58e);
    }
  }

  /* ---- merge into two meshes ---- */
  const litMesh = new THREE.Mesh(
    buildColoredGeometry(lit, 0.8),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  scene.add(litMesh);

  const glowMesh = new THREE.Mesh(
    buildColoredGeometry(glow, 0.96),
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  );
  scene.add(glowMesh);

  /* ---- sky + lighting ---- */
  buildSky(scene);

  const hemi = new THREE.HemisphereLight(0xd6ecff, 0xb08a62, 1.35);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe0b5, 2.35);
  sunLight.position.set(-28, 48, -22);
  scene.add(sunLight);
  const fill = new THREE.DirectionalLight(0x9ad6ea, 0.85);
  fill.position.set(26, 18, 30);
  scene.add(fill);
}

/* ================================== Avatars ================================= */

/** One merged, vertex-coloured operator per team. Origin is between the feet. */
export function buildAvatarGeometry(team: number): THREE.BufferGeometry {
  const accent = team === 0 ? 0x3fe0d0 : 0xff6a3d;
  const accentDim = team === 0 ? 0x1b8f86 : 0xa63c1d;
  const gear = 0x2b3733;
  const gearDark = 0x1d2624;
  const metal = 0x232a2d;
  const boxes: BoxSpec[] = [
    // legs + boots
    { x: -0.17, y: 0.45, z: 0, w: 0.23, h: 0.86, d: 0.3, color: 0x273230 },
    { x: 0.17, y: 0.45, z: 0, w: 0.23, h: 0.86, d: 0.3, color: 0x273230 },
    { x: -0.17, y: 0.09, z: -0.05, w: 0.25, h: 0.18, d: 0.4, color: 0x161b1c },
    { x: 0.17, y: 0.09, z: -0.05, w: 0.25, h: 0.18, d: 0.4, color: 0x161b1c },
    { x: -0.18, y: 0.68, z: -0.165, w: 0.2, h: 0.22, d: 0.05, color: gearDark },
    { x: 0.18, y: 0.68, z: -0.165, w: 0.2, h: 0.22, d: 0.05, color: gearDark },
    // torso, belt, plate
    { x: 0, y: 1.17, z: 0, w: 0.62, h: 0.68, d: 0.38, color: gear },
    { x: 0, y: 0.86, z: 0, w: 0.66, h: 0.1, d: 0.4, color: gearDark },
    { x: 0, y: 1.27, z: -0.215, w: 0.48, h: 0.36, d: 0.08, color: 0x39443f },
    { x: 0, y: 1.07, z: -0.25, w: 0.3, h: 0.12, d: 0.05, color: gearDark },
    { x: -0.14, y: 1.28, z: -0.265, w: 0.1, h: 0.18, d: 0.04, color: accentDim },
    { x: 0.14, y: 1.28, z: -0.265, w: 0.1, h: 0.18, d: 0.04, color: accentDim },
    { x: 0, y: 1.21, z: -0.3, w: 0.1, h: 0.045, d: 0.02, color: accent },
    // backpack
    { x: 0, y: 1.16, z: 0.26, w: 0.42, h: 0.5, d: 0.2, color: 0x303a33 },
    { x: 0, y: 1.4, z: 0.36, w: 0.18, h: 0.1, d: 0.05, color: accentDim },
    // shoulders
    { x: -0.4, y: 1.4, z: 0, w: 0.19, h: 0.2, d: 0.36, color: gearDark },
    { x: 0.4, y: 1.4, z: 0, w: 0.19, h: 0.2, d: 0.36, color: gearDark },
    { x: -0.455, y: 1.5, z: -0.06, w: 0.06, h: 0.08, d: 0.2, color: accent },
    { x: 0.455, y: 1.5, z: -0.06, w: 0.06, h: 0.08, d: 0.2, color: accent },
    // arms
    { x: -0.4, y: 1.08, z: -0.03, w: 0.17, h: 0.56, d: 0.22, color: 0x2e3a35 },
    { x: 0.4, y: 1.08, z: -0.03, w: 0.17, h: 0.56, d: 0.22, color: 0x2e3a35 },
    { x: -0.31, y: 1.13, z: -0.26, w: 0.15, h: 0.17, d: 0.34, color: 0x2e3a35 },
    { x: 0.3, y: 1.06, z: -0.36, w: 0.15, h: 0.16, d: 0.4, color: 0x2e3a35 },
    // neck + head + helmet + visor
    { x: 0, y: 1.55, z: 0, w: 0.16, h: 0.12, d: 0.16, color: 0x9c7a5c },
    { x: 0, y: 1.72, z: -0.01, w: 0.3, h: 0.3, d: 0.3, color: 0xb58c67 },
    { x: 0, y: 1.87, z: 0, w: 0.38, h: 0.16, d: 0.4, color: 0x222b2b },
    { x: 0, y: 1.82, z: -0.2, w: 0.3, h: 0.08, d: 0.07, color: 0x1a2122 },
    { x: 0, y: 1.72, z: -0.175, w: 0.26, h: 0.075, d: 0.03, color: accent },
    { x: 0, y: 1.95, z: 0.02, w: 0.42, h: 0.05, d: 0.44, color: accentDim },
    // rifle held across the chest (always points down -Z)
    { x: 0.28, y: 1.2, z: -0.38, w: 0.1, h: 0.13, d: 0.95, color: metal },
    { x: 0.28, y: 1.205, z: -0.93, w: 0.045, h: 0.05, d: 0.36, color: 0x14191b },
    { x: 0.28, y: 1.2, z: -0.62, w: 0.11, h: 0.1, d: 0.3, color: 0x333c40 },
    { x: 0.28, y: 1.03, z: -0.28, w: 0.075, h: 0.24, d: 0.11, color: gearDark },
    { x: 0.28, y: 1.12, z: 0.14, w: 0.08, h: 0.17, d: 0.26, color: 0x1f2528 },
    { x: 0.28, y: 1.275, z: -0.42, w: 0.045, h: 0.055, d: 0.22, color: 0x1a2124 },
    { x: 0.335, y: 1.205, z: -0.64, w: 0.012, h: 0.035, d: 0.2, color: accent },
    { x: 0.05, y: 1.18, z: -0.2, w: 0.04, h: 0.04, d: 0.1, color: metal },
  ];
  return buildColoredGeometry(boxes, 0.86);
}

/* ================================== Weapons ================================== */

/**
 * Merged view-model geometry for each gun. Local space: +Y up, muzzle toward
 * -Z. The engine places the root in front of the camera and offsets for ADS.
 */
export function buildGunGeometry(id: string): THREE.BufferGeometry {
  const dark = 0x2b3439;
  const mid = 0x44525a;
  const light = 0x5f6e77;
  const rubber = 0x22282c;
  const steel = 0x84939b;
  const wood = 0x7a5c3f;
  const b: BoxSpec[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0) => {
    b.push({ x, y, z, w, h, d, color, ry, ao: 0.9 });
  };

  if (id === "vulcan") {
    const accent = 0xff8a3d;
    add(0, 0, -0.2, 0.085, 0.125, 0.42, mid);
    add(0, 0.012, 0.1, 0.07, 0.15, 0.22, dark, 0);
    add(0, -0.005, 0.215, 0.085, 0.17, 0.05, rubber);
    add(0, 0.006, -0.52, 0.075, 0.092, 0.3, mid);
    add(0, 0.012, -0.78, 0.032, 0.032, 0.24, steel);
    add(0, 0.012, -0.92, 0.052, 0.052, 0.07, dark);
    add(0, -0.135, -0.12, 0.055, 0.21, 0.105, light);
    add(0, -0.1, 0.02, 0.05, 0.17, 0.085, dark, 0);
    add(0, -0.085, -0.36, 0.055, 0.14, 0.07, dark);
    add(0, 0.077, -0.24, 0.032, 0.022, 0.4, dark);
    add(0, 0.105, -0.07, 0.055, 0.045, 0.05, rubber);
    add(0, 0.1, -0.64, 0.036, 0.055, 0.035, dark);
    add(0.044, 0.02, -0.52, 0.012, 0.028, 0.2, accent);
    add(-0.044, 0.02, -0.52, 0.012, 0.028, 0.2, accent);
    add(0, -0.03, -0.3, 0.09, 0.02, 0.16, light);
  } else if (id === "ripper") {
    const accent = 0x9ee8ff;
    add(0, 0, -0.14, 0.078, 0.115, 0.3, mid);
    add(0, 0.004, -0.37, 0.066, 0.082, 0.17, dark);
    add(0, 0.01, -0.52, 0.028, 0.028, 0.15, steel);
    add(0, 0.01, -0.61, 0.04, 0.04, 0.045, dark);
    add(0, -0.175, -0.06, 0.048, 0.26, 0.085, light);
    add(0, -0.1, 0.035, 0.048, 0.16, 0.075, dark, 0);
    add(0, 0.03, 0.075, 0.04, 0.05, 0.24, metalBar());
    add(0, 0.055, 0.19, 0.07, 0.09, 0.045, rubber);
    add(0, 0.07, -0.17, 0.028, 0.02, 0.24, dark);
    add(0, 0.093, -0.07, 0.046, 0.038, 0.045, rubber);
    add(0, 0.092, -0.43, 0.03, 0.045, 0.03, dark);
    add(0.041, 0.002, -0.37, 0.012, 0.03, 0.13, accent);
    add(-0.041, 0.002, -0.37, 0.012, 0.03, 0.13, accent);
    add(0, -0.05, -0.43, 0.05, 0.07, 0.07, dark, 0);
  } else if (id === "longbow") {
    const accent = 0xd7ff3f;
    add(0, 0, -0.28, 0.076, 0.1, 0.5, mid);
    add(0, 0.004, -0.68, 0.066, 0.078, 0.34, dark);
    add(0, 0.008, -1.06, 0.028, 0.028, 0.42, steel);
    add(0, 0.008, -1.3, 0.048, 0.048, 0.07, dark);
    add(0, 0.005, 0.1, 0.07, 0.14, 0.22, 0x2a3438, 0);
    add(0, 0.085, 0.08, 0.06, 0.06, 0.2, rubber);
    add(0, -0.1, -0.22, 0.056, 0.17, 0.13, light);
    add(0, -0.095, 0.03, 0.05, 0.16, 0.08, dark, 0);
    add(0, 0.062, -0.3, 0.04, 0.022, 0.52, dark);
    // scope
    add(0, 0.145, -0.32, 0.058, 0.058, 0.34, 0x151b1e);
    add(0, 0.145, -0.5, 0.072, 0.072, 0.045, dark);
    add(0, 0.145, -0.14, 0.068, 0.068, 0.04, dark);
    add(0, 0.122, -0.22, 0.03, 0.045, 0.04, rubber);
    add(0, 0.122, -0.42, 0.03, 0.045, 0.04, rubber);
    add(0, 0.146, -0.526, 0.046, 0.046, 0.006, accent);
    add(0.04, 0.0, -0.68, 0.012, 0.026, 0.22, accent);
    add(-0.04, 0.0, -0.68, 0.012, 0.026, 0.22, accent);
    add(0, -0.03, -0.92, 0.05, 0.055, 0.07, dark, 0);
  } else if (id === "breaker") {
    const accent = 0xff4d6d;
    add(0, 0, -0.18, 0.09, 0.115, 0.36, mid);
    add(0, 0.012, -0.62, 0.058, 0.058, 0.52, dark);
    add(0, 0.012, -0.9, 0.07, 0.07, 0.05, rubber);
    add(0, -0.022, -0.58, 0.084, 0.075, 0.22, wood);
    add(0, 0.085, -0.6, 0.04, 0.022, 0.34, dark);
    add(0, 0.1, -0.84, 0.03, 0.04, 0.04, dark);
    add(0, 0.02, 0.08, 0.072, 0.14, 0.24, wood, 0);
    add(0, 0.06, 0.21, 0.08, 0.1, 0.04, rubber);
    add(0, -0.1, 0.02, 0.052, 0.16, 0.085, dark, 0);
    add(0, -0.035, -0.36, 0.092, 0.025, 0.14, light);
    add(0.047, 0.02, -0.3, 0.012, 0.028, 0.16, accent);
    add(-0.047, 0.02, -0.3, 0.012, 0.028, 0.16, accent);
    add(0, 0.09, -0.12, 0.04, 0.03, 0.08, dark);
  } else {
    // P9 sidearm
    const accent = 0xcbd5e1;
    add(0, 0.03, -0.16, 0.052, 0.068, 0.3, mid);
    add(0, 0.012, -0.2, 0.03, 0.032, 0.22, light);
    add(0, 0.012, -0.325, 0.036, 0.036, 0.05, dark);
    add(0, -0.075, -0.025, 0.05, 0.2, 0.078, 0x232b2e, -0.16);
    add(0, -0.035, -0.22, 0.036, 0.06, 0.06, dark);
    add(0, 0.071, -0.07, 0.018, 0.016, 0.03, rubber);
    add(0, 0.071, -0.27, 0.018, 0.016, 0.03, rubber);
    add(0.03, 0.03, -0.16, 0.006, 0.024, 0.2, accent);
    add(-0.03, 0.03, -0.16, 0.006, 0.024, 0.2, accent);
  }
  return buildColoredGeometry(b, 0.9);
}

function metalBar(): number {
  return 0x1a2023;
}

export interface GunViewSpec {
  hip: [number, number, number];
  ads: [number, number, number];
  muzzle: [number, number, number];
  hipRot: [number, number, number];
  adsRot: [number, number, number];
}

export const GUN_VIEWS: Record<string, GunViewSpec> = {
  vulcan: { hip: [0.33, -0.3, -0.56], ads: [0, -0.15, -0.42], muzzle: [0, 0.012, -0.965], hipRot: [0.015, 0.055, 0], adsRot: [0, 0, 0] },
  ripper: { hip: [0.31, -0.285, -0.58], ads: [0, -0.14, -0.45], muzzle: [0, 0.01, -0.645], hipRot: [0.015, 0.06, 0], adsRot: [0, 0, 0] },
  longbow: { hip: [0.34, -0.3, -0.52], ads: [0, -0.165, -0.36], muzzle: [0, 0.008, -1.34], hipRot: [0.02, 0.05, 0], adsRot: [0, 0, 0] },
  breaker: { hip: [0.33, -0.3, -0.55], ads: [0, -0.15, -0.42], muzzle: [0, 0.012, -0.93], hipRot: [0.02, 0.055, 0], adsRot: [0, 0, 0] },
  p9: { hip: [0.27, -0.24, -0.5], ads: [0, -0.115, -0.44], muzzle: [0, 0.012, -0.355], hipRot: [0.02, 0.04, 0], adsRot: [0, 0, 0] },
};

/* ================================== FX pools ================================= */

const MAX_TRACERS = 28;

/** A single LineSegments object draws every bullet trail in the arena. */
export class TracerPool {
  private lines: THREE.LineSegments;
  private positions: Float32Array;
  private colors: Float32Array;
  private items: { life: number; max: number; shake: number }[] = [];
  private idx = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX_TRACERS * 6);
    this.colors = new Float32Array(MAX_TRACERS * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.lines = new THREE.LineSegments(geo, mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 3;
    scene.add(this.lines);
    for (let i = 0; i < MAX_TRACERS; i++) {
      this.items.push({ life: 0, max: 0.07, shake: 0 });
      this.write(i, 0, 0, 0, 0, 0, 0, 0);
    }
  }

  private write(i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, k: number): void {
    const p = i * 6;
    this.positions[p] = ax;
    this.positions[p + 1] = ay;
    this.positions[p + 2] = az;
    this.positions[p + 3] = bx;
    this.positions[p + 4] = by;
    this.positions[p + 5] = bz;
    const c = this.colors;
    for (let j = 0; j < 2; j++) {
      const o = p + j * 3;
      c[o] = 1.0 * k;
      c[o + 1] = 0.74 * k;
      c[o + 2] = 0.34 * k;
    }
  }

  spawn(ax: number, ay: number, az: number, bx: number, by: number, bz: number, life = 0.075, color = 0.0): void {
    const i = this.idx;
    this.idx = (this.idx + 1) % MAX_TRACERS;
    const item = this.items[i];
    item.life = life;
    item.max = life;
    item.shake = color;
    this.write(i, ax, ay, az, bx, by, bz, 1);
    // Tint per tracer: 0.0 warm, 1.0 cyan-ish (teammate).
    const c = this.colors;
    const p = i * 6;
    if (color > 0) {
      for (let j = 0; j < 2; j++) {
        c[p + j * 3] = 0.5 * (1 - color) + 0.55 * color;
        c[p + j * 3 + 1] = 0.74 * (1 - color) + 0.95 * color;
        c[p + j * 3 + 2] = 0.34 * (1 - color) + 1.0 * color;
      }
    }
  }

  update(dt: number): void {
    const items = this.items;
    let any = false;
    for (let i = 0; i < MAX_TRACERS; i++) {
      const it = items[i];
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) {
        this.write(i, 0, 0, 0, 0, 0, 0, 0);
      } else {
        const p = i * 6;
        const k = it.life / it.max;
        const base = it.shake > 0.5;
        this.colors[p] = (base ? 0.55 : 1) * k;
        this.colors[p + 3] = (base ? 0.55 : 1) * k;
        this.colors[p + 1] = (base ? 0.95 : 0.74) * k;
        this.colors[p + 4] = (base ? 0.95 : 0.74) * k;
        this.colors[p + 2] = (base ? 1.0 : 0.34) * k;
        this.colors[p + 5] = (base ? 1.0 : 0.34) * k;
      }
      any = true;
    }
    if (any) {
      const geo = this.lines.geometry;
      (geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (geo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}

const MAX_IMPACTS = 10;

/** Short-lived glow sprites for bullet impacts and muzzle dust. */
export class ImpactPool {
  private sprites: THREE.Sprite[] = [];
  private items: { life: number; max: number; size: number }[] = [];
  private idx = 0;

  constructor(scene: THREE.Scene, texture: THREE.Texture) {
    for (let i = 0; i < MAX_IMPACTS; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texture,
        color: 0xffe0a8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this.sprites.push(sprite);
      this.items.push({ life: 0, max: 0.16, size: 0.4 });
    }
  }

  spawn(x: number, y: number, z: number, size = 0.42, life = 0.16, color = 0xffdca0): void {
    const i = this.idx;
    this.idx = (this.idx + 1) % MAX_IMPACTS;
    const s = this.sprites[i];
    const item = this.items[i];
    item.life = life;
    item.max = life;
    item.size = size;
    s.position.set(x, y, z);
    s.visible = true;
    (s.material as THREE.SpriteMaterial).color.setHex(color);
    s.scale.setScalar(size * 0.5);
  }

  update(dt: number): void {
    for (let i = 0; i < MAX_IMPACTS; i++) {
      const item = this.items[i];
      if (item.life <= 0) continue;
      item.life -= dt;
      const s = this.sprites[i];
      if (item.life <= 0) {
        s.visible = false;
        continue;
      }
      const t = 1 - item.life / item.max;
      s.scale.setScalar(item.size * (0.55 + t * 0.9));
      (s.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.9;
    }
  }

  dispose(): void {
    for (const s of this.sprites) {
      (s.material as THREE.Material).dispose();
    }
  }
}
