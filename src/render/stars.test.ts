import { Vector3, type ShaderMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { renderConfig } from '../config';
import { createStars } from './stars';

describe('createStars', () => {
  it('生成配置数量的点，全部在上半球与指定半径', () => {
    const stars = createStars();
    const position = stars.mesh.geometry.getAttribute('position');
    expect(position.count).toBe(renderConfig.stars.count);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      expect(Math.hypot(x, y, z)).toBeCloseTo(renderConfig.stars.radius, 0);
      expect(y).toBeGreaterThan(0);
    }
    stars.dispose();
  });

  it('同一种子两次生成一致', () => {
    const a = createStars();
    const b = createStars();
    const pa = a.mesh.geometry.getAttribute('position');
    const pb = b.mesh.geometry.getAttribute('position');
    expect(pa.getX(0)).toBe(pb.getX(0));
    expect(pa.getY(10)).toBe(pb.getY(10));
    a.dispose();
    b.dispose();
  });

  it('透明度过低时隐藏，update 跟随相机位置', () => {
    const stars = createStars();
    stars.setOpacity(0);
    expect(stars.mesh.visible).toBe(false);
    stars.setOpacity(1);
    expect(stars.mesh.visible).toBe(true);
    stars.update(new Vector3(10, 20, 30), 1.5);
    expect(stars.mesh.position.x).toBe(10);
    expect(stars.mesh.position.y).toBe(20);
    expect(stars.mesh.position.z).toBe(30);
    stars.dispose();
  });

  it('dispose 释放几何与材质', () => {
    const stars = createStars();
    const material = stars.mesh.material as ShaderMaterial;
    const geometryDispose = vi.spyOn(stars.mesh.geometry, 'dispose');
    const materialDispose = vi.spyOn(material, 'dispose');
    stars.dispose();
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });
});
