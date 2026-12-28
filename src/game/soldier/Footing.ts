import { Object3D, Quaternion, Vector3 } from 'three';
import type { Ground } from '@lib/player/CharacterMotor';

const UP = new Vector3(0, 1, 0);
const STEEPEST = 0.75; // radians a foot will tilt
const LOWEST = 0.5; // metres his hips will drop

/** The turn from level to the slope of the ground, looking `reach` metres around a spot. */
export function slopeAt(ground: Ground, x: number, z: number, reach: number): Quaternion {
  const across = (ground.heightAt(x + reach, z) - ground.heightAt(x - reach, z)) / (2 * reach);
  const along = (ground.heightAt(x, z + reach) - ground.heightAt(x, z - reach)) / (2 * reach);
  const turn = new Quaternion().setFromUnitVectors(UP, new Vector3(-across, 1, -along).normalize());
  const angle = turn.angleTo(new Quaternion());
  return angle > STEEPEST ? new Quaternion().slerp(turn, STEEPEST / angle) : turn;
}

const at = (object: Object3D) => new Vector3().setFromMatrixPosition(object.matrixWorld);

/** Fits a man who was animated for level ground to the real ground. */
export class Footing {
  private readonly legs: readonly { thigh: Object3D; shin: Object3D; foot: Object3D; toe: Object3D }[];
  private readonly hips: Object3D;
  private drop = 0;

  /** `body` holds the skeleton and nothing animates it directly. `man` stands upright with his origin on the ground. */
  constructor(
    private readonly man: Object3D,
    private readonly body: Object3D,
    /** Called before a bone is turned, so that the turn can be taken back. */
    private readonly remember: (bone: Object3D) => void,
  ) {
    const bone = (name: string) => body.getObjectByName(name)!;
    this.legs = ['_l', '_r'].map((end) => ({
      thigh: bone(`thigh${end}`), shin: bone(`shin${end}`), foot: bone(`foot${end}`), toe: bone(`toe${end}`),
    }));
    this.hips = bone('hips');
  }

  /** Puts each foot on the ground below it. Call after the animation. */
  stand(ground: Ground, delta: number): void {
    const { man, body } = this;
    this.level();
    const base = man.position.y;
    const feet = this.legs.map((leg) => {
      const ankle = at(leg.foot);
      const middle = ankle.clone().add(at(leg.toe)).multiplyScalar(0.5);
      const rise = ground.heightAt(middle.x, middle.z) - base;
      const tilt = slopeAt(ground, middle.x, middle.z, 0.12);
      // The ankle keeps its height above the sole, which now lies along the slope.
      const under = new Vector3(middle.x, base, middle.z);
      const target = ankle.sub(under).applyQuaternion(tilt).add(under);
      target.y += rise;
      return { leg, rise, tilt, target };
    });
    // His hips come down until the lower foot can reach.
    const wanted = Math.max(Math.min(feet[0]!.rise, feet[1]!.rise, 0), -LOWEST);
    this.drop += (wanted - this.drop) * (1 - Math.exp(-14 * delta));
    body.position.y = this.drop / man.scale.y;
    man.updateMatrixWorld(true);
    for (const { leg, tilt, target } of feet) this.bend(leg, target, tilt);
  }

  /** Lays a fallen man along the slope. `settled` runs from 0, still on his feet, to 1. */
  lie(ground: Ground, settled: number): void {
    const { man, body } = this;
    this.level();
    const middle = at(this.hips).setY(man.position.y);
    const rise = ground.heightAt(middle.x, middle.z) - middle.y;
    const tilt = new Quaternion().slerp(slopeAt(ground, middle.x, middle.z, 0.7), settled);
    const back = man.quaternion.clone().invert();
    const place = man.position.clone().sub(middle).applyQuaternion(tilt).add(middle).sub(man.position);
    place.y += rise * settled + this.drop * (1 - settled);
    body.position.copy(place.applyQuaternion(back).divideScalar(man.scale.y));
    body.quaternion.copy(back).multiply(tilt).multiply(man.quaternion);
    man.updateMatrixWorld(true);
  }

  /** Forgets the slope. */
  reset(): void {
    this.drop = 0;
    this.level();
  }

  private level(): void {
    this.body.position.set(0, 0, 0);
    this.body.quaternion.identity();
    this.man.updateMatrixWorld(true);
  }

  private bend({ thigh, shin, foot }: { thigh: Object3D; shin: Object3D; foot: Object3D }, target: Vector3, tilt: Quaternion): void {
    const hip = at(thigh);
    const knee = at(shin);
    const ankle = at(foot);
    const sole = foot.getWorldQuaternion(new Quaternion()).premultiply(tilt);
    const upper = knee.distanceTo(hip);
    const lower = ankle.distanceTo(knee);
    const way = target.clone().sub(hip);
    const far = Math.min(Math.max(way.length(), Math.abs(upper - lower) + 0.02), (upper + lower) * 0.998);
    way.normalize();
    // The knee keeps pointing where it did, or forwards if the leg was straight.
    const forward = new Vector3(0, 0, 0.02).applyQuaternion(this.man.quaternion);
    const old = ankle.clone().sub(hip).normalize();
    const out = knee.clone().sub(hip);
    out.addScaledVector(old, -out.dot(old)).add(forward);
    out.addScaledVector(way, -out.dot(way)).normalize();
    const along = (upper ** 2 + far ** 2 - lower ** 2) / (2 * far);
    const newKnee = hip.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(upper ** 2 - along ** 2, 0)));
    const newAnkle = hip.clone().addScaledVector(way, far);

    this.point(thigh, knee.clone().sub(hip), newKnee.clone().sub(hip));
    this.point(shin, at(foot).sub(at(shin)), newAnkle.sub(newKnee));
    this.face(foot, sole);
  }

  /** Swings a bone in the world so that `from` becomes `to`. */
  private point(bone: Object3D, from: Vector3, to: Vector3): void {
    const turn = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
    this.face(bone, turn.multiply(bone.getWorldQuaternion(new Quaternion())));
  }

  private face(bone: Object3D, world: Quaternion): void {
    this.remember(bone);
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(world));
    bone.updateMatrixWorld(true);
  }
}
