import {
  BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';

export interface GliderModel {
  thirdPerson: Group;
  firstPerson: Group;
  dispose(): void;
}

const CREAM = [1.0, 0.95, 0.85] as const;
const AMBER = [0.96, 0.68, 0.36] as const;
const SHADE = [0.9, 0.83, 0.7] as const;

function colorBlock(colors: ReadonlyArray<readonly [number, number, number]>) {
  const data = new Float32Array(colors.length * 3);
  colors.forEach((color, index) => {
    data[index * 3] = color[0];
    data[index * 3 + 1] = color[1];
    data[index * 3 + 2] = color[2];
  });
  return new BufferAttribute(data, 3);
}

// 两片三角翼，前缘朝 -z（相机前方）。摊平的薄翼不写厚度，
// 双面材质保证从上下看都不消失。
function createWingGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        0, 0, -1.6,
        -3.75, 0.5, 0.95,
        0, 0.12, 0.7,
        0, 0, -1.6,
        0, 0.12, 0.7,
        3.75, 0.5, 0.95,
      ]),
      3,
    ),
  );
  geometry.setAttribute('color', colorBlock([CREAM, AMBER, SHADE, CREAM, SHADE, AMBER]));
  geometry.computeVertexNormals();
  return geometry;
}

// 第一人称只留两片翼尖，贴在视野下缘两侧。
function createWingtipGeometry(side: 1 | -1): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        0.62 * side, -0.5, -1.1,
        1.48 * side, -0.62, -0.55,
        0.55 * side, -0.6, -0.38,
      ]),
      3,
    ),
  );
  geometry.setAttribute('color', colorBlock([CREAM, AMBER, SHADE]));
  geometry.computeVertexNormals();
  return geometry;
}

export function createGliderModel(): GliderModel {
  const thirdPerson = new Group();
  thirdPerson.name = 'glider-third-person';
  const firstPerson = new Group();
  firstPerson.name = 'glider-first-person';

  const wingMaterial = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
    metalness: 0,
    side: DoubleSide,
    // 黄昏与逆光下也保持可辨，避免整片翼沉进暗色背景。
    emissive: '#4a3a28',
    emissiveIntensity: 0.35,
  });
  const frameMaterial = new MeshStandardMaterial({
    color: '#4a4238',
    flatShading: true,
    roughness: 0.9,
    metalness: 0.1,
  });

  const wingGeometry = createWingGeometry();
  const keelGeometry = new BoxGeometry(0.18, 0.16, 2.6);
  const keel = new Mesh(keelGeometry, frameMaterial);
  keel.position.set(0, -0.02, -0.1);
  thirdPerson.add(new Mesh(wingGeometry, wingMaterial), keel);

  const leftTipGeometry = createWingtipGeometry(-1);
  const rightTipGeometry = createWingtipGeometry(1);
  firstPerson.add(
    new Mesh(leftTipGeometry, wingMaterial),
    new Mesh(rightTipGeometry, wingMaterial),
  );

  let disposed = false;
  return {
    thirdPerson,
    firstPerson,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of [
        wingGeometry,
        keelGeometry,
        leftTipGeometry,
        rightTipGeometry,
      ]) {
        geometry.dispose();
      }
      wingMaterial.dispose();
      frameMaterial.dispose();
      thirdPerson.clear();
      firstPerson.clear();
    },
  };
}
