import { Box3, Group, Vector3 } from 'three';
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

  it('第一人称只保留两侧翼面', () => {
    const model = createGliderModel();
    expect(model.firstPerson.children.length).toBe(2);
    for (const tip of model.firstPerson.children) {
      expect(tip.children.length).toBe(1);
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

describe('GliderModel.update', () => {
  const wing = (model: ReturnType<typeof createGliderModel>, side: 'left' | 'right') => {
    const group = model.thirdPerson.getObjectByName(`glider-wing-${side}`);
    expect(group).toBeInstanceOf(Group);
    return group as Group;
  };

  it('高速时两侧翼尖对称下压', () => {
    const model = createGliderModel();
    model.update(0.5, { speed: 88, bank: 0, pitchRate: 0 });
    const left = wing(model, 'left');
    const right = wing(model, 'right');
    expect(left.rotation.z).toBeGreaterThan(1e-4);
    expect(right.rotation.z).toBeLessThan(-1e-4);
    expect(right.rotation.z).toBeCloseTo(-left.rotation.z, 6);
    model.dispose();
  });

  it('大坡度拉升时翼面上反且飞行员向弯外摆', () => {
    const model = createGliderModel();
    model.update(0.5, { speed: 34, bank: 0.7, pitchRate: 0 });
    const left = wing(model, 'left');
    const right = wing(model, 'right');
    expect(right.rotation.z).toBeGreaterThan(1e-3);
    expect(left.rotation.z).toBeCloseTo(-right.rotation.z, 6);
    const pilot = model.thirdPerson.getObjectByName('glider-pilot') as Group;
    expect(pilot.rotation.z).toBeLessThan(0);
    model.dispose();
  });

  it('dt 为 0 时保持姿态不变', () => {
    const model = createGliderModel();
    model.update(0, { speed: 88, bank: 0.7, pitchRate: 2 });
    expect(wing(model, 'left').rotation.z).toBe(0);
    expect(wing(model, 'right').rotation.z).toBe(0);
    model.dispose();
  });
});
