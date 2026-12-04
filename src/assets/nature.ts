import {
  Box3,
  BufferAttribute,
  Color,
  Mesh,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 一棵树/一丛灌木/一块石头的可实例化模型。
 * 几何已经烘焙好顶点色、底部对齐 y=0、水平居中，并按目标高度归一化。
 */
export interface NatureModel {
  geometry: BufferGeometry;
  height: number;
  radius: number;
}

export interface NatureAssets {
  trees: NatureModel[];
  bushes: NatureModel[];
  rocks: NatureModel[];
  grass: NatureModel[];
}

interface ModelGroup {
  names: string[];
  targetHeight: number;
}

// Quaternius Ultimate Nature Pack（CC0）里的模型。
// 针叶树与阔叶树混用，让同一座岛的树林有轮廓变化。
const MODEL_GROUPS: Record<keyof NatureAssets, ModelGroup> = {
  trees: {
    names: ['PineTree_1', 'PineTree_2', 'PineTree_3', 'CommonTree_1', 'CommonTree_2'],
    targetHeight: 6.5,
  },
  bushes: { names: ['Bush_1', 'Bush_2'], targetHeight: 1.7 },
  rocks: { names: ['Rock_1', 'Rock_Moss_1'], targetHeight: 1.5 },
  grass: { names: ['Grass'], targetHeight: 0.9 },
};

function materialColor(material: Material | Material[]): Color {
  const first = Array.isArray(material) ? material[0] : material;
  const color = (first as { color?: Color }).color;
  return color instanceof Color ? color.clone() : new Color(0xffffff);
}

/** 把材质颜色烘焙进顶点色，并统一成 position/normal/color 三个属性。 */
function prepareGeometry(source: BufferGeometry, color: Color): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  if (geometry !== source) {
    source.dispose();
  }
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }

  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));

  // glTF 可能带 uv/tangent；实例化用不到，删掉后各几何属性一致才能合并。
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'color') {
      geometry.deleteAttribute(name);
    }
  }
  geometry.morphAttributes = {};
  return geometry;
}

export function normalizeModel(
  geometry: BufferGeometry,
  targetHeight: number,
  color?: Color,
): NatureModel {
  let merged = geometry;
  if (color || !geometry.getAttribute('color')) {
    merged = prepareGeometry(geometry, color ?? new Color(0xffffff));
  }

  merged.computeBoundingBox();
  const box = merged.boundingBox ?? new Box3();
  const size = box.getSize(new Vector3());
  const height = Math.max(size.y, 1e-3);
  const scale = targetHeight / height;

  // 底面落在 y=0，水平中心回到原点，实例化时只需按地形高度摆放。
  merged.translate(
    -(box.min.x + box.max.x) / 2,
    -box.min.y,
    -(box.min.z + box.max.z) / 2,
  );
  merged.scale(scale, scale, scale);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  return {
    geometry: merged,
    height: targetHeight,
    radius: (Math.max(size.x, size.z) * scale) / 2,
  };
}

async function loadModel(
  loader: GLTFLoader,
  url: string,
  targetHeight: number,
): Promise<NatureModel> {
  const gltf = await loader.loadAsync(url);
  gltf.scene.updateMatrixWorld(true);

  const parts: BufferGeometry[] = [];
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }
    const color = materialColor(object.material);
    const geometry = prepareGeometry(object.geometry, color);
    geometry.applyMatrix4(object.matrixWorld);
    parts.push(geometry);
  });

  if (parts.length === 0) {
    throw new Error(`模型没有可合并的网格：${url}`);
  }

  // glb 里树干和树叶是两个 primitive；合并成一个几何才能整棵实例化。
  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!merged) {
    throw new Error(`模型合并失败：${url}`);
  }
  return normalizeModel(merged, targetHeight);
}

export async function loadNatureAssets(): Promise<NatureAssets> {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL;
  const loadGroup = async (group: ModelGroup): Promise<NatureModel[]> => {
    try {
      return await Promise.all(
        group.names.map((name) =>
          loadModel(loader, `${base}models/nature/${name}.glb`, group.targetHeight),
        ),
      );
    } catch (error) {
      // 资产加载失败时返回空组，散布会退回程序化几何，游戏仍然可玩。
      console.warn('自然模型加载失败，使用程序化几何回退', error);
      return [];
    }
  };

  const [trees, bushes, rocks, grass] = await Promise.all([
    loadGroup(MODEL_GROUPS.trees),
    loadGroup(MODEL_GROUPS.bushes),
    loadGroup(MODEL_GROUPS.rocks),
    loadGroup(MODEL_GROUPS.grass),
  ]);

  return { trees, bushes, rocks, grass };
}
