import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Timer,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Sky } from 'three/addons/objects/Sky.js';
import { cameraConfig, renderConfig } from '../config';
import { createFog } from '../render/fog';
import { applyLighting, type FogLike, type SkyUniformsLike } from '../render/lighting';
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
  readonly sunDirection: Vector3;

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
    container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    const { mesh: sky, sunDirection } = createSky();
    this.sky = sky;
    this.scene.add(this.sky);
    this.scene.add(this.clouds.mesh);
    this.sunDirection = sunDirection;
    this.scene.fog = createFog();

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
    this.sun.position.copy(this.sunDirection).multiplyScalar(500);
    this.scene.add(this.sun);

    this.hemi = new HemisphereLight(
      renderConfig.hemi.sky,
      renderConfig.hemi.ground,
      renderConfig.hemi.intensity,
    );
    this.scene.add(this.hemi);

    window.addEventListener('resize', this.onResize);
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
      this.sunDirection.copy(this.lightingState.sunDirection);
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
