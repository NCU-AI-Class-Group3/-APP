import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityPreset } from '../quality';

/**
 * HDR 管線：Scene → 半精度浮點 RT（4× MSAA）→ Bloom → 色調映射（Khronos Neutral，低亮度近乎恆等，
 * 因此既有行星色彩大致不變）→ sRGB 輸出。`renderScale` 只縮放內部 RT，最終輸出仍為完整解析度。
 * 擁有所有後處理的 GPU 資源；dispose 後不可重用。
 */
export class PostPipeline {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly output: OutputPass;
  private disposed = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, pixelRatio: number, p: QualityPreset) {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pixelRatio)), Math.max(1, Math.floor(h * pixelRatio)), { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), p.bloomStrength, p.bloomRadius, p.bloomThreshold);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.setSize(w, h, pixelRatio);
    this.setPreset(p);
  }

  setPreset(p: QualityPreset): void {
    this.bloom.strength = p.bloomStrength;
    this.bloom.radius = p.bloomRadius;
    this.bloom.threshold = p.bloomThreshold;
  }

  /** `pixelRatio` 已含 renderScale。 */
  setSize(w: number, h: number, pixelRatio: number): void {
    if (this.disposed) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  get internalSize(): { readonly w: number; readonly h: number } {
    return { w: this.composer.renderTarget1.width, h: this.composer.renderTarget1.height };
  }

  render(dtS: number): void {
    if (!this.disposed) this.composer.render(dtS);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.bloom.dispose();
    this.output.dispose();
    this.composer.dispose();
  }
}
