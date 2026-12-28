import GUI from 'lil-gui';
import { Color, DefaultLoadingManager, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '@lib/disposeObject';
import { FinalPicture } from '@lib/render/FinalPicture';
import { FrameMeter } from '@lib/render/FrameMeter';
import { SteadySpeed } from '@lib/render/SteadySpeed';
import { LoadingScreen } from '@lib/ui/LoadingScreen';
import { GAME_GRADE } from '../game/look';
import type { SceneContext, SceneDefinition, SceneInstance } from './defineScene';

const MAX_DELTA = 0.1; // avoid huge steps after the tab was in the background

interface Active {
  ctx: SceneContext;
  instance: SceneInstance;
  elapsed: number;
}

/** Hosts one demo scene at a time. Not meant to be reused in games. */
export class Playground {
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly picture = new FinalPicture(this.renderer, GAME_GRADE);
  private readonly meter = new FrameMeter(this.renderer);
  private readonly loading: LoadingScreen;
  private readonly readout = document.createElement('div');
  private readonly choices = { graded: true, speed: true, steady: true };
  private readonly steadiness = new SteadySpeed();
  private readAt = 0;
  private active?: Active;
  private loadId = 0;
  private lastTime = 0;

  constructor(private readonly container: HTMLElement) {
    this.sharpen(1);
    this.readout.className = 'readout';
    container.append(this.renderer.domElement, this.readout);
    this.loading = new LoadingScreen(container);
    DefaultLoadingManager.onProgress = (_, done, total) => this.loading.progress((done / total) * 0.8); // the rest is for preparing
    new ResizeObserver(() => this.resize()).observe(container);
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  async load(definition: SceneDefinition): Promise<void> {
    const id = ++this.loadId;
    this.unload();
    this.renderer.shadowMap.enabled = true;
    this.loading.show(`Loading ${definition.title}`);

    const scene = new Scene();
    scene.background = new Color(0x1b1e24);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(4, 3, 6);
    const controls = new OrbitControls(camera, this.renderer.domElement);
    controls.enableDamping = true;
    const gui = new GUI({ container: this.container, title: definition.title });
    const ctx: SceneContext = { scene, camera, renderer: this.renderer, controls, gui, picture: this.picture };

    let instance: SceneInstance;
    try {
      instance = (await definition.setup(ctx)) ?? {};
    } catch (error) {
      this.release(ctx);
      if (id === this.loadId) this.loading.fail(`${definition.title} could not be loaded`);
      throw error;
    }
    // Another scene was selected while this one was still loading.
    if (id !== this.loadId) {
      this.release(ctx, instance);
      return;
    }
    this.addChoices(ctx, definition);
    // Everything is prepared for the graphics card behind the loading screen, or the first seconds would stutter
    this.fit(ctx);
    instance.update?.(0, 0);
    await this.renderer.compileAsync(scene, camera);
    if (id !== this.loadId) {
      this.release(ctx, instance);
      return;
    }
    this.loading.progress(0.95);
    this.active = { ctx, instance, elapsed: 0 };
    this.picture.render(scene, camera);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (id !== this.loadId) return;
      this.loading.hide();
      this.sharpen(1);
    }));
  }

  /** 1 is every dot of the screen. */
  private sharpen(scale: number): void {
    this.steadiness.scale = scale;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * scale);
    this.meter.restart();
  }

  private addChoices({ gui, picture }: SceneContext, { neutral = false }: SceneDefinition): void {
    const { choices } = this;
    const { grade } = picture;
    const apply = () => {
      picture.enabled = choices.graded && !neutral;
      this.readout.hidden = !choices.speed;
    };
    apply();
    const folder = gui.addFolder('Picture and speed').close();
    folder.add(choices, 'speed').name('show speed').onChange(apply);
    folder.add(choices, 'steady').name('less sharp if slow').onChange(() => this.sharpen(1));
    if (neutral) return;
    folder.add(choices, 'graded').name('final picture').onChange(apply);
    folder.add(grade, 'colour', 0, 1.2);
    folder.add(grade, 'cold', 0, 1);
    folder.add(grade, 'contrast', 0, 1);
    folder.add(grade, 'bloom', 0, 1);
    folder.add(grade, 'grain', 0, 1);
    folder.add(picture, 'split', 0, 1).name('compare: untreated');
  }

  private unload(): void {
    if (!this.active) return;
    const { ctx, instance } = this.active;
    this.active = undefined;
    this.release(ctx, instance);
    this.renderer.clear();
  }

  private release(ctx: SceneContext, instance?: SceneInstance): void {
    instance?.dispose?.();
    ctx.controls.dispose();
    ctx.gui.destroy();
    disposeObject(ctx.scene);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height);
    if (!this.active) return;
    this.fit(this.active.ctx);
    this.picture.render(this.active.ctx.scene, this.active.ctx.camera);
  }

  private fit({ camera }: SceneContext): void {
    camera.aspect = this.container.clientWidth / Math.max(this.container.clientHeight, 1);
    camera.updateProjectionMatrix();
  }

  private frame(time: number): void {
    const delta = Math.min((time - this.lastTime) / 1000, MAX_DELTA);
    this.lastTime = time;
    if (!this.active) return;
    const { ctx, instance } = this.active;
    this.meter.begin();
    this.active.elapsed += delta;
    instance.update?.(delta, this.active.elapsed);
    // Scenes that drive the camera themselves set controls.enabled = false.
    if (ctx.controls.enabled) ctx.controls.update();
    this.picture.render(ctx.scene, ctx.camera);
    this.meter.end();
    if (this.choices.speed && time > this.readAt) {
      this.readAt = time + 500;
      const { width, height } = this.renderer.domElement;
      this.readout.textContent = `${this.meter}\n${width} x ${height}${this.steadiness.scale < 1 ? `, ${Math.round(this.steadiness.scale * 100)}% sharp` : ''}`;
    }
    const { between, graphics, canTimeGraphics } = this.meter;
    if (this.choices.steady && between.count >= 90 && this.steadiness.judge(between.share(0.5), canTimeGraphics ? graphics.mean : undefined)) this.sharpen(this.steadiness.scale);
  }
}
