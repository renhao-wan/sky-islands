import { createAudio } from './audio/audio';
import { loadNatureAssets } from './assets/nature';
import { checkpointConfig, thermalConfig } from './config';
import { Engine } from './core/Engine';
import { createLighthouseManager } from './lighthouse/LighthouseManager';
import { pickLighthouseSites } from './lighthouse/placement';
import { GliderController } from './player/GliderController';
import { createCheckpointRings } from './render/checkpointRings';
import { createFlashLayer, createWeatherFx } from './render/weatherFx';
import { createThermalVisuals } from './render/thermals';
import { createWeatherVisuals } from './render/weatherVisuals';
import { createHud } from './ui/hud';
import { setupStartScreen, shouldShowOnUnlock } from './ui/startScreen';
import { createGliderModel } from './player/gliderModel';
import { buildCheckpointRoute } from './world/checkpoints';
import { createThermals, thermalLiftAt } from './world/thermals';
import { createWeather, type WeatherSample } from './world/weather';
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

const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
const sites = pickLighthouseSites(seed, spawn);

const weather = createWeather(seed, spawn);
// 复用同一个位置与采样对象，避免每帧为天气采样分配临时对象。
const weatherPosition = { x: 0, y: 0, z: 0 };
const weatherSampleTarget = weather.sample(spawn, 0);
const sampleWeather = (x: number, y: number, z: number, time: number) => {
  weatherPosition.x = x;
  weatherPosition.y = y;
  weatherPosition.z = z;
  return weather.sample(weatherPosition, time, weatherSampleTarget);
};

// 每座目标岛上方一根热气流柱；相邻灯塔之间架起飞环，串成一条环形航线。
const thermals = createThermals(sites, thermalConfig);
const thermalVisuals = createThermalVisuals(engine.scene, thermals);
const checkpoints = createCheckpointRings(
  engine.scene,
  buildCheckpointRoute(sites, checkpointConfig),
);

const controller = new GliderController(
  engine.camera,
  engine.renderer.domElement,
  world,
  spawn,
  lookTarget,
  glider,
  (x, y, z) => thermalLiftAt(thermals, x, y, z, thermalConfig),
  sampleWeather,
);

// 通关面板是否仍打开：关闭后再次解锁指针时，需要开始遮罩作为重新锁定入口。
let completionPanelOpen = false;
const hud = createHud(document.body, {
  onResume: () => {
    completionPanelOpen = false;
    controller.lock();
  },
});
const audio = createAudio();
const weatherVisuals = createWeatherVisuals(engine.scene, weather.zones);
const weatherFx = createWeatherFx(engine.scene, {
  onLightning: (delay) => audio.playThunder(delay),
});
const flashLayer = createFlashLayer(document.body);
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
hud.setRings(0, checkpoints.total);

function weatherLabel(sample: WeatherSample): string {
  if (sample.hurricane > 0.15) {
    return '飓风';
  }
  if (sample.precipitation === 'snow') {
    return '雪';
  }
  if (sample.kind === 'fog') {
    return '雾';
  }
  if (sample.precipitation === 'rain') {
    return '雨';
  }
  return '晴';
}

function windDegrees(sample: WeatherSample): number {
  // 0 = 北，90 = 东；风的去向。
  return (Math.atan2(sample.windX, -sample.windZ) * 180) / Math.PI;
}

let elapsed = 0;
engine.onUpdate((dt) => {
  elapsed += dt;
  controller.update(dt);
  const weatherSample = controller.weather;
  if (weatherSample) {
    weatherVisuals.update(weatherSample, engine.camera.position, elapsed);
    flashLayer.set(weatherFx.update(weatherSample, dt));
    hud.setWeather(
      weatherLabel(weatherSample),
      windDegrees(weatherSample),
      weatherSample.windSpeed,
    );
    audio.setWeather(
      weatherSample.precipitation === 'rain'
        ? weatherSample.precipitationIntensity
        : 0,
    );
  }
  world.update(dt, controller.position);
  manager.update(dt, controller.position);
  const newlyPassed = checkpoints.update(dt, controller.position);
  if (newlyPassed > 0) {
    controller.boost(4 * newlyPassed);
  }
  thermalVisuals.update(elapsed);
  hud.setProgress(manager.game.litCount, manager.game.total);
  hud.setRings(checkpoints.passed, checkpoints.total);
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

// 开发态调试句柄：自动化截图时浏览器可能拿不到 Pointer Lock，
// 用它直接驱动控制器做飞行验证；生产构建不会包含这段。
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__skyIslands = {
    engine,
    world,
    controller,
    manager,
    thermals,
    checkpoints,
    weather,
    weatherVisuals,
    weatherFx,
  };
}

engine.start();
