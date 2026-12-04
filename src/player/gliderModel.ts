import {
  BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';

import { playerConfig } from '../config';

export interface GliderMotion {
  /** 当前速度，m/s。 */
  speed: number;
  /** 机身坡度（弧度），向右压坡为正。 */
  bank: number;
  /** 机头俯仰角速度（弧度/秒）。 */
  pitchRate: number;
}

export interface GliderModel {
  thirdPerson: Group;
  firstPerson: Group;
  /** 每帧用当前飞行状态驱动翼面弯折与飞行员摆动。 */
  update(dt: number, motion: GliderMotion): void;
  dispose(): void;
}

type Rgb = readonly [number, number, number];

const CREAM: Rgb = [0.97, 0.92, 0.8];
const AMBER: Rgb = [0.94, 0.62, 0.28];
const SHADE: Rgb = [0.82, 0.72, 0.56];

// 全翼展；两片翼面各占一半，翼尖略窄形成后掠。
const HALF_SPAN = 3.6;
const SEGMENTS = 8;

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ];
}

function colorBlock(colors: ReadonlyArray<Rgb>): BufferAttribute {
  const data = new Float32Array(colors.length * 3);
  colors.forEach((color, index) => {
    data[index * 3] = color[0];
    data[index * 3 + 1] = color[1];
    data[index * 3 + 2] = color[2];
  });
  return new BufferAttribute(data, 3);
}

function pushTriangle(
  positions: number[],
  colors: number[],
  a: ReadonlyArray<number>,
  ca: Rgb,
  b: ReadonlyArray<number>,
  cb: Rgb,
  c: ReadonlyArray<number>,
  cc: Rgb,
): void {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
}

// 前缘：向翼尖后掠并抬升，形成上反角。
function leadingPoint(side: number, t: number): [number, number, number] {
  return [
    side * HALF_SPAN * t,
    0.12 + 0.36 * Math.pow(t, 1.7),
    -1.35 + 0.62 * t * t,
  ];
}

// 后缘：比前缘短，弦长从翼根到翼尖逐渐收窄。
function trailingPoint(side: number, t: number): [number, number, number] {
  return [
    side * HALF_SPAN * 0.94 * t,
    0.04 + 0.36 * Math.pow(t, 1.7),
    1.16 - 0.64 * t * t,
  ];
}

// 单片帆布翼面，沿翼展分 8 段，顶点色从翼根的奶油白过渡到翼尖的琥珀色。
// 左右各自成 mesh，挂在以翼根为原点的 group 上，方便做整片的弯折。
function createWingGeometry(side: 1 | -1): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  for (let i = 0; i < SEGMENTS; i++) {
    const t0 = i / SEGMENTS;
    const t1 = (i + 1) / SEGMENTS;
    const lead0 = leadingPoint(side, t0);
    const lead1 = leadingPoint(side, t1);
    const trail0 = trailingPoint(side, t0);
    const trail1 = trailingPoint(side, t1);
    const leadColor = mix(CREAM, AMBER, t0);
    const trailColor = mix(SHADE, AMBER, t0 * 0.75);

    pushTriangle(positions, colors, lead0, leadColor, trail0, trailColor, trail1, trailColor);
    pushTriangle(positions, colors, lead0, leadColor, trail1, trailColor, lead1, leadColor);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// 翼尖小翼：从后缘竖起来的一小片，让轮廓不至于是一块平板。
function createWingletGeometry(side: number): BufferGeometry {
  const tip = trailingPoint(side, 0.96);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        tip[0], tip[1] - 0.04, tip[2],
        tip[0] - 0.2 * side, tip[1] + 0.42, tip[2] - 0.24,
        tip[0] - 0.5 * side, tip[1] + 0.02, tip[2] - 0.1,
      ]),
      3,
    ),
  );
  geometry.setAttribute('color', colorBlock([AMBER, CREAM, SHADE]));
  geometry.computeVertexNormals();
  return geometry;
}

