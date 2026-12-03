import { Vector3, type PerspectiveCamera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig } from '../config';
import type { World } from '../world/World';
import { applyCloudFloor } from './cloudFloor';
import { integrateVelocity, resolveCollision } from './physics';
import { applyCameraRoll, dampFactor, speedFov, targetRoll } from './speed';

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: PerspectiveCamera;
  private readonly world: World;
  private readonly keys = new Set<string>();
  private readonly velocity = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly move = new Vector3();
  private appliedRoll = 0;
  private currentFov: number;
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  constructor(
    camera: PerspectiveCamera,
    domElement: HTMLElement,
    world: World,
    spawn: Vector3,
    lookTarget: Vector3,
  ) {
    this.camera = camera;
    this.currentFov = camera.fov;
    this.world = world;
    this.controls = new PointerLockControls(camera, domElement);

    this.controls.object.position.copy(spawn);
    camera.lookAt(lookTarget);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get position(): Vector3 {
    return this.controls.object.position;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  get isLocked(): boolean {
    return this.controls.isLocked;
  }

  lock(): void {
    this.controls.lock();
  }

  update(dt: number): void {
    if (!this.controls.isLocked) {
      if (this.appliedRoll !== 0) {
        this.appliedRoll = applyCameraRoll(this.camera, this.appliedRoll, 0);
      }
      if (Math.abs(this.camera.fov - playerConfig.speedFov.baseFov) > 0.01) {
        this.currentFov = playerConfig.speedFov.baseFov;
        this.camera.fov = playerConfig.speedFov.baseFov;
        this.camera.updateProjectionMatrix();
      }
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

    const previousGround = this.world.sampleGround(this.position.x, this.position.z);
    const prevY = this.position.y;

    integrateVelocity(this.velocity, this.move, playerConfig.damping, dt);
    this.position.addScaledVector(this.velocity, dt);

    const ground = this.world.sampleGround(this.position.x, this.position.z);
    if (ground) {
      const fromAbove =
        previousGround === null ||
        prevY >= previousGround.height + playerConfig.clearance;
      resolveCollision(
        this.position,
        this.velocity,
        ground.height,
        playerConfig.clearance,
        fromAbove,
      );
    }

    applyCloudFloor(this.position, this.velocity, dt);

    const speed = this.speed;
    const sideSpeed = this.velocity.dot(this.right);
    const frame = dampFactor(dt, 6);

    this.currentFov +=
      (speedFov(speed, playerConfig.speedFov) - this.currentFov) * frame;
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const desiredRoll = targetRoll(sideSpeed, playerConfig.roll);
    const previousRoll = this.appliedRoll;
    const nextRoll = previousRoll + (desiredRoll - previousRoll) * frame;
    this.appliedRoll = applyCameraRoll(this.camera, previousRoll, nextRoll);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.controls.disconnect();
  }
}
