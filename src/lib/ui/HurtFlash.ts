const FADES = 1.6; // per second

/** Red around the edges of the picture when hurt. It fades, but `lasting` stays. */
export class HurtFlash {
  /** 0 to 1. */
  lasting = 0;
  private readonly root = document.createElement('div');
  private strength = 0;

  constructor(canvas: HTMLCanvasElement) {
    Object.assign(this.root.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0',
      background: 'radial-gradient(ellipse at center, transparent 45%, rgb(110 8 4 / 0.85) 105%)',
    });
    canvas.after(this.root);
  }

  hit(): void {
    this.strength = 1;
  }

  clear(): void {
    this.strength = this.lasting = 0;
  }

  update(delta: number): void {
    this.strength = Math.max(this.strength - FADES * delta, 0);
    this.root.style.opacity = String(Math.max(this.strength, this.lasting));
  }

  dispose(): void {
    this.root.remove();
  }
}
