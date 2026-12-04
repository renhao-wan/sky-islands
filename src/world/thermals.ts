export interface Thermal {
  /** 柱心世界坐标。 */
  x: number;
  z: number;
  /** 柱底与柱顶的世界高度。 */
  baseY: number;
  topY: number;
  radius: number;
  /** 柱心处的最大上升速度（m/s）。 */
  coreLift: number;
}

export interface ThermalSite {
  position: { x: number; y: number; z: number };
}

export interface ThermalConfig {
  radius: number;
  height: number;
  coreLift: number;
  /** 柱底向上多少比例内逐渐增强。 */
  fadeIn: number;
  /** 柱顶向下多少比例内逐渐减弱。 */
  fadeOut: number;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * 每座目标岛的峰顶上方生成一根热气流柱。
 * 柱心与灯塔重合会让玩家在爬升时撞上塔身，所以按岛心方向稍微挪开一点。
 */
export function createThermals(
  sites: readonly ThermalSite[],
  config: ThermalConfig,
): Thermal[] {
  return sites.map((site) => ({
    x: site.position.x,
    z: site.position.z,
    baseY: site.position.y + 6,
    topY: site.position.y + 6 + config.height,
    radius: config.radius,
    coreLift: config.coreLift,
  }));
}

/** 单个热气流柱在指定位置的强度，0 表示不在柱内。 */
export function thermalStrengthAt(
  thermal: Thermal,
  x: number,
  y: number,
  z: number,
  config: ThermalConfig,
): number {
  if (y < thermal.baseY || y > thermal.topY) {
    return 0;
  }
  const dx = x - thermal.x;
  const dz = z - thermal.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= thermal.radius) {
    return 0;
  }
  // 水平方向从柱心到边缘二次衰减，越靠中心托举越强。
  const radial = 1 - (distance / thermal.radius) ** 2;
  const h = (y - thermal.baseY) / (thermal.topY - thermal.baseY);
  const vertical =
    Math.min(1, h / config.fadeIn) *
    Math.min(1, (1 - h) / config.fadeOut);
  return radial * clamp01(vertical);
}

/** 多根热气流叠加后的上升速度（m/s）。 */
export function thermalLiftAt(
  thermals: readonly Thermal[],
  x: number,
  y: number,
  z: number,
  config: ThermalConfig,
): number {
  let lift = 0;
  for (const thermal of thermals) {
    lift += thermalStrengthAt(thermal, x, y, z, config) * thermal.coreLift;
  }
  return lift;
}
