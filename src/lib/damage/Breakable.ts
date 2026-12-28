import { Box3, Group, Mesh, Quaternion, Vector3, type Object3D } from 'three';

export interface BreakableParts {
  intact: Object3D;
  /** What stays behind. */
  broken?: Object3D;
  /** What flies off, each with its origin in its own middle. */
  pieces: readonly Object3D[];
}

export interface BreakableOptions {
  ground: { heightAt(x: number, z: number): number };
  /** Walls that the pieces can't pass, in world space. */
  room?: Box3;
}

interface Piece {
  object: Object3D;
  home: Vector3;
  homeTurn: Quaternion;
  velocity: Vector3;
  axis: Vector3;
  spin: number;
  /** Half its thickness, and half its width. */
  thin: number;
  half: number;
  lies: boolean;
}

const GRAVITY = 9.81;

/**
 * Something that can be blown up: the whole is swapped for a broken one and loose pieces that fly, bounce and
 * stay. Not a simulation: pieces don't touch each other. Put it upright and unscaled in the scene.
 */
export class Breakable extends Group {
  private readonly pieces: Piece[];
  private readonly inside: Box3 | undefined;
  private flying = false;

  constructor(private readonly parts: BreakableParts, private readonly options: BreakableOptions) {
    super();
    this.inside = options.room;
    if (parts.broken) this.add(parts.broken);
    this.add(parts.intact, ...parts.pieces);
    this.pieces = parts.pieces.map((object) => {
      const size = new Box3().setFromObject(object).getSize(new Vector3()).toArray().sort((a, b) => a - b);
      return {
        object, home: object.position.clone(), homeTurn: object.quaternion.clone(), velocity: new Vector3(), axis: new Vector3(), spin: 0,
        thin: Math.max(size[0]! / 2, 0.004), half: size[1]! / 2, lies: true,
      };
    });
    this.traverse((object) => {
      if (object instanceof Mesh) object.castShadow = object.receiveShadow = !object.material.transparent;
    });
    this.mend();
  }

  /** From a model with parts called "intact", "broken" and "piece-1" and so on. The model is taken apart. */
  static fromModel(model: Object3D, options: BreakableOptions): Breakable {
    const pieces = model.children.filter((child) => child.name.startsWith('piece'));
    const intact = model.getObjectByName('intact');
    if (!intact || pieces.length === 0) throw new Error('A breakable model needs an intact part and pieces');
    return new Breakable({ intact, broken: model.getObjectByName('broken'), pieces }, options);
  }

  get whole(): boolean {
    return this.parts.intact.visible;
  }

  /** `from` is where the blast was, in world space, and `speed` how fast a piece 1 m from it goes. */
  break(from: Vector3, speed: number): void {
    if (!this.whole) return;
    this.show(false);
    this.flying = true;
    const turnBack = this.getWorldQuaternion(new Quaternion()).invert();
    for (const piece of this.pieces) {
      const away = this.localToWorld(piece.home.clone()).sub(from);
      const distance = Math.max(away.length(), 0.3);
      const thrown = (speed / Math.max(distance, 0.6)) * (0.55 + Math.random() * 0.7);
      piece.velocity.copy(away.divideScalar(distance)).multiplyScalar(thrown).add(new Vector3().randomDirection().multiplyScalar(thrown * 0.3));
      piece.velocity.y += thrown * 0.3;
      piece.velocity.applyQuaternion(turnBack);
      piece.axis.randomDirection();
      piece.spin = 3 + Math.random() * thrown * 1.6;
      piece.lies = false;
    }
  }

  mend(): void {
    this.flying = false;
    this.show(true);
    for (const { object, home, homeTurn } of this.pieces) {
      object.position.copy(home);
      object.quaternion.copy(homeTurn);
    }
  }

  update(delta: number): void {
    if (!this.flying) return;
    this.flying = false;
    const turn = new Quaternion();
    const place = new Vector3();
    // Small steps, or a fast piece would pass through a wall
    const steps = Math.min(Math.ceil(delta / 0.017), 6);
    const step = Math.min(delta, 0.1) / steps;
    for (const piece of this.pieces) {
      for (let i = 0; i < steps && !piece.lies; i++) {
        const { object, velocity } = piece;
        velocity.y -= GRAVITY * step;
        velocity.multiplyScalar(1 - 0.25 * step);
        object.position.addScaledVector(velocity, step);
        object.quaternion.premultiply(turn.setFromAxisAngle(piece.axis, piece.spin * step));
        this.localToWorld(place.copy(object.position));
        this.bounceOffWalls(piece, place);
        const floor = this.options.ground.heightAt(place.x, place.z) + piece.thin - this.getWorldPosition(turnless).y;
        if (object.position.y > floor + (velocity.length() > 1.5 ? piece.half * 0.4 : 0)) continue;
        object.position.y = Math.max(object.position.y, floor);
        velocity.set(velocity.x * 0.55, Math.abs(velocity.y) * 0.3, velocity.z * 0.55);
        piece.spin *= 0.55;
        if (velocity.y < 0.5) this.lay(piece, floor);
      }
      if (!piece.lies) this.flying = true;
    }
  }

  private bounceOffWalls({ object, velocity }: Piece, place: Vector3): void {
    if (!this.inside || this.inside.containsPoint(place)) return;
    const { min, max } = this.inside;
    const back = place.clone().clamp(min, max);
    const push = back.clone().sub(place).normalize();
    const turn = this.getWorldQuaternion(new Quaternion());
    velocity.applyQuaternion(turn);
    const into = velocity.dot(push);
    if (into < 0) velocity.addScaledVector(push, -1.35 * into);
    velocity.applyQuaternion(turn.invert());
    object.position.copy(this.worldToLocal(back));
  }

  /** Lays it flat, on its thinnest side. */
  private lay(piece: Piece, floor: number): void {
    const { object } = piece;
    piece.lies = true;
    const size = new Vector3();
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.computeBoundingBox();
      size.max(part.geometry.boundingBox!.getSize(new Vector3()));
    });
    const thinnest = size.x <= size.y && size.x <= size.z ? new Vector3(1, 0, 0) : size.y <= size.z ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    const now = thinnest.applyQuaternion(object.quaternion);
    object.quaternion.premultiply(new Quaternion().setFromUnitVectors(now, new Vector3(0, now.y < 0 ? -1 : 1, 0)));
    object.position.y = floor;
  }

  private show(whole: boolean): void {
    this.parts.intact.visible = whole;
    if (this.parts.broken) this.parts.broken.visible = !whole;
    for (const piece of this.parts.pieces) piece.visible = !whole;
  }
}

const turnless = new Vector3();
