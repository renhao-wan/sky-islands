import { Color, FogExp2 } from 'three';
import { renderConfig } from '../config';

export function createFog(): FogExp2 {
  return new FogExp2(new Color(renderConfig.fog.color), renderConfig.fog.density);
}
