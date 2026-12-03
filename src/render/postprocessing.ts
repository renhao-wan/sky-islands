import {
  Vector2,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { renderConfig } from '../config';

export function bloomStrengthChanged(current: number, next: number): boolean {
  return Math.abs(next - current) >= 0.01;
}

export function createPostprocessing(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
): {
  render(): void;
  setBloomStrength(value: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.postprocessing;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(
    new Vector2(window.innerWidth, window.innerHeight),
    0.25,
    cfg.bloomRadius,
    cfg.bloomThreshold,
  );
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);

  return {
    render(): void {
      composer.render();
    },
    setBloomStrength(value: number): void {
      if (bloomStrengthChanged(bloom.strength, value)) {
        bloom.strength = value;
      }
    },
    setSize(width: number, height: number): void {
      composer.setSize(width, height);
    },
    dispose(): void {
      bloom.dispose();
      output.dispose();
      composer.dispose();
    },
  };
}
