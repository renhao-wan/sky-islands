import { Engine } from './core/Engine';
import { createIslandMesh } from './world/IslandChunk';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
const island = createIslandMesh();
engine.scene.add(island);

// Task 7 接入飞行控制、Task 8 接入开始界面后，这行会被移除
document.getElementById('start-screen')?.classList.add('hidden');

engine.camera.position.set(0, 110, 190);
engine.camera.lookAt(0, 10, 0);

engine.start();
