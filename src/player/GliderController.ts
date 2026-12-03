import { Vector3, type Camera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig, worldConfig } from '../config';
import { isInsideIsland, sampleHeight } from '../world/heightfield';
import { integrateVelocity, resolveCollision } from './physics';

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: Camera;
  private readonly keys = new Set<string>();
  private readonly velocity = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly move = new Vector3();
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  constructor(camera: Camera, domElement: HTMLElement) {
    this.camera = camera;
    this.controls = new PointerLockControls(camera, domElement);

    this.controls.object.position.set(
      worldConfig.center.x,
      worldConfig.amplitude + playerConfig.startOffsetY,
      worldConfig.center.z + 240,
    );
    camera.lookAt(worldConfig.center.x, 0, worldConfig.center.z);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get position(): Vector3 {
    return this.controls.object.position;
  }

  get isLocked(): boolean {
    return this.controls.isLocked;
  }

  lock(): void {
    this.controls.lock();
  }

  update(dt: number): void {
    if (!this.controls.isLocked) {
      return;
    }

    this.camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, this.camera.up);
    if (this.right.lengthSq() < 1e-6) {
      this.right.set(1, 0, 0);
    }
    this.right.setY(0).normalize();

    this.move.set(0, 0, 0);
    if (this.keys.has('KeyW')) this.move.add(this.forward);
    if (this.keys.has('KeyS')) this.move.sub(this.forward);
    if (this.keys.has('KeyD')) this.move.add(this.right);
    if (this.keys.has('KeyA')) this.move.sub(this.right);

    if (this.move.lengthSq() > 0) {
      this.move.normalize().multiplyScalar(playerConfig.pushAccel);
    }
    if (this.keys.has('Space')) this.move.y += playerConfig.verticalAccel;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      this.move.y -= playerConfig.verticalAccel;
    }

    const prevY = this.position.y;
    const prevGround = sampleHeight(this.position.x, this.position.z);

    integrateVelocity(this.velocity, this.move, playerConfig.damping, dt);
    this.position.addScaledVector(this.velocity, dt);

    if (isInsideIsland(this.position.x, this.position.z)) {
      const ground = sampleHeight(this.position.x, this.position.z);
      const fromAbove = prevY >= prevGround + playerConfig.clearance;
      resolveCollision(this.position, this.velocity, ground, playerConfig.clearance, fromAbove);
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.controls.disconnect();
  }
}
