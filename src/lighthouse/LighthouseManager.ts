import { Group, type Scene } from 'three';
import { lighthouseConfig } from '../config';
import { createLighthouseParticles, type LighthouseParticles } from '../render/lighthouseParticles';
import { createLighthouseGame, type LighthouseGame } from './gameState';
import { createLighthouseVisual, type LighthouseVisual } from './lighthouseGeometry';
import type { LighthouseSite } from './placement';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LighthouseManagerHooks {
  onIgnite(index: number): void;
  onComplete(): void;
  setCloudDissolve(radius: number): void;
}

export interface LighthouseManager {
  readonly game: LighthouseGame;
  update(dt: number, playerPosition: Vec3): void;
  dispose(): void;
}

export function createLighthouseManager(
  scene: Scene,
  sites: LighthouseSite[],
  hooks: LighthouseManagerHooks,
): LighthouseManager {
  const root = new Group();
  scene.add(root);

  const visuals: LighthouseVisual[] = [];
  const particles: LighthouseParticles[] = [];
  const litProgress: number[] = [];

  for (let i = 0; i < sites.length; i++) {
    const visual = createLighthouseVisual();
    visual.group.position.set(sites[i].position.x, sites[i].position.y, sites[i].position.z);
    root.add(visual.group);

    const effect = createLighthouseParticles(lighthouseConfig.particleCount, 1000 + i);
    effect.points.position.set(sites[i].position.x, sites[i].position.y + 16, sites[i].position.z);
    root.add(effect.points);

    visuals.push(visual);
    particles.push(effect);
    litProgress.push(0);
  }

  const game = createLighthouseGame(sites);
  let time = 0;
  let completionElapsed = -1;
  let completionStarted = false;
  let visible = true;
  let disposed = false;

  return {
    game,
    update(dt: number, playerPosition: Vec3): void {
      time += dt;

      const { ignited, completed } = game.update(playerPosition, dt);
      if (ignited) {
        const index = sites.indexOf(ignited);
        if (index >= 0) {
          particles[index].ignite(time);
          hooks.onIgnite(index);
        }
      }

      for (let i = 0; i < visuals.length; i++) {
        const target = game.isLit(i) ? 1 : 0;
        if (litProgress[i] < target) {
          litProgress[i] = Math.min(
            1,
            litProgress[i] + dt / lighthouseConfig.litFadeSeconds,
          );
        }
        visuals[i].setLit(litProgress[i]);
        particles[i].update(time);
      }

      if (completed && !completionStarted) {
        completionStarted = true;
        completionElapsed = 0;
        hooks.onComplete();
        for (const effect of particles) {
          effect.setLoop(true);
        }
      }

      if (completionStarted) {
        completionElapsed = Math.min(
          lighthouseConfig.completionSeconds,
          completionElapsed + dt,
        );
        const ratio = completionElapsed / lighthouseConfig.completionSeconds;
        for (const visual of visuals) {
          visual.setCompletion(ratio);
        }
        hooks.setCloudDissolve(ratio * lighthouseConfig.cloudDissolveRadius);
      }

      const near = sites.some(
        (site) =>
          Math.hypot(
            site.position.x - playerPosition.x,
            site.position.z - playerPosition.z,
          ) < lighthouseConfig.visibleRange,
      );
      if (near !== visible) {
        visible = near;
        root.visible = near;
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const visual of visuals) {
        visual.dispose();
      }
      for (const effect of particles) {
        effect.dispose();
      }
      root.removeFromParent();
    },
  };
}
