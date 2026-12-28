import { Group, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { scorchSheet } from './sheets';

const CELLS = 10;

/** Burnt and churned patches on the ground, that follow its shape. The oldest goes when there are too many. */
export class ScorchMarks extends Group {
  private readonly material = new MeshLambertMaterial({
    map: scorchSheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });
  private next = 0;

  constructor(private readonly ground: { heightAt(x: number, z: number): number }, most = 10) {
    super();
    for (let i = 0; i < most; i++) {
      const mark = new Mesh(new PlaneGeometry(1, 1, CELLS, CELLS).rotateX(-Math.PI / 2), this.material);
      mark.visible = false;
      mark.receiveShadow = true;
      mark.renderOrder = 1;
      this.add(mark);
    }
  }

  /** `width` in metres. */
  mark(x: number, z: number, width: number): void {
    const mark = this.children[this.next] as Mesh<PlaneGeometry>;
    this.next = (this.next + 1) % this.children.length;
    const place = mark.geometry.attributes.position!;
    const turn = Math.random() * Math.PI * 2;
    const [cos, sin] = [Math.cos(turn) * width, Math.sin(turn) * width];
    const middle = this.ground.heightAt(x, z);
    for (let row = 0, i = 0; row <= CELLS; row++) {
      for (let column = 0; column <= CELLS; column++, i++) {
        const [u, v] = [column / CELLS - 0.5, row / CELLS - 0.5];
        const [dx, dz] = [u * cos - v * sin, u * sin + v * cos];
        place.setXYZ(i, dx, this.ground.heightAt(x + dx, z + dz) - middle + 0.008, dz);
      }
    }
    place.needsUpdate = true;
    mark.geometry.computeBoundingSphere();
    mark.position.set(x, middle, z);
    mark.visible = true;
  }

  wipe(): void {
    for (const mark of this.children) mark.visible = false;
  }

  dispose(): void {
    for (const mark of this.children) (mark as Mesh).geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
