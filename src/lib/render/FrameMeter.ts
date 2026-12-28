import type { WebGLRenderer } from 'three';

/** The last so many values, and what is usual and what is slow among them. */
export class Recent {
  private readonly values: number[] = [];
  private next = 0;

  constructor(private readonly most: number) {}

  add(value: number): void {
    this.values[this.next] = value;
    this.next = (this.next + 1) % this.most;
  }

  get count(): number {
    return this.values.length;
  }

  clear(): void {
    this.values.length = this.next = 0;
  }

  get mean(): number {
    return this.values.length === 0 ? 0 : this.values.reduce((sum, value) => sum + value, 0) / this.values.length;
  }

  /** The value that this share of them stays under, 0 to 1. */
  share(part: number): number {
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.min(Math.floor(sorted.length * part), sorted.length - 1)] ?? 0;
  }
}

// EXT_disjoint_timer_query_webgl2, which TypeScript doesn't know
interface TimerExtension { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

/** What a frame costs: time on the processor and the graphics card, and how much is drawn. Call `begin` and `end` around it. */
export class FrameMeter {
  /** Milliseconds between frames, and what the processor and the graphics card spent on each. */
  readonly between = new Recent(240);
  readonly processor = new Recent(120);
  readonly graphics = new Recent(120);
  draws = 0;
  triangles = 0;
  /** Not every browser lets us measure the graphics card. */
  readonly canTimeGraphics: boolean;
  private readonly gl: WebGL2RenderingContext;
  private readonly timer: TimerExtension | null;
  private readonly waiting: WebGLQuery[] = [];
  private query: WebGLQuery | null = null;
  private started = 0;
  private last = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    renderer.info.autoReset = false; // a frame may take more than one render
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
    this.canTimeGraphics = this.timer !== null;
  }

  begin(): void {
    const { gl, timer, waiting } = this;
    this.started = performance.now();
    if (this.last > 0) this.between.add(this.started - this.last);
    this.last = this.started;
    this.renderer.info.reset();
    if (!timer) return;
    // Answers come a few frames late
    while (waiting.length > 0 && gl.getQueryParameter(waiting[0]!, gl.QUERY_RESULT_AVAILABLE)) {
      const query = waiting.shift()!;
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.graphics.add((gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6);
      gl.deleteQuery(query);
    }
    if (waiting.length < 6) {
      this.query = gl.createQuery();
      if (this.query) gl.beginQuery(timer.TIME_ELAPSED_EXT, this.query);
    }
  }

  end(): void {
    if (this.query && this.timer) {
      this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      this.waiting.push(this.query);
      this.query = null;
    }
    this.processor.add(performance.now() - this.started);
    this.draws = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
  }

  /** Forgets what was measured, such as after loading. */
  restart(): void {
    this.last = 0;
    for (const recent of [this.between, this.processor, this.graphics]) recent.clear();
  }

  toString(): string {
    const ms = (value: number) => value.toFixed(1);
    const { memory } = this.renderer.info;
    return `${Math.round(1000 / Math.max(this.between.mean, 0.001))} fps · slowest 1%: ${ms(this.between.share(0.99))} ms\n`
      + `graphics ${this.canTimeGraphics ? `${ms(this.graphics.mean)} ms` : '?'} · code ${ms(this.processor.mean)} ms, of 16.7\n`
      + `${this.draws} draws · ${(this.triangles / 1000).toFixed(0)}k triangles · ${memory.textures} textures`;
  }

  dispose(): void {
    for (const query of this.waiting) this.gl.deleteQuery(query);
  }
}
