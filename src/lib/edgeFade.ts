import * as THREE from 'three';

/**
 * Borda do mapa em círculo: o que foi carregado acaba num limite reto que não leva a lugar nenhum. Em vez dele, o desenho
 * escurece em volta (como a bússola, redonda) e o breu "abre" quando o mapa carrega mais para o lado onde você anda.
 * Vale para a união dos discos carregados (o bairro e as ilhas), no sistema do bairro: 1 unidade = 32 m.
 */
export const MAX_DISCS = 8;
/** O escurecimento começa nesta fração do raio e fecha no raio. */
export const FADE_FROM = 0.72;

export type Edge = { on: { value: number }; color: { value: THREE.Color }; discs: { value: THREE.Vector3[] } };
export const newEdge = (color: THREE.Color, on = false): Edge => ({ on: { value: on ? 1 : 0 }, color: { value: color }, discs: { value: Array.from({ length: MAX_DISCS }, () => new THREE.Vector3(0, 0, 0)) } });

/** x, y = centro do disco em unidades de cena (sistema do bairro; y = z do 3D); r = raio. r = 0 apaga o disco. */
export function setDiscs(e: Edge, list: { x: number; z: number; r: number }[]) {
  e.discs.value.forEach((v, i) => { const d = list[i]; if (d) v.set(d.x, d.z, d.r); else v.set(0, 0, 0); });
}

/** Quanto do desenho sobra em (x, z): 1 dentro, 0 fora. Mesma conta do sombreador, para os testes. */
export function visibility(discs: { x: number; z: number; r: number }[], x: number, z: number): number {
  let v = 0;
  for (const d of discs) {
    if (d.r <= 0) continue;
    const t = Math.min(1, Math.max(0, (Math.hypot(x - d.x, z - d.z) - d.r * FADE_FROM) / (d.r * (1 - FADE_FROM))));
    v = Math.max(v, 1 - t * t * (3 - 2 * t));
  }
  return v;
}

/** Ensina um material a escurecer perto da borda. `off` = deslocamento do grupo no sistema do bairro; `k` = escala do espaço do objeto para ele. */
export function fadeEdge<M extends THREE.Material>(m: M, e: Edge, off: { value: THREE.Vector2 }, k = 1): M {
  m.onBeforeCompile = sh => {
    sh.uniforms.uOn = e.on; sh.uniforms.uFadeColor = e.color; sh.uniforms.uDiscs = e.discs; sh.uniforms.uOff = off; sh.uniforms.uK = { value: k };
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform vec2 uOff; uniform float uK; varying vec2 vFade;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vFade = position.xz * uK + uOff;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform float uOn; uniform vec3 uFadeColor; uniform vec3 uDiscs[${MAX_DISCS}]; varying vec2 vFade;\nvoid main() {`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  if (uOn > 0.5) {
    float v = 0.0;
    for (int i = 0; i < ${MAX_DISCS}; i++) {
      if (uDiscs[i].z > 0.0) v = max(v, 1.0 - smoothstep(uDiscs[i].z * ${FADE_FROM.toFixed(2)}, uDiscs[i].z, distance(vFade, uDiscs[i].xy)));
    }
    gl_FragColor.rgb = mix(uFadeColor, gl_FragColor.rgb, v);
    gl_FragColor.a *= v;
  }`);
  };
  m.customProgramCacheKey = () => 'edgeFade';
  return m;
}
