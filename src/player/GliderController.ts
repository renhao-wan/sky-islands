import { Euler, Vector3, type PerspectiveCamera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig } from '../config';
import type { World } from '../world/World';
import { applyCloudFloor } from './cloudFloor';
import {
  createFlightState,
  flightVelocity,
  shortestAngleDelta,
  stepFlight,
  terrainPitchBias,
  turnRate,
} from './flight';
import type { GliderModel } from './gliderModel';
import { resolveIslandCollision } from './physics';
import { applyCameraRoll, dampFactor, speedFov } from './speed';
import {
  clampCameraToGround,
  nextViewMode,
  thirdPersonCameraPosition,
  type ViewMode,
} from './viewMode';

const flightConfig = playerConfig.flight;

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: PerspectiveCamera;
  private readonly world: World;
  private readonly glider: GliderModel;
  private readonly playerPosition = new Vector3();
  private readonly keys = new Set<string>();
  private readonly velocity = new Vector3();
  private readonly forward = new Vector3();
  private readonly heading = new Vector3();
  private readonly anchor = new Vector3();
  private readonly desiredCamera = new Vector3();
  private readonly flight = createFlightState(flightConfig.trimSpeed);
  private readonly modelEuler = new Euler(0, 0, 0, 'YXZ');
  private readonly cameraEuler = new Euler(0, 0, 0, 'YXZ');
  private viewMode: ViewMode = 'third';
  /** 航向有惯性：鼠标转视角后，滑翔机按阻尼慢慢改向，而不是瞬间贴上去。 */
  private flightYaw = 0;
  private modelYaw = 0;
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
    /** 热气流等外部升力源，返回当前位置的竖直加速度（m/s）。 */
    private readonly sampleLift?: (x: number, y: number, z: number) => number,
  ) {
    this.camera = camera;
    this.currentFov = camera.fov;
    this.world = world;
    this.glider = glider;
    this.controls = new PointerLockControls(camera, domElement);

    this.playerPosition.copy(spawn);
    this.controls.object.position.copy(spawn);
    this.camera.lookAt(lookTarget);
    this.cameraEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    this.flightYaw = this.cameraEuler.y;
    this.modelYaw = this.flightYaw;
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

  /** 穿过飞行环时给一点速度奖励，让「钻环」有即时收益。 */
  boost(amount: number): void {
    this.flight.speed = Math.min(flightConfig.maxSpeed, this.flight.speed + amount);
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

    // 压坡产生协调转弯：先转相机朝向，再由相机决定机头方向。
    const turn = turnRate(this.flight, flightConfig);
    if (turn !== 0) {
      this.yawCamera(turn * dt);
    }

    // 机头方向按阻尼跟随视角：急转鼠标时机身会先侧滑一下再改向。
    this.cameraEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.flightYaw +=
      shortestAngleDelta(this.flightYaw, this.cameraEuler.y) *
      dampFactor(dt, playerConfig.flight.headingFollowRate);
    this.heading.set(-Math.sin(this.flightYaw), 0, -Math.cos(this.flightYaw));

    const ground = this.world.sampleGround(this.position.x, this.position.z);
    const clearance = ground ? this.position.y - ground.height : null;
    // 近地时自动抬头，避免平飞贴着树冠或岛面一路刮过去。
    const assist = terrainPitchBias(
      clearance,
      playerConfig.groundAssist.range,
      playerConfig.groundAssist.strength,
    );

    let pitch = assist;
    if (this.keys.has('KeyW')) pitch -= 1;
    if (this.keys.has('KeyS')) pitch += 1;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) pitch -= 1;
    if (this.keys.has('Space')) pitch += 1;
    pitch = Math.max(-1, Math.min(1, pitch));

    let bank = 0;
    if (this.keys.has('KeyA')) bank += 1;
    if (this.keys.has('KeyD')) bank -= 1;

    stepFlight(this.flight, { pitch, bank }, dt, flightConfig);
    flightVelocity(
      this.flight,
      this.heading.x,
      this.heading.z,
      flightConfig,
      this.velocity,
    );

    // 热气流直接抬升竖直速度：平飞穿过柱心也能爬升。
    const lift = this.sampleLift?.(
      this.position.x,
      this.position.y,
      this.position.z,
    );
    if (lift) {
      this.velocity.y += lift;
    }

    const previousGround = this.world.sampleGround(this.position.x, this.position.z);
    const previousY = this.position.y;

    this.position.addScaledVector(this.velocity, dt);
    // 树石不在高度场里，先把玩家从散布物圆柱中推出，再由地形碰撞兜底。
    this.world.resolveObstacles(this.position, this.velocity, playerConfig.clearance);

    const nextGround = this.world.sampleGround(this.position.x, this.position.z);
    if (nextGround) {
      const result = resolveIslandCollision(
        this.position,
        this.velocity,
        previousGround,
        previousY,
        nextGround,
        { ...playerConfig.collision, clearance: playerConfig.clearance },
      );
      // 撞上侧壁会损失速度：俯冲攒下的能量不能无限贴着悬崖磨。
      if (result === 'push') {
        this.flight.speed = Math.max(
          flightConfig.minSpeed,
          this.flight.speed * playerConfig.flight.impactSpeedLoss,
        );
      }
    }

    applyCloudFloor(this.position, this.velocity, dt);

    const frame = dampFactor(dt, 6);
    const speed = this.speed;
    this.currentFov +=
      (speedFov(speed, playerConfig.speedFov) - this.currentFov) * frame;
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // 相机坡度跟随机身坡度，座舱视角里地平线随压坡一起倾斜。
    const previousRoll = this.appliedRoll;
    const nextRoll = previousRoll + (this.flight.bank - previousRoll) * frame;
    this.appliedRoll = applyCameraRoll(this.camera, previousRoll, nextRoll);

    this.updateView(dt);
  }

  // 绕世界 Y 轴转相机。PointerLockControls 的朝向用 YXZ 分解，
  // 坡度不会被这一步吃掉；这里顺手清掉 z 分量，交给 applyCameraRoll 统一管理。
  private yawCamera(radians: number): void {
    this.cameraEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.cameraEuler.y += radians;
    this.cameraEuler.z = 0;
    this.camera.quaternion.setFromEuler(this.cameraEuler);
    this.appliedRoll = 0;
  }

  // 物理位置始终是 playerPosition；相机只是它的观察者。
  // 第三人称弹簧跟随机身，并按速度做一点前瞻；第一人称回到玩家眼睛位置。
  private updateView(dt = 0): void {
    this.camera.getWorldDirection(this.forward);
    if (this.viewMode === 'third') {
      this.anchor.copy(this.playerPosition);
      this.anchor.x += this.velocity.x * playerConfig.view.lookAheadSeconds;
      this.anchor.z += this.velocity.z * playerConfig.view.lookAheadSeconds;
      thirdPersonCameraPosition(
        this.anchor,
        this.forward,
        {
          distance: playerConfig.view.thirdDistance,
          height: playerConfig.view.thirdHeight,
        },
        this.desiredCamera,
      );
      if (dt > 0) {
        this.camera.position.lerp(
          this.desiredCamera,
          dampFactor(dt, playerConfig.view.cameraFollowRate),
        );
      } else {
        this.camera.position.copy(this.desiredCamera);
      }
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

    // 机身姿态独立于镜头：航向来自相机水平朝向，俯仰沿实际航迹，
    // 坡度就是压坡输入本身。这样抬头看天时，滑翔机不会跟着镜头扎上去。
    if (dt > 0) {
      this.elapsed += dt;
      const frame = dampFactor(dt, 7);
      this.modelYaw += shortestAngleDelta(this.modelYaw, this.flightYaw) * frame;
      // 极轻微的气流摆动，长时间平飞时画面不会完全静止。
      const wobbleBank = Math.sin(this.elapsed * 1.6) * 0.012;
      const wobblePitch = Math.sin(this.elapsed * 1.1 + 0.7) * 0.008;
      // 俯仰沿实际航迹：热气流抬升或撞墙减速时，机身姿态也会跟着变。
      const pathPitch = Math.atan2(
        this.velocity.y,
        Math.max(Math.hypot(this.velocity.x, this.velocity.z), 0.001),
      );
      this.modelBank += (this.flight.bank + wobbleBank - this.modelBank) * frame;
      this.modelPitch += (pathPitch + wobblePitch - this.modelPitch) * frame;
    }

    this.modelEuler.set(this.modelPitch, this.modelYaw, this.modelBank, 'YXZ');

    const thirdPersonVisible = this.viewMode === 'third';
    this.glider.thirdPerson.visible = thirdPersonVisible;
    this.glider.firstPerson.visible = !thirdPersonVisible;
    this.glider.thirdPerson.position.copy(this.playerPosition);
    this.glider.thirdPerson.position.y += playerConfig.view.modelOffsetY;
    this.glider.thirdPerson.quaternion.setFromEuler(this.modelEuler);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.controls.disconnect();
  }
}
