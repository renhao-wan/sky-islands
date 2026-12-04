import { Color, NormalBlending } from 'three';
import { describe, expect, it } from 'vitest';
import type {
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
} from 'three';
import { lighthouseConfig } from '../config';
import { createLighthouseVisual } from './lighthouseGeometry';

describe('createLighthouseVisual', () => {
  it('返回包含塔体与光柱的场景组', () => {
    const visual = createLighthouseVisual();
    expect(visual.group.children.length).toBeGreaterThanOrEqual(5);
    visual.dispose();
  });

  it('withBeam 为 false 时只保留塔体，不生成光柱', () => {
    const visual = createLighthouseVisual({ withBeam: false });
    expect(visual.group.children.length).toBe(4);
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

  it('塔顶与灯室位置由配置的塔高推导', () => {
    const visual = createLighthouseVisual();
    const lamp = visual.group.children[2] as Mesh;
    const roof = visual.group.children[3] as Mesh;
    expect(lamp.position.y).toBeCloseTo(lighthouseConfig.towerHeight - 2.1, 5);
    expect(roof.position.y).toBeCloseTo(lighthouseConfig.towerHeight + 0.4, 5);
    visual.dispose();
  });

  it('未点亮时使用配置的淡蓝光柱参数', () => {
    const visual = createLighthouseVisual();
    const beam = visual.group.children[4] as Mesh<BufferGeometry, ShaderMaterial>;
    expect(beam.material.uniforms.uOpacity.value as number).toBeCloseTo(
      lighthouseConfig.beamDimOpacity,
      5,
    );
    expect(beam.material.uniforms.uColor.value.getHexString()).toBe(
      new Color(lighthouseConfig.beamDimColor).getHexString(),
    );
    expect(beam.material.blending).toBe(NormalBlending);
    visual.dispose();
  });

  it('点亮后光柱变为金色且亮度高于未点亮', () => {
    const visual = createLighthouseVisual();
    visual.setLit(1);
    const beam = visual.group.children[4] as Mesh<BufferGeometry, ShaderMaterial>;
    expect(beam.material.uniforms.uColor.value.getHexString()).toBe(
      new Color(lighthouseConfig.beamLitColor).getHexString(),
    );
    expect(beam.material.uniforms.uOpacity.value as number).toBeGreaterThan(
      lighthouseConfig.beamDimOpacity,
    );
    visual.dispose();
  });

  it('通关时灯室与光柱亮度提升到 1.6 倍', () => {
    const visual = createLighthouseVisual();
    visual.setLit(1);
    visual.setCompletion(1);
    const lamp = visual.group.children[2] as Mesh<BufferGeometry, MeshStandardMaterial>;
    const beam = visual.group.children[4] as Mesh<BufferGeometry, ShaderMaterial>;
    const expectedBoost = 1 + lighthouseConfig.beamCompletionBoost;
    expect(lamp.material.emissiveIntensity).toBeCloseTo(8 * expectedBoost, 5);
    expect(beam.material.uniforms.uOpacity.value as number).toBeCloseTo(
      lighthouseConfig.beamLitOpacity * expectedBoost,
      5,
    );
    expect(beam.scale.x).toBeCloseTo(expectedBoost, 5);
    visual.dispose();
  });
});
