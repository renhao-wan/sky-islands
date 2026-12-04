import { Euler, Vector3, type PerspectiveCamera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig } from '../config';
import type { World } from '../world/World';
import type { WeatherSample } from '../world/weather';
import { applyVerticalWrap } from './verticalWrap';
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
import { applyCameraRoll, dampFactor, rotateCameraYaw, speedFov } from './speed';
import { applyWeatherToVelocity, turbulenceOffset } from './weatherEffects';
import {
  clampCameraToGround,
  nextViewMode,
  thirdPersonCameraOffset,
  thirdPersonPitchOffset,
  type ViewMode,
} from './viewMode';

const flightConfig = playerConfig.flight;

/** 第三人称机位：距离与抬高量。抬高后视线同步下压，机身仍在画面中央。 */
const viewOffset = {
  distance: playerConfig.view.thirdDistance,
  height: playerConfig.view.thirdHeight,
};

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: PerspectiveCamera;
  private readonly world: World;
  private readonly glider: GliderModel;
  private readonly playerPosition = new Vector3();
  private readonly keys = new Set<string>();
  /** 当前速度（含风与下沉）；天气粒子用它把雨丝按玩家速度拉长。 */
  readonly velocity = new Vector3();
  private readonly heading = new Vector3();
  private readonly desiredCamera = new Vector3();
  /** 对「相机相对机身的偏移」做弹簧平滑，机身才能固定在画面正中。 */
  private readonly cameraOffset = new Vector3();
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
  /** 第三人称当前叠加在视线上的俯角，切换视角时要原样扣回来。 */
  private appliedPitchOffset = 0;
  /** 最近一次天气采样；main 用它驱动 HUD、粒子和音效。 */
  private currentWeather: WeatherSample | null = null;
  /** 本帧气流颠簸，叠加在机身姿态与相机坡度上。 */
  private readonly turbulence = { pitch: 0, bank: 0 };
  /** 本帧是否发生了纵向循环，main 用它驱动全屏云雾过渡。 */
  private wrappedThisFrame = false;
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
    /** 天气采样，返回 null 表示当前没有天气数据。 */
    private readonly sampleWeather?: (
      x: number,
      y: number,
      z: number,
      time: number,
    ) => WeatherSample | null,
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
    // 第一人称不该带着第三人称的俯视补偿，切过去时把视线还原。
    if (this.viewMode === 'first') {
      this.shiftCameraPitch(-this.appliedPitchOffset);
      this.appliedPitchOffset = 0;
    }
    this.updateView();
  }

  get weather(): WeatherSample | null {
    return this.currentWeather;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** 本帧是否刚发生纵向循环（从云层下方回到高空）。 */
  get wrapped(): boolean {
    return this.wrappedThisFrame;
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
    this.wrappedThisFrame = false;
    this.currentWeather =
      this.sampleWeather?.(
        this.position.x,
        this.position.y,
        this.position.z,
        this.elapsed,
      ) ?? null;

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

    if (this.currentWeather) {
      applyWeatherToVelocity(this.velocity, this.currentWeather);
    }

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

    this.wrappedThisFrame = applyVerticalWrap(this.position);

    const frame = dampFactor(dt, 6);
    const speed = this.speed;
    this.currentFov +=
      (speedFov(speed, playerConfig.speedFov) - this.currentFov) * frame;
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const turbulence = turbulenceOffset(
      this.elapsed,
      this.currentWeather?.turbulence ?? 0,
    );
    this.turbulence.pitch = turbulence.pitch;
    this.turbulence.bank = turbulence.bank;

    // 相机坡度跟随机身坡度，座舱视角里地平线随压坡一起倾斜。
    // 目标只取机身坡度的一部分：完全跟随会让机身相对画面变平，看不到压坡。
    const targetRoll =
      this.flight.bank * playerConfig.view.cameraRollScale +
      this.turbulence.bank;
    const previousRoll = this.appliedRoll;
    const nextRoll =
      previousRoll + (targetRoll - previousRoll) * frame;
    this.appliedRoll = applyCameraRoll(this.camera, previousRoll, nextRoll);

    this.updateView(dt);
  }

  // 绕世界 Y 轴转相机。PointerLockControls 的朝向用 YXZ 分解，
  // 坡度不会被这一步吃掉；roll 的平滑状态原样保留，交给 applyCameraRoll 统一管理。
  private yawCamera(radians: number): void {
    rotateCameraYaw(this.camera, radians);
  }

  /** 在相机当前俯仰上叠加一个角度，用于切换视角时还原/补上俯视补偿。 */
  private shiftCameraPitch(delta: number): void {
    if (delta === 0) return;
    this.cameraEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.cameraEuler.x += delta;
    this.camera.quaternion.setFromEuler(this.cameraEuler);
  }

  /**
   * 第三人称把视线下压一个俯角：相机抬高后视线正好穿过机身，
   * 机身留在画面中央，同时看到的是机翼上表面而不是翼底。
   * 先扣掉上一帧叠加的俯角得到玩家自己的俯仰，限制后再叠加新的俯角，
   * 鼠标转视角的增量因此不会丢失，也不会逐帧累积下沉。
   */
  private applyThirdPersonPitch(): void {
    const offset = thirdPersonPitchOffset(viewOffset);
    this.cameraEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.cameraEuler.x -= this.appliedPitchOffset;
    const limit = Math.PI / 2 - 0.1;
    this.cameraEuler.x =
      Math.max(-limit, Math.min(limit, this.cameraEuler.x)) + offset;
    this.camera.quaternion.setFromEuler(this.cameraEuler);
    this.appliedPitchOffset = offset;
  }

  // 物理位置始终是 playerPosition；相机只是它的观察者。
  // 第三人称对「相对机身的偏移」做平滑，机身因此固定在画面正中；
  // 第一人称回到玩家眼睛位置。
  private updateView(dt = 0): void {
    if (this.viewMode === 'third') {
      // 先压视线再算机位：机身仍落在画面正中，相机则在机翼上方。
      this.applyThirdPersonPitch();
      const desiredOffset = thirdPersonCameraOffset(
        this.camera.quaternion,
        viewOffset.distance,
        this.desiredCamera,
      );
      if (dt > 0) {
        this.cameraOffset.lerp(
          desiredOffset,
          dampFactor(dt, playerConfig.view.cameraFollowRate),
        );
      } else {
        this.cameraOffset.copy(desiredOffset);
      }
      this.camera.position.copy(this.playerPosition).add(this.cameraOffset);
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
      // 地形把相机推近后记录实际偏移，下一帧不会又弹回去钻地。
      this.cameraOffset.copy(this.camera.position).sub(this.playerPosition);
    } else {
      this.camera.position.copy(this.playerPosition);
    }

    // 机身姿态独立于镜头：航向来自相机水平朝向，俯仰沿实际航迹，
    // 坡度就是压坡输入本身。这样抬头看天时，滑翔机不会跟着镜头扎上去。
    if (dt > 0) {
      this.elapsed += dt;
      // 航向跟随稍快，姿态跟随更柔和：机身压坡、抬头都比镜头慢半拍，
      // 有悬挂滑翔翼被气流拖着走的惯性感。
      const yawFrame = dampFactor(dt, 6);
      const frame = dampFactor(dt, 4.5);
      const previousPitch = this.modelPitch;
      this.modelYaw += shortestAngleDelta(this.modelYaw, this.flightYaw) * yawFrame;
      // 极轻微的气流摆动，长时间平飞时画面不会完全静止。
      const wobbleBank = Math.sin(this.elapsed * 1.6) * 0.012;
      const wobblePitch = Math.sin(this.elapsed * 1.1 + 0.7) * 0.008;
      // 俯仰沿实际航迹：热气流抬升或撞墙减速时，机身姿态也会跟着变。
      const pathPitch = Math.atan2(
        this.velocity.y,
        Math.max(Math.hypot(this.velocity.x, this.velocity.z), 0.001),
      );
      this.modelBank +=
        (this.flight.bank + wobbleBank + this.turbulence.bank - this.modelBank) * frame;
      this.modelPitch +=
        (pathPitch + wobblePitch + this.turbulence.pitch - this.modelPitch) * frame;

      // 翼面弯折与飞行员摆动由模型自己平滑，这里只提供本帧飞行状态。
      this.glider.update(dt, {
        speed: this.speed,
        bank: this.modelBank,
        pitchRate: (this.modelPitch - previousPitch) / dt,
      });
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
