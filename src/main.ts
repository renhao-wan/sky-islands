import { Engine } from './core/Engine';
import { GliderController } from './player/GliderController';
import { createIslandMesh } from './world/IslandChunk';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
engine.scene.add(createIslandMesh());

const controller = new GliderController(engine.camera, engine.renderer.domElement);
engine.onUpdate((dt) => controller.update(dt));

engine.start();

// Task 8 会替换为 setupStartScreen
const startScreen = document.getElementById('start-screen');
startScreen?.addEventListener('click', () => controller.lock());
controller.controls.addEventListener('lock', () => startScreen?.classList.add('hidden'));
