/** Covers its container while something loads. Style it with the classes `loading` and `loading-bar`. */
export class LoadingScreen {
  private readonly root = document.createElement('div');
  private readonly label = document.createElement('p');
  private readonly fill = document.createElement('i');
  private furthest = 0;

  constructor(container: HTMLElement) {
    this.root.className = 'loading';
    this.root.hidden = true;
    const bar = document.createElement('div');
    bar.className = 'loading-bar';
    bar.append(this.fill);
    this.root.append(this.label, bar);
    this.root.setAttribute('role', 'status');
    container.append(this.root);
  }

  show(text: string): void {
    this.label.textContent = text;
    this.furthest = 0;
    this.fill.style.width = '0';
    this.root.hidden = false;
  }

  /** 0 to 1. The bar never goes back, though files found late make the share go down. */
  progress(share: number): void {
    this.furthest = Math.max(this.furthest, Math.min(share, 1));
    this.fill.style.width = `${this.furthest * 100}%`;
  }

  fail(text: string): void {
    this.label.textContent = text;
  }

  hide(): void {
    this.root.hidden = true;
  }

  dispose(): void {
    this.root.remove();
  }
}
