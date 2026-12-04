import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createGliderModel } from './gliderModel';

describe('createGliderModel', () => {
  it('第三人称包含翼面、小翼与完整骨架', () => {
    const model = createGliderModel();
    // 翼面 + 两片翼尖小翼 + 龙骨 + 横梁 + 控制杆 + 两根 A 字架斜杆
    expect(model.thirdPerson.children.length).toBeGreaterThanOrEqual(8);
    model.dispose();
  });

  it('第三人称翼展足够宽', () => {
    const model = createGliderModel();
    const size = new Box3().setFromObject(model.thirdPerson).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(7);
    expect(size.x).toBeLessThan(9);
    model.dispose();
  });

  it('第一人称只保留两侧翼尖，每侧带翼面与支撑杆', () => {
    const model = createGliderModel();
    expect(model.firstPerson.children.length).toBe(2);
    for (const tip of model.firstPerson.children) {
      expect(tip.children.length).toBeGreaterThanOrEqual(2);
    }
    const size = new Box3().setFromObject(model.firstPerson).getSize(new Vector3());
    expect(size.x).toBeLessThan(3);
    model.dispose();
  });

  it('第三人称带飞行员', () => {
    const model = createGliderModel();
    const pilot = model.thirdPerson.getObjectByName('glider-pilot');
    expect(pilot).toBeDefined();
    expect(pilot?.children.length).toBeGreaterThanOrEqual(6);
    model.dispose();
  });

  it('dispose 可重复调用且不抛错', () => {
    const model = createGliderModel();
    model.dispose();
    expect(() => model.dispose()).not.toThrow();
  });
});
