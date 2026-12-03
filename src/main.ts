import { Engine } from './core/Engine';
import { GliderController } from './player/GliderController';
import { setupStartScreen } from './ui/startScreen';
import { World } from './world/World';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
const world = new World(engine.scene);
const spawn = world.spawnPoint();
const lookTarget = world.spawnLookTarget();
world.update(0.25, spawn);

const controller = new GliderController(
  engine.camera,
  engine.renderer.domElement,
  world,
  spawn,
  lookTarget,
);
engine.onUpdate((dt) => {
  controller.update(dt);
  world.update(dt, controller.position);
});

setupStartScreen(controller);
engine.start();
