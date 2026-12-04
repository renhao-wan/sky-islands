import { describe, expect, it } from 'vitest';
import { createFog } from './fog';
import { renderConfig } from '../config';

describe('createFog', () => {
  it('使用配置的颜色与密度', () => {
    const fog = createFog();
    expect(fog.density).toBe(renderConfig.fog.density);
    expect(fog.color.getHexString()).toBe(
      renderConfig.fog.color.toString().replace('#', ''),
    );
  });
});
