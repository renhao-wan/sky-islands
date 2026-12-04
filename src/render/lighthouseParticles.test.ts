import { ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { lighthouseConfig } from '../config';
import { createLighthouseParticles } from './lighthouseParticles';

describe('createLighthouseParticles', () => {
  it('创建指定数量的点', () => {
    const particles = createLighthouseParticles(64, 7);
    const position = particles.points.geometry.getAttribute('position');
    expect(position.count).toBe(64);
    particles.dispose();
  });

  it('ignite 写入起始时间，setLoop 写入循环标记', () => {
    const particles = createLighthouseParticles(32, 7);
    const material = particles.points.material as ShaderMaterial;
    particles.ignite(12.5);
    particles.setLoop(true);
    expect(material.uniforms.uStart.value).toBe(12.5);
    expect(material.uniforms.uLoop.value).toBe(1);
    particles.dispose();
  });

  it('循环周期读取配置', () => {
    const particles = createLighthouseParticles(16, 3);
    const material = particles.points.material as ShaderMaterial;
    expect(material.uniforms.uLoopPeriod.value).toBe(lighthouseConfig.particleLoopPeriod);
    particles.dispose();
  });

  it('dispose 不抛错', () => {
    const particles = createLighthouseParticles(16, 1);
    particles.dispose();
    expect(() => particles.dispose()).not.toThrow();
  });
});
