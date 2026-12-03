import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Timer,
  WebGLRenderer,
} from 'three';
import { cameraConfig, lightingConfig } from '../config';

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;

  private readonly timer = new Timer();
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
    this.scene.background = new Color(lightingConfig.background);

    this.camera = new PerspectiveCamera(
      cameraConfig.fov,
      window.innerWidth / window.innerHeight,
      cameraConfig.near,
      cameraConfig.far,
    );

    const sun = new DirectionalLight(lightingConfig.sunColor, lightingConfig.sunIntensity);
    const dir = lightingConfig.sunDirection;
    sun.position.set(dir.x, dir.y, dir.z).normalize().multiplyScalar(500);
    this.scene.add(sun);

    const hemi = new HemisphereLight(
      lightingConfig.hemiSky,
      lightingConfig.hemiGround,
      lightingConfig.hemiIntensity,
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
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.timer.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
