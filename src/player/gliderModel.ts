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

export interface GliderModel {
  thirdPerson: Group;
  firstPerson: Group;
  dispose(): void;
}

type Rgb = readonly [number, number, number];

const CREAM: Rgb = [1.0, 0.96, 0.88];
const AMBER: Rgb = [0.95, 0.64, 0.3];
const SHADE: Rgb = [0.86, 0.78, 0.62];

// 全翼展；两片翼面各占一半，翼尖略窄形成后掠。
const HALF_SPAN = 3.8;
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
    0.16 + 0.62 * Math.pow(t, 1.6),
    -1.55 + 0.5 * t * t,
  ];
}

// 后缘：比前缘短，弦长从翼根到翼尖逐渐收窄。
function trailingPoint(side: number, t: number): [number, number, number] {
  return [
    side * HALF_SPAN * 0.9 * t,
    0.05 + 0.62 * Math.pow(t, 1.6),
    0.92 - 0.22 * t * t,
  ];
}

// 两片帆布翼面，沿翼展分 8 段，顶点色从翼根的奶油白过渡到翼尖的琥珀色。
function createWingGeometry(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  for (const side of [-1, 1]) {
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
        tip[0] - 0.24 * side, tip[1] + 0.58, tip[2] - 0.3,
        tip[0] - 0.62 * side, tip[1] + 0.02, tip[2] - 0.12,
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
  const wingMaterial = new MeshPhysicalMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.72,
    metalness: 0,
    side: DoubleSide,
    // 黄昏与逆光下也保持可辨，避免整片翼沉进暗色背景。
    emissive: '#4a3a28',
    emissiveIntensity: 0.3,
    // 帆布在逆光时有一点绒面反光，比纯 Standard 材质更像织物。
    sheen: 0.5,
    sheenColor: '#ffe3b0',
    sheenRoughness: 0.55,
    envMapIntensity: 0.8,
  });
  const frameMaterial = new MeshStandardMaterial({
    color: '#4a4238',
    flatShading: true,
    roughness: 0.32,
    metalness: 0.55,
    envMapIntensity: 1,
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

  const wingGeometry = createWingGeometry();
  const keelGeometry = new BoxGeometry(0.14, 0.12, 2.6);
  const crossbarGeometry = new BoxGeometry(4.4, 0.08, 0.08);
  const controlBarGeometry = new BoxGeometry(0.8, 0.07, 0.07);
  geometries.push(wingGeometry, keelGeometry, crossbarGeometry, controlBarGeometry);

  const keel = new Mesh(keelGeometry, frameMaterial);
  keel.position.set(0, 0.0, -0.35);
  const crossbar = new Mesh(crossbarGeometry, frameMaterial);
  // 横梁放在翼面下方，避免从上方看时从帆布里露出来。
  crossbar.position.set(0, 0.02, -0.62);
  const controlBar = new Mesh(controlBarGeometry, frameMaterial);
  controlBar.position.set(0, -1.14, 0.12);

  // A 字架：两根斜杆从横梁两侧向下收拢到控制杆。
  const leftStrut = makeStrut([-1.05, 0.02, -0.58], [-0.4, -1.12, 0.12], 0.045);
  const rightStrut = makeStrut([1.05, 0.02, -0.58], [0.4, -1.12, 0.12], 0.045);

  const leftWingletGeometry = createWingletGeometry(-1);
  const rightWingletGeometry = createWingletGeometry(1);
  geometries.push(leftWingletGeometry, rightWingletGeometry);
  const leftWinglet = new Mesh(leftWingletGeometry, wingMaterial);
  const rightWinglet = new Mesh(rightWingletGeometry, wingMaterial);

  // 挂在 A 字架下的飞行员：第三人称能看见人影，飞行器才不只是空壳。
  const pilotMaterial = new MeshStandardMaterial({
    color: '#38434f',
    flatShading: true,
    roughness: 0.9,
    metalness: 0,
  });
  const skinMaterial = new MeshStandardMaterial({
    color: '#d8a47f',
    flatShading: true,
    roughness: 0.8,
    metalness: 0,
  });
  const pilot = new Group();
  pilot.name = 'glider-pilot';
  const torsoGeometry = new BoxGeometry(0.34, 0.16, 0.95);
  const headGeometry = new SphereGeometry(0.17, 10, 8);
  geometries.push(torsoGeometry, headGeometry);
  const torso = new Mesh(torsoGeometry, pilotMaterial);
  torso.position.set(0, -1.24, 0.28);
  const head = new Mesh(headGeometry, skinMaterial);
  head.position.set(0, -1.2, -0.44);
  pilot.add(
    torso,
    head,
    // 双手抓着控制杆。
    makeStrut([-0.17, -1.2, -0.08], [-0.37, -1.12, 0.14], 0.05, pilotMaterial),
    makeStrut([0.17, -1.2, -0.08], [0.37, -1.12, 0.14], 0.05, pilotMaterial),
    // 双腿向后并拢。
    makeStrut([-0.1, -1.26, 0.72], [-0.12, -1.3, 1.3], 0.055, pilotMaterial),
    makeStrut([0.1, -1.26, 0.72], [0.12, -1.3, 1.3], 0.055, pilotMaterial),
  );

  thirdPerson.add(
    new Mesh(wingGeometry, wingMaterial),
    leftWinglet,
    rightWinglet,
    keel,
    crossbar,
    controlBar,
    leftStrut,
    rightStrut,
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

  let disposed = false;
  return {
    thirdPerson,
    firstPerson,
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
      firstPersonMaterial.dispose();
      pilotMaterial.dispose();
      skinMaterial.dispose();
      thirdPerson.clear();
      firstPerson.clear();
    },
  };
}
