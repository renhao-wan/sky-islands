import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
} from 'three';
import { lighthouseConfig } from '../config';

const DIM_BEAM = new Color(lighthouseConfig.beamDimColor);
const LIT_BEAM = new Color(lighthouseConfig.beamLitColor);

const beamVertex = `
  varying float vH;
  void main() {
    vH = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const beamFragment = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vH;
  void main() {
    float a = uOpacity * smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.72, 1.0, vH));
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface LighthouseVisual {
  group: Group;
  readonly litProgress: number;
  setLit(progress: number): void;
  setCompletion(progress: number): void;
  dispose(): void;
}

export function createLighthouseVisual(
  options: { withBeam?: boolean } = {},
): LighthouseVisual {
  const cfg = lighthouseConfig;
  const withBeam = options.withBeam !== false;
  const group = new Group();

  const stoneGeometry = new CylinderGeometry(3.2, 3.8, 2.4, 8);
  const wallGeometry = new CylinderGeometry(1.6, 2.6, 14, 8);
  const lampGeometry = new CylinderGeometry(2.2, 2.2, 3, 8);
  const roofGeometry = new ConeGeometry(2.6, 2, 8);
  // 装饰信标塔不要光柱：远处只能看见塔身，不会在天空里留下说不清来源的光带。
  const beamGeometry = withBeam
    ? new CylinderGeometry(
        cfg.beamRadius,
        cfg.beamRadius * 1.4,
        cfg.beamHeight,
        12,
        1,
        true,
      )
    : null;

  const stoneMaterial = new MeshStandardMaterial({
    color: '#8a7f72',
    flatShading: true,
    roughness: 1,
  });
  const wallMaterial = new MeshStandardMaterial({
    color: '#b9ae9a',
    flatShading: true,
    roughness: 1,
  });
  const lampMaterial = new MeshStandardMaterial({
    color: '#3a3f4a',
    emissive: '#ffcf8a',
    emissiveIntensity: 0,
    flatShading: true,
    roughness: 0.6,
  });
  const roofMaterial = new MeshStandardMaterial({
    color: '#6f655a',
    flatShading: true,
    roughness: 1,
  });
  const beamMaterial = withBeam
    ? new ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: {
          uColor: { value: DIM_BEAM.clone() },
          uOpacity: { value: cfg.beamDimOpacity },
        },
        transparent: true,
        depthWrite: false,
        // 加色混合在亮天空上会向白色饱和，改用普通混合保证远近与明暗背景下都有对比。
        blending: NormalBlending,
        side: DoubleSide,
      })
    : null;

  const stone = new Mesh(stoneGeometry, stoneMaterial);
  stone.position.y = 1.2;
  const wall = new Mesh(wallGeometry, wallMaterial);
  wall.position.y = 9.4;
  const lamp = new Mesh(lampGeometry, lampMaterial);
  lamp.position.y = cfg.towerHeight - 2.1;
  const roof = new Mesh(roofGeometry, roofMaterial);
  roof.position.y = cfg.towerHeight + 0.4;
  const beam =
    beamGeometry && beamMaterial ? new Mesh(beamGeometry, beamMaterial) : null;
  if (beam) {
    beam.position.y = lamp.position.y + cfg.beamHeight / 2;
    beam.renderOrder = 3;
    group.add(stone, wall, lamp, roof, beam);
  } else {
    group.add(stone, wall, lamp, roof);
  }

  let litProgress = 0;
  let completion = 0;
  let disposed = false;

  const applyLit = (): void => {
    // 通关演出：光柱半径、光柱亮度与灯室亮度一起提升到 1.6 倍。
    const boost = 1 + completion * cfg.beamCompletionBoost;
    lampMaterial.emissiveIntensity = litProgress * 8 * boost;
    if (!beam || !beamMaterial) {
      return;
    }
    beamMaterial.uniforms.uOpacity.value =
      (cfg.beamDimOpacity + litProgress * (cfg.beamLitOpacity - cfg.beamDimOpacity)) * boost;
    beamMaterial.uniforms.uColor.value.copy(DIM_BEAM).lerp(LIT_BEAM, litProgress);
    beam.scale.set(boost, 1, boost);
  };

  return {
    group,
    get litProgress(): number {
      return litProgress;
    },
    setLit(progress: number): void {
      litProgress = Math.min(1, Math.max(0, progress));
      applyLit();
    },
    setCompletion(progress: number): void {
      completion = Math.min(1, Math.max(0, progress));
      applyLit();
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of [
        stoneGeometry,
        wallGeometry,
        lampGeometry,
        roofGeometry,
        beamGeometry,
      ]) {
        geometry?.dispose();
      }
      for (const material of [
        stoneMaterial,
        wallMaterial,
        lampMaterial,
        roofMaterial,
        beamMaterial,
      ]) {
        material?.dispose();
      }
    },
  };
}
