import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pal, paint as terrain, TERRAIN, tone } from './palette';
import { buildArea, disposeGroup, drawWindow, S } from './areaMesh';
import { fadeEdge, newEdge, setDiscs } from './edgeFade';
import type { Area } from './osm';
import type { Pos } from './geo';

/** Gerador com semente: a cidade nasce igual toda vez. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(w: number, h: number, fn: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  fn(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const glowTexture = () => paint(128, 128, c => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
});

/** Fachada iluminada por baixo: luz no rodapé, janelas escuras em arco. */
const facadeTexture = () => {
  const t = paint(64, 128, c => {
    const g = c.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, '#a6a6a6'); g.addColorStop(0.3, '#656565'); g.addColorStop(0.7, '#2a2a2a'); g.addColorStop(1, '#161616');
    c.fillStyle = g; c.fillRect(0, 0, 64, 128);
    c.fillStyle = 'rgba(6,6,6,.82)';
    for (const x of [7, 39]) {
      c.beginPath(); c.arc(x + 9, 84, 9, Math.PI, 0); c.rect(x, 84, 18, 28); c.fill();
      c.fillRect(x + 3, 24, 12, 26);
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

/** Quarteirão com pátios: o recorte no telhado é o que dá escala de cidade europeia. */
function block(w: number, d: number, h: number, holes: [number, number, number, number][]) {
  const s = new THREE.Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(p => new THREE.Vector2(...(p as [number, number]))));
  for (const [x, y, hw, hd] of holes)
    s.holes.push(new THREE.Path([[x - hw, y - hd], [x - hw, y + hd], [x + hw, y + hd], [x + hw, y - hd]].map(p => new THREE.Vector2(...(p as [number, number])))));
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

/** Faixa plana que segue uma curva: ruas, trilhos e rio. */
function ribbon(points: [number, number][], width: number, y = 0.01) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const pos: number[] = [], idx: number[] = [], n = 60;
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n), t = curve.getTangent(i / n);
    pos.push(p.x - t.z * width / 2, y, p.z + t.x * width / 2, p.x + t.z * width / 2, y, p.z - t.x * width / 2);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** map = mapa grande (cartão): norte para cima, câmera mais alta e solta, sem a cidade de exemplo. */
export function createCity(canvas: HTMLCanvasElement, opts: { map?: boolean } = {}) {
  const map = !!opts.map;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });  // o vidro dos botões lê a imagem do mapa
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(terrain('haze'));
  scene.fog = new THREE.Fog(terrain('haze'), 10, 22);
  const edge = newEdge((scene.fog as THREE.Fog).color);   // borda redonda (só no mapa grande; ver edgeFade.ts)
  const groundOff = { value: new THREE.Vector2() };
  /** Discos carregados (bairro + ilhas) no sistema do bairro. Sem bairro real não há borda para escurecer. */
  let discs: { x: number; z: number; r: number }[] = [];
  const refreshEdge = (a: Area | null, isles: { area: Area; x: number; y: number }[]) => {
    discs = [...(a ? [{ x: 0, z: 0, r: (a.radius ?? 550) * S }] : []), ...isles.map(i => ({ x: i.x * S, z: -i.y * S, r: (i.area.radius ?? 550) * S }))].slice(0, 8);
    setDiscs(edge, discs); edge.on.value = map && a ? 1 : 0;
  };
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  camera.position.set(0, 7.6, 7.4);
  camera.lookAt(0, 0, 0.1);

  // Luz presa à câmera, vinda do fundo: o lado que olha para nós fica sempre quase preto.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, 0.42));
  const hemi = scene.children[0] as THREE.HemisphereLight;
  const back = new THREE.DirectionalLight(0xffffff, 1.25);
  back.position.set(2.5, 5, -9);
  scene.add(back);
  // Luz de frente, fraca, só no bairro real: lá as fachadas precisam ser lidas; no exemplo o escuro é o estilo.
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(-2, 6, 8);
  fill.visible = false;
  scene.add(fill);

  const city = new THREE.Group();
  city.scale.setScalar(0.7);
  scene.add(city);
  // demo = cidade inventada (modo exemplo); osm = bairro real; o resto (chão, névoa, poeira) vale para os dois.
  const demo = new THREE.Group();
  city.add(demo);
  const osm = new THREE.Group();
  osm.scale.setScalar(1 / 0.7);   // desfaz a escala do grupo pai: aqui 1 unidade de cena = 32 m (ver S)
  city.add(osm);
  // Ilhas (ver islands.ts): pedaços do mapa em volta de lugares longe, no mesmo sistema do bairro.
  const isles = new THREE.Group();
  osm.add(isles);
  const isleOf = new Map<string, THREE.Group>();
  let main: THREE.Group | null = null;
  const rand = seeded(11);
  const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    demo.add(mesh);
    return mesh;
  };

  const ground = fadeEdge(lambert(0x3a3a3a), edge, groundOff, 0.7);
  city.add(new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), ground));
  const pave = new THREE.MeshBasicMaterial({ color: 0x2c2c2c, side: THREE.DoubleSide });
  const line = new THREE.MeshBasicMaterial({ color: 0x3d3d3d, side: THREE.DoubleSide });

  // Praça e ruas
  add(ribbon([[0.9, -30], [0.9, -4], [1.2, 0], [1.9, 2.4], [5, 4.2], [30, 8]], 0.75), pave);
  for (const o of [-0.13, 0.02, 0.17]) add(ribbon([[0.9 + o, -30], [0.9 + o, -4], [1.2 + o, 0], [1.9 + o, 2.4 - o], [5, 4.2 - o], [30, 8 - o]], 0.022, 0.02), line);
  const square: [number, number][] = [[-1.6, 2.2], [-1.9, -1.6], [0.5, -1.7], [0.6, 2.1], [-1.6, 2.2]];
  for (let i = 0; i < 4; i++) add(ribbon([square[i], square[i + 1]], 0.03, 0.02), line);
    add(ribbon([[-1.6, 2.2], [-6, 6], [-20, 16]], 0.03, 0.02), line);

  // Rio a oeste, com cais
  add(ribbon([[-9, -40], [-8, -10], [-7.600, 0], [-9, 12], [-14, 40]], 3.6, 0.012), new THREE.MeshBasicMaterial({ color: 0x141414, side: THREE.DoubleSide }));
  for (const o of [0, 0.35, 0.9]) add(ribbon([[-6.9 + o, -40], [-5.9 + o, -10], [-5.5 + o, 0], [-6.9 + o, 12], [-12 + o, 40]], 0.05, 0.03), line);

  // Quarteirões
  const solids: THREE.BufferGeometry[] = [];
  const spots: [number, number, number, number][] = [
    [-2.9, 3.3, 2.5, 1.7], [-0.4, 3.1, 1.7, 1.3], [1.6, 3.5, 1.7, 1.9], [-1.2, 5.1, 1.5, 1.6], [0.8, 5.5, 1.4, 1.7], [-3.4, 5.4, 2.2, 1.8], [3.6, 5.2, 1.9, 2.0], [-2.2, 7.6, 1.9, 2.2], [0.3, 7.7, 2.0, 2.0], [3.0, 7.8, 2.2, 2.2], [5.7, 7.4, 2.2, 2.2], [-5.2, 4.2, 1.8, 2.4], [-5.0, 7.4, 2.0, 2.4],
    [3.9, -0.1, 3.4, 2.1], [3.7, -3.1, 3.2, 2.4], [7.6, -0.4, 2.8, 2.4], [7.4, 3.2, 3.0, 2.6], [5.9, 1.9, 1.0, 0.8],
  ];
  for (let x = -15; x <= 17; x += 3.5) for (let z = -18; z <= 14; z += 3) {
    if (Math.abs(x) < 9 && z > -5 && z < 9) continue;
    if (x < -4 && x > -11.500 && z > -20) continue;
    if (Math.abs(x - 0.9) < 1.8) { spots.push([x - 1.9, z, 2, 2.2]); continue; }
    spots.push([x + (rand() - 0.5) * 0.4, z, 2.6 + rand() * 0.6, 2.1 + rand() * 0.5]);
  }
  for (const [x, z, w, d] of spots) {
    const n = w > 2.9 ? 3 : 1 + Math.floor(rand() * 2);
    const holes = Array.from({ length: n }, (_, i): [number, number, number, number] =>
      [(-w / 2) + (w * (i + 0.5)) / n, (rand() - 0.5) * d * 0.2, w / n * (0.18 + rand() * 0.1), d * (0.12 + rand() * 0.12)]);
    solids.push(block(w, d, 0.55 + rand() * 0.45, w < 1.2 ? [] : holes).translate(x, 0, z));
    if (rand() < 0.5) solids.push(block(w * 0.3, d * 0.25, 1.15, []).translate(x + w * 0.3, 0, z + d * 0.33));
  }
  add(mergeGeometries(solids.map(g => (g.index ? g.toNonIndexed() : g)))!, lambert(0x444444));

  // Palácio iluminado a oeste da praça (desenho próprio)
  const facade = facadeTexture();
  const roof = lambert(0x262626);
  const wing = (x: number, z: number, w: number, d: number, h: number) => {
    const side = (len: number) => {
      const t = facade.clone();
      t.repeat.set(Math.max(1, Math.round(len * 3.2)), 1);
      return new THREE.MeshBasicMaterial({ map: t });
    };
    const a = side(d), b = side(w);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), [a, a, roof, roof, b, b]);
    mesh.position.set(x, 0, z);
    demo.add(mesh);
  };
  const spires: THREE.BufferGeometry[] = [];
  const spire = (x: number, y: number, z: number, h: number, r = 0.05) => spires.push(new THREE.ConeGeometry(r, h, 5).translate(x, y + h / 2, z));
  wing(-3.1, -0.5, 1.0, 1.9, 0.85);
  wing(-3.6, -2.4, 0.8, 2.2, 0.6);
  wing(-3.7, 1.0, 0.7, 1.4, 0.6);
  wing(-2.4, -1.9, 1.5, 0.5, 0.5);
  wing(0.0, -4.2, 2.4, 0.5, 0.5);
  wing(2.6, -1.5, 1.9, 0.35, 0.45);
  for (const [x, z] of [[-3.55, -1.4], [-2.65, -1.4], [-3.55, 0.4], [-2.65, 0.4]]) spire(x, 0.85, z, 0.6, 0.07);
  for (let i = 0; i < 7; i++) { spire(-3.1 + (i % 2 ? 0.36 : -0.36), 0.85, -1.15 + i * 0.22, 0.26, 0.04); spire(-3.6, 0.6, -3.3 + i * 0.3, 0.3, 0.05); }
  spires.push(new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(-3.6, 0.6, -2.4));
  spire(-3.6, 1.1, -2.4, 0.6, 0.06);
  add(mergeGeometries(spires.map(g => (g.index ? g.toNonIndexed() : g)))!, lambert(0x2b2b2b));

  // Árvore acesa e árvores da praça
  const glow = glowTexture();
  const windows = paint(64, 64, drawWindow);
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
  windows.anisotropy = 4;
  const spark = paint(32, 32, c => { c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 5; c.beginPath(); c.arc(16, 16, 9, 0, 7); c.fill(); });
  const dots = (xyz: number[], size: number, opacity: number, parent: THREE.Object3D = demo) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ map: spark, size, transparent: true, opacity, depthWrite: false, fog: false }));
    p.frustumCulled = false;
    parent.add(p);
    return p;
  };
  add(new THREE.ConeGeometry(0.22, 0.82, 10).translate(0, 0.43, 0), new THREE.MeshBasicMaterial({ color: 0x777777 }), -0.3, 0, -0.95);
  const lights: number[] = [];
  for (let i = 0; i < 150; i++) {
    const t = rand(), a = rand() * 6.28, r = 0.23 * (1 - t);
    lights.push(-0.3 + Math.cos(a) * r, 0.04 + t * 0.8, -0.95 + Math.sin(a) * r);
  }
  dots(lights, 0.03, 0.9);
  const bush: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const x = -1.2 + rand() * 1.5, z = 0.9 + rand() * 1.1;
    bush.push(new THREE.CylinderGeometry(0.008, 0.012, 0.16, 4).translate(x, 0.08, z), new THREE.IcosahedronGeometry(0.06 + rand() * 0.03).translate(x, 0.2, z).toNonIndexed());
  }
  add(mergeGeometries(bush.map(g => (g.index ? g.toNonIndexed() : g)))!, lambert(0x2a2a2a));

  // Névoa: um rio de luz ao norte, de leste a oeste, com poeira flutuando dentro
  // band = faixa de névoa e poeira do exemplo. No bairro real ela cortava o disco no meio, então lá some.
  const band = new THREE.Group();
  city.add(band);
  const hazes: [THREE.SpriteMaterial, number][] = [];
  const haze = (x: number, y: number, z: number, s: number, o: number, color = 0xffffff) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, opacity: o, transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, y, z); m.scale.setScalar(s);
    hazes.push([m.material, o]);
    band.add(m);
  };
  const bandZ = (x: number) => -2.7 + Math.sin(x * 0.35) * 0.5;
  for (let x = -12; x <= 12; x += 1.3) haze(x, 0.7, bandZ(x), 4.8, 0.13);
  haze(-2.4, 1.4, -4.6, 2.6, 0.3);
  haze(-6, 1, -5, 7, 0.1);
  haze(3, 1.5, -8, 9, 0.07, 0xffe2c4);

  const COUNT = 2600, dust = new Float32Array(COUNT * 3);
  const gauss = () => rand() + rand() + rand() - 1.5;
  for (let i = 0; i < COUNT; i++) {
    const x = (rand() - 0.5) * 22;
    dust.set([x, rand() * 2.4, bandZ(x) + gauss() * 2.1], i * 3);
  }
  const fine = dots(Array.from(dust), 0.05, 0.95, band);
  dots(Array.from(dust.subarray(0, 900)), 0.085, 1, band);
  // Bairro real: poeira rala e espalhada pelo disco todo, sem formar faixa.
  const SPREAD = 1400, loose = new Float32Array(SPREAD * 3);
  for (let i = 0; i < SPREAD; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 11;
    loose.set([Math.cos(a) * r, rand() * 2.4, Math.sin(a) * r], i * 3);
  }
  const airy = dots(Array.from(loose), 0.055, 0.55, city);
  airy.visible = false;
  const drift = (pts: THREE.Points, base: Float32Array, n: number, t: number) => {
    const p = pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      p.setY(i, (base[i * 3 + 1] + 2.4 - ((t * 0.12 * (0.5 + (i % 7) / 7)) % 2.4)) % 2.4);
      p.setX(i, base[i * 3] + Math.sin(t * 0.5 + i) * 0.06);
    }
    p.needsUpdate = true;
  };

  // Mapa: câmera inclinada ~50°, distância = zoom. A névoa recua junto, senão o mapa afastado some no cinza.
  let dist = 9, pitch = 51.5;   // pitch: ângulo da câmera acima do chão, em graus
  const place = () => {
    if (!map) return;
    const a = THREE.MathUtils.degToRad(pitch);
    camera.position.set(0, dist * Math.sin(a), dist * Math.cos(a));
    camera.lookAt(0, 0, 0);
    (scene.fog as THREE.Fog).near = dist * 1.1; (scene.fog as THREE.Fog).far = dist * 2.6;
  };
  if (map) { demo.visible = band.visible = false; place(); }

  const draw = () => renderer.render(scene, camera);
  // Tema: cada material guarda a cor do escuro e a troca pelo claro sem refazer a cena; o bairro real e as ilhas, que
  // são montados com a cor já resolvida, são refeitos. O bairro em `osm` é pulado de propósito (não tem cor "do escuro").
  let lastArea: Area | null = null, lastIsles: { key: string; area: Area; x: number; y: number }[] = [];
  const walk = (o: THREE.Object3D, fn: (m: THREE.Material & { color?: THREE.Color }) => void) => {
    if (o === osm) return;
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) fn(m);
    o.children.forEach(c => walk(c, fn));
  };
  walk(scene, m => { if (m.color) m.userData.dark = m.color.getHex(); });
  const v = new THREE.Vector3();
  return {
    resize(px: number, h = px) {
      if (!px || !h) return;
      renderer.setSize(px, h, false);
      camera.aspect = px / h; camera.updateProjectionMatrix();
      draw();
    },
    /** Mapa: distância da câmera (zoom). */
    zoom(d: number) { dist = d; place(); draw(); },
    get dist() { return dist; },
    /** Mapa: inclinação da câmera (graus acima do chão; 30 = quase de lado, 72 = quase de cima). */
    tilt(deg: number) { pitch = Math.min(72, Math.max(30, deg)); place(); draw(); },
    get pitch() { return pitch; },
    /** Ponto do bairro (metros a partir do centro do bairro) → posição em px no canvas. */
    project(ax: number, ay: number) {
      v.set(ax * S, 0, -ay * S);
      osm.localToWorld(v);
      v.project(camera);
      return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight, front: v.z < 1 };
    },
    /** Inverso de project: px no canvas → ponto do bairro no chão (null se o toque cai acima do horizonte). */
    unproject(px: number, py: number) {
      const ray = new THREE.Raycaster(), hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(px / canvas.clientWidth * 2 - 1, 1 - py / canvas.clientHeight * 2), camera);
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
      osm.worldToLocal(hit);
      return { x: hit.x / S, y: -hit.z / S };
    },
    /** Quantos metros 1 px vale no centro (para arrastar o mapa na velocidade do dedo). */
    metersPerPx() { return (2 * camera.position.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / canvas.clientHeight / S; },
    /** Troca a cidade de exemplo pelo bairro real (ou volta ao exemplo com null). */
    setArea(area: Area | null) {
      if (main) { disposeGroup(main); main = null; }
      if (area) osm.add((main = buildArea(area, spark, windows, edge)));
      refreshEdge(area, lastIsles);
      // A faixa de poeira do desenho original volta também no bairro real, com a névoa mais fraca para não apagar as ruas.
      demo.visible = !area && !map;
      band.visible = !map;
      for (const [m, o] of hazes) m.opacity = area ? o * 0.4 : o;
      airy.visible = fill.visible = !!area || map;
      [ground.userData.dark, ground.userData.light] = TERRAIN[area ? 'ground' : 'groundEmpty']; ground.color.set(terrain(area ? 'ground' : 'groundEmpty'));
      lastArea = area;
      draw();
    },
    /** Ilhas: `x`/`y` = centro da ilha em metros a partir do centro do bairro. Só monta as novas e solta as que saíram. */
    setIslands(list: { key: string; area: Area; x: number; y: number }[]) {
      lastIsles = list;
      refreshEdge(lastArea, list);
      const want = new Set(list.map(i => i.key));
      for (const [k, g] of isleOf) if (!want.has(k)) { disposeGroup(g); isleOf.delete(k); }
      for (const i of list) {
        if (isleOf.has(i.key)) continue;
        const g = buildArea(i.area, spark, windows, edge);
        g.position.set(i.x * S, 0, -i.y * S);
        g.userData.off.value.set(i.x * S, -i.y * S);
        isles.add(g); isleOf.set(i.key, g);
      }
      draw();
    },
    /** pos = onde estou, em metros, a partir do centro do bairro carregado. */
    /** light: az = azimute do sol (graus); tx/ty = inclinação do aparelho (-1..1). */
    frame(deg: number, t: number, pos?: Pos, light?: { az: number; tx: number; ty: number }) {
      city.rotation.y = THREE.MathUtils.degToRad(deg);
      if (light) {
        // A faixa fica fixa no mundo, voltada para o sol: girar o celular a faz correr pelo vidro.
        band.rotation.y = -THREE.MathUtils.degToRad(light.az);
        // Inclinar escorrega a faixa na direção da tela (desfaz o giro da cidade para ficar em coordenadas de tela).
        const r = -city.rotation.y, sx = light.tx * 1.4, sz = light.ty * 1.4;
        band.position.set(sx * Math.cos(r) + sz * Math.sin(r), 0, -sx * Math.sin(r) + sz * Math.cos(r));
      }
      if (pos) { osm.position.set((-pos.x * S) / 0.7, 0, (pos.y * S) / 0.7); groundOff.value.set(-0.7 * osm.position.x, -0.7 * osm.position.z); }
      if (band.visible) drift(fine, dust, COUNT, t);
      if (airy.visible) drift(airy, loose, SPREAD, t);
      draw();
    },
    /** Troca a paleta (claro/escuro). Barato para o que já existe; refaz o bairro e as ilhas visíveis. */
    setTheme(light: boolean) {
      pal.light = light;
      (scene.background as THREE.Color).set(terrain('haze')); (scene.fog as THREE.Fog).color.set(terrain('haze'));
      walk(scene, m => { if (m.color && m.userData.dark !== undefined) m.color.set(tone(m.userData.dark, m.userData.light)); });
      hemi.intensity = light ? 0.75 : 0.42; back.intensity = light ? 0.7 : 1.25; fill.intensity = light ? 0.3 : 0.35;
      if (main) { disposeGroup(main); main = null; }
      if (lastArea) osm.add((main = buildArea(lastArea, spark, windows, edge)));
      const keep = lastIsles;
      for (const [, g] of isleOf) disposeGroup(g);
      isleOf.clear();
      this.setIslands(keep);
      draw();
    },
    dispose() { renderer.dispose(); },
  };
}
