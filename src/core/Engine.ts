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
import { cameraConfig, renderConfig } from '../config';
import { createFog } from '../render/fog';
import { createSeaOfClouds } from '../render/seaOfClouds';
import { createSky } from '../render/sky';

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly sunDirection: Vector3;

  private readonly timer = new Timer();
  private readonly clouds = createSeaOfClouds();
  private readonly updaters: Array<(dt: number) => void> = [];
  private readonly onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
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
    this.scene.add(sky);
    this.scene.add(this.clouds.mesh);
    this.sunDirection = sunDirection;
    this.scene.fog = createFog();

    this.camera = new PerspectiveCamera(
      cameraConfig.fov,
      window.innerWidth / window.innerHeight,
      cameraConfig.near,
      cameraConfig.far,
    );

    const sun = new DirectionalLight(
      renderConfig.sunLight.color,
      renderConfig.sunLight.intensity,
    );
    sun.position.copy(this.sunDirection).multiplyScalar(500);
    this.scene.add(sun);

    const hemi = new HemisphereLight(
      renderConfig.hemi.sky,
      renderConfig.hemi.ground,
      renderConfig.hemi.intensity,
    );
    this.scene.add(hemi);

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
      this.clouds.update(this.timer.getElapsed(), this.camera.position.x, this.camera.position.z);
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.timer.disconnect();
    this.clouds.dispose();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
