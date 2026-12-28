import { CylinderGeometry, InstancedMesh, MeshPhongMaterial, Object3D, Quaternion, Vector3 } from 'three';

export interface ShellCasesOptions {
  ground: { heightAt(x: number, z: number): number };
  /** Whether a case sinks in where it lands, as in snow, instead of bouncing. */
  isSoft?(x: number, z: number): boolean;
  most?: number;
}

interface Case {
  place: Vector3;
  velocity: Vector3;
  turn: Quaternion;
  axis: Vector3;
  spin: number;
  length: number;
  radius: number;
  lies: boolean;
}

const GRAVITY = 9.81;

/** Empty cartridge cases that fly out of a weapon, fall and stay. The oldest is used again when there are too many. */
export class ShellCases extends InstancedMesh<CylinderGeometry, MeshPhongMaterial> {
  private readonly cases: Case[] = [];
  private readonly pointer = new Object3D();
  private readonly most: number;
  private next = 0;

  constructor(private readonly options: ShellCasesOptions) {
    const most = options.most ?? 80;
    super(new CylinderGeometry(0.92, 1, 1, 8), new MeshPhongMaterial({ color: 0xb58f4c, specular: 0x8a7440, shininess: 40 }), most);
    this.most = most;
    this.count = 0;
    this.frustumCulled = false;
    this.castShadow = this.receiveShadow = true;
  }

  /** Length and radius in metres. `along` is the way the case points as it leaves. */
  throw(place: Vector3, velocity: Vector3, along: Vector3, length: number, radius: number): void {
    this.cases[this.next] = {
      place: place.clone(), velocity: velocity.clone(), turn: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along),
      axis: new Vector3().randomDirection(), spin: 14 + Math.random() * 16, length, radius, lies: false,
    };
    this.next = (this.next + 1) % this.most;
    this.count = this.cases.length;
    this.update(0);
  }

  update(delta: number): void {
    const { ground, isSoft } = this.options;
    const { pointer } = this;
    const turn = new Quaternion();
    let changed = delta === 0;
    this.cases.forEach((one, i) => {
      if (one.lies && delta > 0) return;
      changed = true;
      if (!one.lies) {
        one.velocity.y -= GRAVITY * delta;
        one.place.addScaledVector(one.velocity, delta);
        one.turn.premultiply(turn.setFromAxisAngle(one.axis, one.spin * delta));
        const floor = ground.heightAt(one.place.x, one.place.z) + one.radius;
        if (one.place.y < floor) {
          const soft = isSoft?.(one.place.x, one.place.z) ?? false;
          one.place.y = floor - (soft ? one.radius * 0.8 : 0);
          one.velocity.y *= -0.35;
          one.velocity.x *= 0.5;
          one.velocity.z *= 0.5;
          one.spin *= 0.6;
          if (soft || one.velocity.y < 0.35) {
            one.lies = true;
            // On its side, pointing wherever it happened to
            const along = new Vector3(0, 1, 0).applyQuaternion(one.turn).setY(soft ? 0.25 : 0);
            if (along.lengthSq() < 0.01) along.x = 1;
            one.turn.setFromUnitVectors(new Vector3(0, 1, 0), along.normalize());
          }
        }
      }
      pointer.position.copy(one.place);
      pointer.quaternion.copy(one.turn);
      pointer.scale.set(one.radius, one.length, one.radius);
      pointer.updateMatrix();
      this.setMatrixAt(i, pointer.matrix);
    });
    if (changed) this.instanceMatrix.needsUpdate = true;
  }

  override dispose(): this {
    super.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
    return this;
  }
}
