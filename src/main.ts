import { createAudio } from './audio/audio';
import { loadNatureAssets } from './assets/nature';
import { Engine } from './core/Engine';
import { createLighthouseManager } from './lighthouse/LighthouseManager';
import { pickLighthouseSites } from './lighthouse/placement';
import { GliderController } from './player/GliderController';
import { createHud } from './ui/hud';
import { setupStartScreen, shouldShowOnUnlock } from './ui/startScreen';
import { createGliderModel } from './player/gliderModel';
import { World } from './world/World';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
// 先加载树木/岩石的 glTF 资产，散布组创建时同步取用；失败会退回程序化几何。
const assets = await loadNatureAssets();
const world = new World(engine.scene, assets);
const spawn = world.spawnPoint();
const lookTarget = world.spawnLookTarget();
world.update(0.25, spawn);

const glider = createGliderModel();
engine.scene.add(glider.thirdPerson);
engine.scene.add(engine.camera);
engine.camera.add(glider.firstPerson);

const controller = new GliderController(
  engine.camera,
  engine.renderer.domElement,
  world,
  spawn,
  lookTarget,
  glider,
);

const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
const sites = pickLighthouseSites(seed, spawn);
// 通关面板是否仍打开：关闭后再次解锁指针时，需要开始遮罩作为重新锁定入口。
let completionPanelOpen = false;
const hud = createHud(document.body, {
  onResume: () => {
    completionPanelOpen = false;
    controller.lock();
  },
});
const audio = createAudio();
// 与开始点击同一手势解锁音频；unlock 幂等，onStart 中的调用作为兜底。
document.getElementById('start-screen')?.addEventListener('click', () => audio.unlock());
const manager = createLighthouseManager(engine.scene, sites, {
  onIgnite: () => audio.playIgnite(),
  onComplete: () => {
    completionPanelOpen = true;
    audio.playCompletion();
    hud.showCompletion(manager.game.elapsed);
    // 通关后释放鼠标，玩家才能点击「再来一局」。
    if (document.exitPointerLock) {
      document.exitPointerLock();
    }
  },
  setCloudDissolve: (radius) => engine.setCloudDissolve(radius),
});
hud.setProgress(0, manager.game.total);

engine.onUpdate((dt) => {
  controller.update(dt);
  world.update(dt, controller.position);
  manager.update(dt, controller.position);
  hud.setProgress(manager.game.litCount, manager.game.total);
  audio.setSpeed(controller.controls.isLocked ? controller.speed : 0);
});

setupStartScreen(
  controller,
  () => {
    manager.game.start();
    audio.unlock();
  },
  () => shouldShowOnUnlock(manager.game.phase, completionPanelOpen),
);

engine.start();