// 第一人称只留视野下缘两侧的翼面一角，像滑翔翼的前缘从画面下方伸出去。
// 近处两个顶点压在画面底边之外，只露出薄薄一条斜边，避免糊住半个屏幕。
const SAIL_LIGHT: Rgb = [0.9, 0.84, 0.72];
const SAIL_MID: Rgb = [0.86, 0.58, 0.26];
const SAIL_DARK: Rgb = [0.68, 0.55, 0.38];

function createFirstPersonWingtipGeometry(side: 1 | -1): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        // 内缘：贴着画面底边、靠近中央
        0.3 * side, -0.68, -1.0,
        // 外缘：伸进画面右下角之外
        1.02 * side, -0.62, -0.86,
        // 前缘：受光的一角，是画面上唯一露出的顶点
        0.46 * side, -0.55, -1.42,
      ]),
      3,
    ),
  );
  geometry.setAttribute('color', colorBlock([SAIL_DARK, SAIL_MID, SAIL_LIGHT]));
  geometry.computeVertexNormals();
  return geometry;
}

export function createGliderModel(): GliderModel {
  const thirdPerson = new Group();
  thirdPerson.name = 'glider-third-person';
  const firstPerson = new Group();
  firstPerson.name = 'glider-first-person';

  const geometries: BufferGeometry[] = [];
  // 帆布翼面：偏暖的米白，在浅色天空前也能看出轮廓。
  const wingMaterial = new MeshPhysicalMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.82,
    metalness: 0,
    side: DoubleSide,
    // 轻微自发光兜底，逆光时翼面不会整片沉成灰色。
    emissive: '#3a2c1c',
    emissiveIntensity: 0.16,
    // 帆布在逆光时有一点绒面反光，比纯 Standard 材质更像织物。
    sheen: 0.4,
    sheenColor: '#ffe3b0',
    sheenRoughness: 0.6,
    envMapIntensity: 0.7,
  });
  const frameMaterial = new MeshStandardMaterial({
    color: '#3d3830',
    flatShading: true,
    roughness: 0.36,
    metalness: 0.5,
    envMapIntensity: 1,
  });
  // 吊带与座袋：织物，和金属骨架区分开。
  const strapMaterial = new MeshStandardMaterial({
    color: '#8c6c3e',
    roughness: 0.92,
    metalness: 0,
  });
  const pilotMaterial = new MeshStandardMaterial({
    color: '#31404f',
    flatShading: true,
    roughness: 0.85,
    metalness: 0,
  });
  const helmetMaterial = new MeshStandardMaterial({
    color: '#e8dcc2',
    flatShading: true,
    roughness: 0.55,
    metalness: 0,
  });
  // 第一人称看到的是翼尖背面，日光从上方照不到，直接用无光照材质，
  // 保证翼尖始终是亮色而不是两块黑三角。
  const firstPersonMaterial = new MeshBasicMaterial({
    vertexColors: true,
    side: DoubleSide,
  });

  const makeStrut = (
    from: ReadonlyArray<number>,
    to: ReadonlyArray<number>,
    radius: number,
    material: Material = frameMaterial,
  ): Mesh => {
    const start = new Vector3(from[0], from[1], from[2]);
    const end = new Vector3(to[0], to[1], to[2]);
    const direction = new Vector3().subVectors(end, start);
    const length = direction.length();
    const geometry = new CylinderGeometry(radius, radius, length, 6);
    // 圆柱默认以原点为中心，平移后从起点沿 +y 生长。
    geometry.translate(0, length / 2, 0);
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(start);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    return mesh;
  };

  const keelGeometry = new BoxGeometry(0.1, 0.09, 2.35);
  const crossbarGeometry = new BoxGeometry(2.9, 0.06, 0.06);
  const controlBarGeometry = new BoxGeometry(0.72, 0.055, 0.055);
  geometries.push(keelGeometry, crossbarGeometry, controlBarGeometry);

  // 左右翼面各自成组，翼根为旋转原点：高速时翼尖下压，大坡度时整片上反。
  // 小翼与前缘管跟翼面同组，弯折时不会和帆布脱开。
  const leftWing = new Group();
  leftWing.name = 'glider-wing-left';
  const rightWing = new Group();
  rightWing.name = 'glider-wing-right';
  for (const side of [-1, 1] as const) {
    const group = side < 0 ? leftWing : rightWing;
    const wingGeometry = createWingGeometry(side);
    const wingletGeometry = createWingletGeometry(side);
    geometries.push(wingGeometry, wingletGeometry);
    group.add(
      new Mesh(wingGeometry, wingMaterial),
      new Mesh(wingletGeometry, wingMaterial),
    );
    for (const [t0, t1] of [
      [0, 0.5],
      [0.5, 1],
    ] as const) {
      group.add(makeStrut(leadingPoint(side, t0), leadingPoint(side, t1), 0.045));
    }
  }

  const keel = new Mesh(keelGeometry, frameMaterial);
  keel.position.set(0, 0.06, -0.12);
  const crossbar = new Mesh(crossbarGeometry, frameMaterial);
  // 横梁放在翼面下方，避免从上方看时从帆布里露出来。
  crossbar.position.set(0, 0.0, -0.5);
  const controlBar = new Mesh(controlBarGeometry, frameMaterial);
  controlBar.position.set(0, -1.04, 0.2);

  // A 字架：两根斜杆从横梁两侧向下收拢到控制杆。
  const leftStrut = makeStrut([-1.0, 0.0, -0.48], [-0.35, -1.03, 0.2], 0.045);
  const rightStrut = makeStrut([1.0, 0.0, -0.48], [0.35, -1.03, 0.2], 0.045);

  // 前缘管已按左右翼加入对应 wing group，这里不再单独维护。

  // 挂在 A 字架下的飞行员：趴姿、双手握杆、双腿向后并拢。
  // 人体尺度按约 1.9 m 建模，和 7.2 m 翼展放在一起才不像挂了个玩偶。
  const pilot = new Group();
  pilot.name = 'glider-pilot';

  const bodyGeometry = new BoxGeometry(0.44, 0.22, 0.86);
  const packGeometry = new BoxGeometry(0.34, 0.16, 0.4);
  const helmetGeometry = new SphereGeometry(0.2, 12, 10);
  const visorGeometry = new BoxGeometry(0.3, 0.06, 0.12);
  const footGeometry = new BoxGeometry(0.14, 0.1, 0.26);
  geometries.push(
    bodyGeometry,
    packGeometry,
    helmetGeometry,
    visorGeometry,
    footGeometry,
  );

  const torso = new Mesh(bodyGeometry, pilotMaterial);
  torso.position.set(0, -1.18, 0.34);
  const pack = new Mesh(packGeometry, strapMaterial);
  pack.position.set(0, -1.07, 0.42);
  const helmet = new Mesh(helmetGeometry, helmetMaterial);
  helmet.position.set(0, -1.1, -0.28);
  const visor = new Mesh(visorGeometry, frameMaterial);
  visor.position.set(0, -1.12, -0.45);

  const leftFoot = new Mesh(footGeometry, pilotMaterial);
  leftFoot.position.set(-0.14, -1.27, 1.42);
  const rightFoot = new Mesh(footGeometry, pilotMaterial);
  rightFoot.position.set(0.14, -1.27, 1.42);

  pilot.add(
    torso,
    pack,
    helmet,
    visor,
    leftFoot,
    rightFoot,
    // 双臂向前伸，握住控制杆两端。
    makeStrut([-0.2, -1.13, 0.06], [-0.38, -1.1, 0.02], 0.05, pilotMaterial),
    makeStrut([-0.38, -1.1, 0.02], [-0.34, -1.03, 0.2], 0.045, pilotMaterial),
    makeStrut([0.2, -1.13, 0.06], [0.38, -1.1, 0.02], 0.05, pilotMaterial),
    makeStrut([0.38, -1.1, 0.02], [0.34, -1.03, 0.2], 0.045, pilotMaterial),
    // 双腿向后并拢。
    makeStrut([-0.12, -1.2, 0.74], [-0.14, -1.24, 1.04], 0.07, pilotMaterial),
    makeStrut([-0.14, -1.24, 1.04], [-0.14, -1.26, 1.32], 0.06, pilotMaterial),
    makeStrut([0.12, -1.2, 0.74], [0.14, -1.24, 1.04], 0.07, pilotMaterial),
    makeStrut([0.14, -1.24, 1.04], [0.14, -1.26, 1.32], 0.06, pilotMaterial),
  );

  // 中央吊带：把飞行员和翼面连起来，悬挂关系才看得出来。
  const leftStrap = makeStrut(
    [-0.05, 0.1, -0.12],
    [-0.13, -1.08, 0.06],
    0.02,
    strapMaterial,
  );
  const rightStrap = makeStrut(
    [0.05, 0.1, -0.12],
    [0.13, -1.08, 0.06],
    0.02,
    strapMaterial,
  );

  thirdPerson.add(
    leftWing,
    rightWing,
    keel,
    crossbar,
    controlBar,
    leftStrut,
    rightStrut,
    leftStrap,
    rightStrap,
    pilot,
  );

  // 第三人称的翼与飞行员在岛面上投影，飞行高度的变化能从影子看出来。
  thirdPerson.traverse((object) => {
    if (object instanceof Mesh) {
      object.castShadow = true;
    }
  });

  const buildFirstPersonTips = (): void => {
    for (const side of [-1, 1] as const) {
      const group = new Group();
      const sailGeometry = createFirstPersonWingtipGeometry(side);
      geometries.push(sailGeometry);
      group.add(new Mesh(sailGeometry, firstPersonMaterial));
      firstPerson.add(group);
    }
  };
  buildFirstPersonTips();

  // 翼面与飞行员都是逐帧的柔性响应，不改变骨架本身的刚性。
  const flight = playerConfig.flight;
  let wingFlex = 0;
  const update = (dt: number, motion: GliderMotion): void => {
    if (dt <= 0) {
      return;
    }
    const k = 1 - Math.exp(-6 * dt);
    const speed01 = Math.min(
      1,
      Math.max(
        0,
        (motion.speed - flight.trimSpeed) / (flight.maxSpeed - flight.trimSpeed),
      ),
    );
    const load = Math.min(1, Math.abs(motion.bank) / flight.maxBank);
    // 高速时翼尖被气流压得略收，压坡拉升时整片上反；左右对称。
    const targetFlex = load * 0.05 - speed01 * 0.04;
    wingFlex += (targetFlex - wingFlex) * k;
    leftWing.rotation.z = -wingFlex;
    rightWing.rotation.z = wingFlex;

    // 悬挂在翼下的飞行员不跟机身一起转死：压坡时向弯外摆，俯仰变化时前后荡。
    const targetPilotBank = -motion.bank * 0.22;
    const targetPilotPitch = Math.min(
      0.12,
      Math.max(-0.12, motion.pitchRate * 0.03),
    );
    pilot.rotation.z += (targetPilotBank - pilot.rotation.z) * k;
    pilot.rotation.x += (targetPilotPitch - pilot.rotation.x) * k;
  };

  let disposed = false;
  return {
    thirdPerson,
    firstPerson,
    update,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of geometries) {
        geometry.dispose();
      }
      wingMaterial.dispose();
      frameMaterial.dispose();
      strapMaterial.dispose();
      firstPersonMaterial.dispose();
      pilotMaterial.dispose();
      helmetMaterial.dispose();
      thirdPerson.clear();
      firstPerson.clear();
    },
  };
}
