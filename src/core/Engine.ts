import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Timer,
  WebGLRenderer,
  type Color,
} from 'three';
import type { Sky } from 'three/addons/objects/Sky.js';
import { cameraConfig, renderConfig } from '../config';
import { createGradientEnvironment } from '../render/environment';
import { createFog } from '../render/fog';
import {
  applyLighting,
  SUN_DISTANCE,
  type FogLike,
  type SkyUniformsLike,
} from '../render/lighting';
import { createPostprocessing } from '../render/postprocessing';
import { createSeaOfClouds } from '../render/seaOfClouds';
import { createSky, disposeSky } from '../render/sky';
import { createStars } from '../render/stars';
import {
  createDayCycle,
  createDayLightingState,
  sampleDayLighting,
} from '../world/dayCycle';

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;

  private readonly timer = new Timer();
  private readonly clouds = createSeaOfClouds();
  private readonly updaters: Array<(dt: number) => void> = [];
  private readonly sky: Sky;
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphereLight;
  private readonly dayCycle = createDayCycle(
    renderConfig.dayCycle.cycleSeconds,
    renderConfig.dayCycle.startTime,
  );
  private readonly lightingState = createDayLightingState();
  private readonly stars = createStars();
  private readonly postprocessing: ReturnType<typeof createPostprocessing>;
  private readonly onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.postprocessing.setSize(window.innerWidth, window.innerHeight);
  };

  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    // 树影和滑翔机影是低模场景最缺的层次，用软阴影补上。
    // three 0.187 已移除 PCFSoftShadowMap，PCFShadowMap 是当前的柔和档。
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    const { mesh: sky, sunDirection } = createSky();
    this.sky = sky;
    this.scene.add(this.sky);
    this.scene.add(this.clouds.mesh);
    this.scene.fog = createFog();

    // 天蓝→云白渐变环境贴图给 PBR 材质提供柔和的天空反光；
    // 不用 Sky 直接生成，避免太阳的 HDR 亮度把岛面冲白。
    this.scene.environment = createGradientEnvironment(
      this.renderer,
      '#a9cdf0',
      '#efe7d8',
    );
    this.scene.environmentIntensity = 0.7;

    this.camera = new PerspectiveCamera(
      cameraConfig.fov,
      window.innerWidth / window.innerHeight,
      cameraConfig.near,
      cameraConfig.far,
    );

    this.postprocessing = createPostprocessing(this.renderer, this.scene, this.camera);
    this.scene.add(this.stars.mesh);

    this.sun = new DirectionalLight(
      renderConfig.sunLight.color,
      renderConfig.sunLight.intensity,
    );
    this.sun.position.copy(sunDirection).multiplyScalar(SUN_DISTANCE);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    // 阴影只覆盖玩家周围一圈：远处的岛不需要投影，省下每帧的阴影绘制。
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -260;
    shadowCamera.right = 260;
    shadowCamera.top = 260;
    shadowCamera.bottom = -260;
    shadowCamera.near = 1;
    shadowCamera.far = 900;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.hemi = new HemisphereLight(
      renderConfig.hemi.sky,
      renderConfig.hemi.ground,
      renderConfig.hemi.intensity,
    );
    this.scene.add(this.hemi);

    window.addEventListener('resize', this.onResize);
  }

  setCloudDissolve(radius: number): void {
    this.clouds.setDissolve(radius);
  }

  /** 当前云海主色，供全屏云雾过渡与云海保持一致。 */
  get cloudColor(): Color {
    return this.lightingState.cloudColor;
  }

  // 阴影相机跟着相机走，正交范围只需要覆盖视野附近，远处岛不参与投影。
  private updateSunShadow(): void {
    const focus = this.camera.position;
    this.sun.target.position.copy(focus);
    this.sun.position
      .copy(focus)
      .addScaledVector(this.lightingState.sunDirection, 320);
    this.sun.target.updateMatrixWorld();
  }

  onUpdate(fn: (dt: number) => void): void {
    this.updaters.push(fn);
  }

  start(): void {
    this.timer.connect(document);
    this.renderer.setAnimationLoop((time) => {
      this.timer.update(time);
      const dt = Math.min(this.timer.getDelta(), 0.1);
      for (const fn of this.updaters) {
        fn(dt);
      }
      this.dayCycle.update(dt);
      sampleDayLighting(
        this.dayCycle.time,
        renderConfig.dayCycle.maxElevationDeg,
        this.lightingState,
      );
      applyLighting(this.lightingState, {
        skyUniforms: this.sky.material.uniforms as unknown as SkyUniformsLike,
        sun: this.sun,
        hemi: this.hemi,
        fog: this.scene.fog as FogLike,
        clouds: this.clouds,
        stars: this.stars,
        postprocessing: this.postprocessing,
        renderer: this.renderer,
      });
      this.updateSunShadow();
      this.clouds.update(this.timer.getElapsed(), this.camera.position.x, this.camera.position.z);
      this.stars.update(this.camera.position, this.timer.getElapsed());

      if (renderConfig.postprocessing.enabled) {
        this.postprocessing.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.timer.disconnect();
    this.stars.dispose();
    this.postprocessing.dispose();
    disposeSky(this.sky);
    this.clouds.dispose();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
