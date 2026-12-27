// ============================================================
//  Chaîne d'image : bords lissés, ombres de contact, halos, film
// ============================================================
//  scène (MSAA) → ombres de contact (GTAO, demi-définition) → halo des
//  lumières vives → courbe de film, vignettage et grain légers.
//  Si la machine ne suit pas, la chaîne s'allège d'elle-même : définition,
//  puis ombres de contact. Le réglage trouvé vaut pour la partie.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

class Scene extends Pass {
  constructor(scene, cam, w, h) {
    super();
    this.scene = scene; this.cam = cam; this.needsSwap = false; this.contact = true;
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
    this.ao = new GTAOPass(scene, cam, w >> 1, h >> 1, { depthTexture: this.rt.depthTexture }, { radius: 0.55, distanceExponent: 1.2, thickness: 1.2, scale: 1.4, samples: 12, distanceFallOff: 1 },
      { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.output = GTAOPass.OUTPUT.Off;
    this.blanc = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.blanc.needsUpdate = true;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tScene: { value: this.rt.texture }, tAO: { value: this.blanc } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // les surfaces très lumineuses (enseignes, lampes) ne s'assombrissent pas
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene, tAO;
        void main(){ vec4 c = texture2D(tScene, vUv); float a = pow(min(1.0, texture2D(tAO, vUv).r / 0.9), 2.5), l = dot(c.rgb, vec3(0.3, 0.6, 0.1));
          gl_FragColor = vec4(c.rgb * mix(a, 1.0, smoothstep(0.6, 1.6, l)), 1.0); }`,
    }));
  }

  setSize(w, h) { this.rt.setSize(w, h); this.ao.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }

  render(renderer, ecrit, lu, dt) {
    renderer.setRenderTarget(this.rt);
    renderer.render(this.scene, this.cam);
    if (this.contact) this.ao.render(renderer, null, this.rt, dt);
    this.quad.material.uniforms.tAO.value = this.contact ? this.ao.pdRenderTarget.texture : this.blanc;
    renderer.setRenderTarget(lu);
    this.quad.render(renderer);
  }
}

const FILM = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float t;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.02);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.6);
      vec2 d = vUv - 0.5; c *= 1.0 - 0.45 * smoothstep(0.25, 0.95, dot(d, d) * 2.0);
      c += (h(gl_FragCoord.xy + fract(t) * 517.0) - 0.5) * 0.022;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createRendu(renderer, scene, cam) {
  const composer = new EffectComposer(renderer);
  const passe = new Scene(scene, cam, 4, 4);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 1.4);
  const film = new ShaderPass(FILM);
  for (const p of [passe, bloom, new OutputPass(), film]) composer.addPass(p);

  // allègement automatique : moyenne sur 90 images, hors onglet caché et chargement
  const RATIO = renderer.getPixelRatio();
  let n = 0, s = 0, cran = 0, prec = 0, depart = 0;
  const CRANS = [() => pixels(Math.min(1.25, RATIO)), () => { passe.contact = false; }, () => pixels(1), () => pixels(0.75)];
  function pixels(r) { if (r >= renderer.getPixelRatio()) return; renderer.setPixelRatio(r); composer.setPixelRatio(r); }
  const fixe = new URLSearchParams(location.search).get('rendu') === 'fixe';      // ?rendu=fixe : jamais d'allègement
  function surveiller(now) {
    if (fixe) return;
    const d = now - prec; prec = now;
    depart ||= now;
    if (now - depart < 4000 || d > 2000 || d <= 0) return;
    s += d;
    if (++n < 90 && s < 6000) return;                       // très lent : on n'attend pas 90 images
    const ms = s / n; n = s = 0;
    if (ms > 30 && cran < CRANS.length) { CRANS[cran++](); console.info(`Rendu allégé (cran ${cran}) : ${ms.toFixed(0)} ms par image`); }
  }
  return {
    passe, bloom,
    setSize(w, h) { composer.setSize(w, h); },
    render(dt) { film.uniforms.t.value = performance.now() / 1000; composer.render(dt); surveiller(performance.now()); },
  };
}
