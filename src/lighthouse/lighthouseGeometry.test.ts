import { describe, expect, it } from 'vitest';
import type {
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
} from 'three';
import { createLighthouseVisual } from './lighthouseGeometry';

describe('createLighthouseVisual', () => {
  it('返回包含塔体与光柱的场景组', () => {
    const visual = createLighthouseVisual();
    expect(visual.group.children.length).toBeGreaterThanOrEqual(5);
    visual.dispose();
  });

  it('setLit 推进灯室亮度并夹在 0–1', () => {
    const visual = createLighthouseVisual();
    visual.setLit(0.5);
    expect(visual.litProgress).toBe(0.5);
    visual.setLit(2);
    expect(visual.litProgress).toBe(1);
    visual.setLit(-1);
    expect(visual.litProgress).toBe(0);
    visual.dispose();
  });

  it('dispose 不抛错且可重复调用', () => {
    const visual = createLighthouseVisual();
    visual.dispose();
    expect(() => visual.dispose()).not.toThrow();
  });

  it('通关时灯室与光柱亮度提升到 1.6 倍', () => {
    const visual = createLighthouseVisual();
    visual.setLit(1);
    visual.setCompletion(1);
    const lamp = visual.group.children[2] as Mesh<BufferGeometry, MeshStandardMaterial>;
    const beam = visual.group.children[4] as Mesh<BufferGeometry, ShaderMaterial>;
    expect(lamp.material.emissiveIntensity).toBeCloseTo(12.8, 5);
    expect(beam.material.uniforms.uOpacity.value as number).toBeCloseTo(0.448, 5);
    expect(beam.scale.x).toBeCloseTo(1.6, 5);
    visual.dispose();
  });
});
