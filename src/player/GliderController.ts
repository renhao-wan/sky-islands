import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig } from '../config';
import type { World } from '../world/World';
import { applyCloudFloor } from './cloudFloor';
import type { GliderModel } from './gliderModel';
import { integrateVelocity, resolveIslandCollision } from './physics';
import { applyCameraRoll, dampFactor, speedFov, targetRoll } from './speed';
import {
  clampCameraToGround,
  nextViewMode,
  thirdPersonCameraPosition,
  type ViewMode,
} from './viewMode';

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: PerspectiveCamera;
  private readonly world: World;
  private readonly glider: GliderModel;
  private readonly playerPosition = new Vector3();
  private readonly keys = new Set<string>();
  private readonly velocity = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly move = new Vector3();
  private readonly baseQuaternion = new Quaternion();
  private readonly modelOffsetQuaternion = new Quaternion();
  private readonly modelEuler = new Euler();
  private viewMode: ViewMode = 'third';
  private modelBank = 0;
  private modelPitch = 0;
  private elapsed = 0;
  private appliedRoll = 0;
  private currentFov: number;
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    // 按住 V 时 keydown 会重复触发，只在首次按下切换。
    if (event.code === 'KeyV' && !event.repeat) {
      this.toggleView();
    }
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
    glider: GliderModel,
  ) {
    this.camera = camera;
    this.currentFov = camera.fov;
    this.world = world;
    this.glider = glider;
    this.controls = new PointerLockControls(camera, domElement);

    this.playerPosition.copy(spawn);
    this.controls.object.position.copy(spawn);
    camera.lookAt(lookTarget);
    this.baseQuaternion.copy(camera.quaternion);
    this.updateView();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get position(): Vector3 {
    return this.playerPosition;
  }

  get view(): ViewMode {
    return this.viewMode;
  }

  toggleView(): void {
    this.viewMode = nextViewMode(this.viewMode);
    this.updateView();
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
      this.updateView(dt);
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
    const previousY = this.position.y;

    integrateVelocity(this.velocity, this.move, playerConfig.damping, dt);
    this.position.addScaledVector(this.velocity, dt);
    // 树石不在高度场里，先把玩家从散布物圆柱中推出，再由地形碰撞兜底。
    this.world.resolveObstacles(this.position, this.velocity, playerConfig.clearance);

    const ground = this.world.sampleGround(this.position.x, this.position.z);
    if (ground) {
      resolveIslandCollision(
        this.position,
        this.velocity,
        previousGround,
        previousY,
        ground,
        { ...playerConfig.collision, clearance: playerConfig.clearance },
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

    this.updateView(dt);
  }

  // 物理位置始终是 playerPosition；相机只是它的观察者。
  // 第三人称把相机拉到身后上方（只取水平前向），第一人称回到玩家眼睛位置。
  private updateView(dt = 0): void {
    this.camera.getWorldDirection(this.forward);
    if (this.viewMode === 'third') {
      thirdPersonCameraPosition(
        this.playerPosition,
        this.forward,
        {
          distance: playerConfig.view.thirdDistance,
          height: playerConfig.view.thirdHeight,
        },
        this.camera.position,
      );
      // 相机只按高度场做近似遮挡：拉近到山体之前，避免镜头钻进岛里。
      // isBlocked 让相机同样避让树石，不在树冠里穿过去。
      clampCameraToGround(
        this.playerPosition,
        this.camera.position,
        (x, z) => this.world.sampleGround(x, z),
        playerConfig.view.cameraGroundMargin,
        this.camera.position,
        (x, y, z) => this.world.cameraBlocked(x, y, z),
      );
    } else {
      this.camera.position.copy(this.playerPosition);
    }

    // 模型姿态：基础朝向阻尼跟随相机（转弯时有惯性），
    // 再叠加转弯侧倾、速度俯仰和极轻微的气流摆动。
    if (dt > 0) {
      this.elapsed += dt;
      const sideSpeed = this.velocity.dot(this.right);
      const targetBank =
        Math.min(0.22, Math.max(-0.22, -sideSpeed * 0.012)) +
        Math.sin(this.elapsed * 1.6) * 0.012;
      const targetPitch =
        Math.min(0.16, Math.max(-0.14, this.velocity.y * 0.003 - this.speed * 0.0006)) +
        Math.sin(this.elapsed * 1.1 + 0.7) * 0.008;
      const frame = dampFactor(dt, 5);
      this.modelBank += (targetBank - this.modelBank) * frame;
      this.modelPitch += (targetPitch - this.modelPitch) * frame;
      this.baseQuaternion.slerp(this.camera.quaternion, dampFactor(dt, 7));
    }

    this.modelEuler.set(this.modelPitch, 0, this.modelBank, 'XYZ');
    this.modelOffsetQuaternion.setFromEuler(this.modelEuler);

    const thirdPersonVisible = this.viewMode === 'third';
    this.glider.thirdPerson.visible = thirdPersonVisible;
    this.glider.firstPerson.visible = !thirdPersonVisible;
    this.glider.thirdPerson.position.copy(this.playerPosition);
    this.glider.thirdPerson.position.y += playerConfig.view.modelOffsetY;
    this.glider.thirdPerson.quaternion
      .copy(this.baseQuaternion)
      .multiply(this.modelOffsetQuaternion);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.controls.disconnect();
  }
}
