import {
  AnimationMixer, Color, Group, MathUtils, Matrix4, Mesh, Object3D, SkinnedMesh, Quaternion, Vector3, type AnimationAction, type AnimationClip,
  type MeshStandardMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { disposeObject } from '@lib/disposeObject';
import type { SentryState } from '@lib/stealth/Sentry';
import { modelStats } from '@lib/models/modelStats';
import type { Ground } from '@lib/player/CharacterMotor';
import { Footing, slopeAt } from './Footing';
import { chooseFall, mixMoves, stepRate, type Fall, type Hold, type Move } from './moves';
import { AVERAGE_LOOK, BUILDS, FACE_TRAITS, HEIGHTS, type SoldierLook } from './SoldierLook';

const PALE = new Color(1.16, 1.13, 1.13);
const AVERAGE = new Color(1, 1, 1);
const WEATHERED = new Color(0.74, 0.64, 0.55);

const BLINK = 0.22; // seconds
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
/** The middle of the rifle on his back, in metres. */
const BACK = new Vector3(-0.02, 1.22, -0.17);
/** Where the slung rifle rests on his shoulder and on his hip, seen from its grip. */
const UPPER_REST = new Vector3(0, 0, 0.45);
/** The front of his neck, in metres. */
const THROAT = new Vector3(0, 1.49, 0.045);
/** Seconds into a fall at which a man who was held by the throat joins it. */
const SAGGED = 0.35;
const MUZZLE = new Vector3(0, 0.052, 0.81);
const LOWER_REST = new Vector3(0, 0, -0.1);
/** How far into taking the rifle off his back it leaves the strap: 0 to 1. */
const OFF_BACK = 0.3;
/** Height of the rifle's grip when it lies on its side. */
const LYING = 0.03;
/** Meshes that follow his build fully. */
const BODY = new Set(['coat', 'gear', 'rifle-strap']);

/** What he is doing now. */
export interface SoldierAction {
  /** Metres per second, forwards. */
  speed: number;
  mood: SentryState;
  /** Radians, relative to his body. */
  headYaw: number;
  /** On his back, in both hands, or at his shoulder. He takes a moment to change. */
  rifle: 'slung' | 'ready' | 'aim';
}

function setShape(mesh: Mesh, name: string, amount: number): void {
  const index = mesh.morphTargetDictionary?.[name];
  if (index !== undefined) mesh.morphTargetInfluences![index] = amount;
}

/** The soldier model, loaded once and shared by every man made from it. */
export class SoldierModel {
  constructor(
    private readonly source: Object3D,
    private readonly rifle: Object3D,
    private readonly clips: readonly AnimationClip[],
  ) {}

  static async load(folder = 'assets/models'): Promise<SoldierModel> {
    const loader = new GLTFLoader();
    const [body, moves, rifle] = await Promise.all(
      ['soldier', 'soldier-moves', 'guard-rifle'].map((name) => loader.loadAsync(`${folder}/${name}.glb`)),
    );
    return new SoldierModel(body!.scene, rifle!.scene, moves!.animations);
  }

  create(look?: Partial<SoldierLook>): Soldier {
    return new Soldier(clone(this.source), this.rifle.clone(), this.clips, { ...AVERAGE_LOOK, ...look });
  }

  /** Frees what the soldiers share. Dispose of them first. */
  dispose(): void {
    disposeObject(this.source);
    disposeObject(this.rifle);
  }
}

/** One man. Stands on y = 0 facing +z. */
export class Soldier extends Group {
  private readonly mixer: AnimationMixer;
  private readonly meshes: SkinnedMesh[] = [];
  private readonly skin: MeshStandardMaterial;
  private readonly moves = new Map<Move, AnimationAction>();
  private readonly neck: Object3D;
  /** Upper arms, with the side each is on. */
  private readonly arms: readonly (readonly [Object3D, 1 | -1])[];
  /** Hang things on this that go with his head. */
  readonly head: Object3D;
  /** Set this to fit him to a slope. His own `position.y` must be the height of the ground there. */
  ground?: Ground;
  /** Called whenever a foot lands. */
  onStep?: () => void;
  private readonly rifleBone: Object3D;
  private readonly boltBone: Object3D;
  private readonly bolt: Object3D;
  private readonly looseSling: Object3D;
  private readonly rifleRest = new Matrix4();
  private readonly boltRest = new Matrix4();
  private readonly boltHome = new Matrix4();
  /** Moves with his hips, where the butt of the slung rifle lies. */
  private readonly hip = new Object3D();
  private readonly throat = new Object3D();
  /** Seconds into taking the rifle off his back. 0 is slung. */
  private drawn = 0;
  /** Firing or reloading, and for how many seconds. */
  private busy: { with: 'fire' | 'reload'; time: number } | undefined;
  /** Set once he is going down or lying there, or held by the throat. */
  private falling: { way: Fall | 'caught'; time: number } | undefined;
  /** The rifle after he let go of it. */
  private dropped: { speed: number; flat: Quaternion; landed: boolean } | undefined;
  /** How far a blow has knocked his upper body over, in radians (x sideways, z forwards), and how fast. */
  private readonly flinch = new Vector3();
  private readonly flinchSpeed = new Vector3();
  private readonly footing: Footing;
  private readonly spine: Object3D;
  private readonly chest: Object3D;
  private readonly away = new Vector3();
  private untilBlink = Math.random() * 4;
  private shoutTime = 0;
  private alarm = 0;
  private stride = 0;
  private facing = 0;
  private turning = 0;
  private started = false;
  /** Bones turned on top of the animation this frame, as the animation left them. */
  private readonly turned = new Map<Object3D, Quaternion>();

  constructor(body: Object3D, private readonly rifle: Object3D, clips: readonly AnimationClip[], readonly look: SoldierLook) {
    super();
    this.add(body);
    body.traverse((object) => {
      if (!(object instanceof SkinnedMesh)) return;
      object.castShadow = object.receiveShadow = true;
      this.meshes.push(object);
    });
    // Face and hands share a material of their own per man, for the skin tone.
    this.skin = (this.part('face').material as MeshStandardMaterial).clone();
    this.part('face').material = this.part('hands-bare').material = this.skin;

    this.rifleBone = body.getObjectByName('rifle')!;
    this.boltBone = body.getObjectByName('bolt')!;
    this.bolt = rifle.getObjectByName('bolt')!;
    this.looseSling = rifle.getObjectByName('sling')!;
    this.sling(body);
    this.throat.position.copy(THROAT);
    this.add(this.throat);
    this.updateMatrixWorld(true);
    body.getObjectByName('head')!.attach(this.throat);
    this.mixer = new AnimationMixer(body);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip).play();
      // Each starts somewhere else, so a row of men doesn't breathe in step.
      action.time = Math.random() * clip.duration;
      // Eyes always wander. The rest is mixed in update().
      if (clip.name.startsWith('eyes')) continue;
      action.setEffectiveWeight(0);
      this.moves.set(clip.name as Move, action);
      if (/walk|run|port|unsling|fire|reload|fall|caught/.test(clip.name)) action.timeScale = 0;
    }
    this.neck = body.getObjectByName('neck')!;
    this.footing = new Footing(this, body, (bone) => this.remember(bone));
    this.spine = body.getObjectByName('spine')!;
    this.chest = body.getObjectByName('chest')!;
    this.arms = [[body.getObjectByName('upperarm_l')!, 1], [body.getObjectByName('upperarm_r')!, -1]];
    this.head = body.getObjectByName('head')!;
    this.applyLook();
  }

  /** Ties the rifle to his chest, while he still stands in the pose he was made in. */
  private sling(body: Object3D): void {
    this.rifle.traverse((object) => { object.castShadow = object.receiveShadow = true; });
    // Muzzle up by his left shoulder, butt by his right hip, bolt facing away from him.
    const muzzle = new Vector3(0.35, 0.937, 0).normalize();
    const side = new Vector3(0, 0, 1);
    this.rifle.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(side, muzzle.clone().cross(side), muzzle));
    this.rifle.position.copy(BACK).addScaledVector(muzzle, -0.255);
    this.add(this.rifle);
    this.updateMatrixWorld(true);
    this.hip.position.copy(this.rifle.localToWorld(LOWER_REST.clone()));
    this.add(this.hip);
    body.getObjectByName('hips')!.attach(this.hip);
    // It moves with a bone of its own, which the animations use once it is in his hands.
    this.rifleBone.attach(this.rifle);
    this.rifle.updateMatrix();
    this.rifleRest.copy(this.rifle.matrix);
    this.boltRest.copy(this.boltBone.matrix).invert();
    this.boltHome.copy(this.bolt.matrix);
    this.away.set(0, 0, -1).applyQuaternion(this.rifleBone.getWorldQuaternion(new Quaternion()).invert());
    this.bolt.matrixAutoUpdate = false;
  }

  /** Call after changing anything in `look`. */
  applyLook(): void {
    const { look } = this;
    this.scale.setScalar(HEIGHTS[look.height]);
    for (const mesh of this.meshes) {
      // The face changes less than the body, or it looks swollen.
      setShape(mesh, 'build', BUILDS[look.build] * (BODY.has(mesh.name) ? 1 : 0.6));
      for (const trait of FACE_TRAITS) setShape(mesh, trait, look[trait]);
    }
    this.skin.color.lerpColors(AVERAGE, look.skinTone < 0 ? PALE : WEATHERED, Math.abs(look.skinTone));
    this.part('helmet').visible = look.helmet;
    this.rifle.visible = look.rifle;
    this.showStrap();
    this.part('hands-gloved').visible = look.gloves;
    this.part('hands-bare').visible = !look.gloves;
  }

  /** Also turns him if `rotation.y` changed: he then steps round on the spot. */
  update(delta: number, { speed = 0, mood = 'calm', headYaw = 0, rifle = 'slung' }: Partial<SoldierAction> = {}): void {
    if (delta <= 0) return;
    const turned = Math.atan2(Math.sin(this.rotation.y - this.facing), Math.cos(this.rotation.y - this.facing));
    this.facing = this.rotation.y;
    this.turning += (turned / delta - this.turning) * (1 - Math.exp(-10 * delta));

    if (this.falling) return this.lieDown(delta, this.falling);
    const hold = this.handleRifle(delta, this.look.rifle ? rifle : 'slung');
    const mix = mixMoves(speed, this.turning, mood, hold);
    const before = Math.floor(this.stride * 2);
    // Longer legs take fewer steps.
    this.stride += delta * stepRate(speed / HEIGHTS[this.look.height]);
    if (Math.floor(this.stride * 2) > before) this.onStep?.();
    for (const [name, action] of this.moves) {
      const wanted = mix[name] ?? 0;
      const weight = action.getEffectiveWeight();
      action.setEffectiveWeight(weight + (wanted - weight) * (this.started ? 1 - Math.exp(-9 * delta) : 1));
      if (name === 'body-unsling') action.time = this.drawn;
      else if (name === 'body-fire' || name === 'body-reload') action.time = this.busy?.time ?? 0;
      else if (action.timeScale === 0) action.time = (this.stride % 1) * action.getClip().duration;
    }
    this.started = true;
    this.animate(delta);
    if (this.ground) this.footing.stand(this.ground, delta);
    this.widenArms();
    this.sway(delta);
    this.placeRifle();
    this.turnHead(headYaw);
    this.showFeeling(delta, mood);
  }

  private animate(delta: number): void {
    // The mixer only writes what changed, so take back our own turns or they add up.
    for (const [bone, animated] of this.turned) bone.quaternion.copy(animated);
    this.turned.clear();
    this.mixer.update(delta);
  }

  /** Where a bullet leaves his rifle, in the world. */
  muzzle(): Vector3 {
    this.rifle.updateWorldMatrix(true, false);
    return this.rifle.localToWorld(MUZZLE.clone());
  }

  /** Fires, then works the bolt. Only does something while he is aiming and not still busy. */
  fire(): boolean {
    if (!this.canFire) return false;
    this.busy = { with: 'fire', time: 0 };
    return true;
  }

  /** Loads five new cartridges. Only does something while the rifle is in his hands and he isn't busy. */
  reload(): boolean {
    if (!this.canReload) return false;
    this.busy = { with: 'reload', time: 0 };
    return true;
  }

  /** Makes him flinch. `push` is the way the blow drives him, in the world; its height is ignored. */
  hit(push: Vector3, strength = 1): void {
    const way = this.seenByHim(push);
    this.flinchSpeed.addScaledVector(way, 4.5 * strength);
  }

  /** He goes down and stays there. Returns how, which you can also choose yourself. */
  fall(push: Vector3, way: Fall = chooseFall(this.seenByHim(push), this.look.rifle && this.slung > 0)): Fall {
    if (this.falling && this.falling.way !== 'caught') return this.falling.way;
    // His knees have already given way if someone held him up
    this.falling = { way, time: this.falling ? SAGGED : 0 };
    this.letGo();
    return way;
  }

  /** Someone behind him takes him by the throat. He struggles until `fall`, and drops his rifle if it was in his hands. */
  seize(): void {
    if (this.falling) return;
    this.falling = { way: 'caught', time: 0 };
    this.letGo();
  }

  /** The front of his neck now, in the world. */
  throatNow(): Vector3 {
    this.throat.updateWorldMatrix(true, false);
    return this.throat.getWorldPosition(new Vector3());
  }

  /** He can't use his rifle any more. */
  private letGo(): void {
    this.busy = undefined;
    this.canFire = this.canReload = false;
    if (this.look.rifle && this.slung === 0 && !this.dropped) this.dropRifle();
  }

  /** Puts him back on his feet with the rifle on his back, to use him again. */
  reset(): void {
    if (this.dropped) this.rifleBone.add(this.rifle);
    this.falling = this.dropped = this.busy = undefined;
    this.footing.reset();
    this.drawn = this.alarm = 0;
    this.flinch.set(0, 0, 0);
    this.flinchSpeed.set(0, 0, 0);
    this.started = false;
    this.showStrap();
  }

  private seenByHim(push: Vector3): Vector3 {
    const turn = this.getWorldQuaternion(new Quaternion()).invert();
    const way = push.clone().applyQuaternion(turn).setY(0);
    return way.lengthSq() > 0 ? way.normalize() : way.set(0, 0, -1);
  }

  private lieDown(delta: number, falling: { way: Fall | 'caught'; time: number }): void {
    const caught = falling.way === 'caught';
    const mine: Move = falling.way === 'caught' ? 'caught' : `fall-${falling.way}`;
    const clip = this.moves.get(mine)!.getClip();
    falling.time = Math.min(falling.time + delta, clip.duration - 0.001);
    for (const [name, action] of this.moves) {
      const weight = action.getEffectiveWeight();
      action.setEffectiveWeight(weight + ((name === mine ? 1 : 0) - weight) * (1 - Math.exp(-14 * delta)));
    }
    this.moves.get(mine)!.time = falling.time;
    this.animate(delta);
    if (this.ground && caught) this.footing.stand(this.ground, delta);
    else if (this.ground) this.footing.lie(this.ground, MathUtils.smoothstep(falling.time / clip.duration, 0.2, 0.65));
    this.sway(delta);
    this.placeRifle();
    this.moveDropped(delta);
    const shut = caught ? 0 : Math.min(falling.time / (clip.duration * 0.8), 1);
    for (const mesh of this.meshes) {
      setShape(mesh, 'blink', shut);
      setShape(mesh, 'shout', 0.35 * (1 - shut));
      setShape(mesh, 'alarm', 1 - shut);
    }
  }

  /** A blow swings his upper body over, and he catches himself. */
  private sway(delta: number): void {
    const { flinch, flinchSpeed } = this;
    if (flinch.lengthSq() + flinchSpeed.lengthSq() < 1e-6) return;
    // A stiff spring, in small steps so that it stays steady when frames are slow.
    const steps = Math.ceil(delta / 0.01);
    for (let i = 0; i < steps; i++) {
      flinchSpeed.addScaledVector(flinch, (-110 * delta) / steps).multiplyScalar(Math.exp((-12 * delta) / steps));
      flinch.addScaledVector(flinchSpeed, delta / steps);
    }
    const angle = flinch.length();
    if (angle < 1e-4) return;
    const axis = new Vector3(flinch.z, 0, -flinch.x).normalize();
    for (const bone of [this.spine, this.chest]) this.turnBone(bone, axis, angle / 2);
  }

  private dropRifle(): void {
    const { rifle } = this;
    this.attach(rifle);
    // It ends up lying on its left side, bolt up, pointing the way it pointed.
    const muzzle = new Vector3(0, 0, 1).applyQuaternion(rifle.quaternion).setY(0);
    if (muzzle.lengthSq() < 0.01) muzzle.set(0, 0, 1);
    muzzle.normalize();
    const left = new Vector3(0, -1, 0);
    const flat = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(left, muzzle.clone().cross(left), muzzle));
    if (this.ground) {
      const { x, z } = rifle.getWorldPosition(new Vector3());
      const own = this.quaternion.clone();
      flat.premultiply(own.clone().invert().multiply(slopeAt(this.ground, x, z, 0.4)).multiply(own));
    }
    this.dropped = { speed: 0, flat, landed: false };
  }

  private moveDropped(delta: number): void {
    const { dropped, rifle } = this;
    if (!dropped || dropped.landed) return;
    const height = rifle.position.y;
    const { x, z } = rifle.getWorldPosition(new Vector3());
    const floor = LYING + (this.ground ? (this.ground.heightAt(x, z) - this.position.y) / this.scale.y : 0);
    dropped.speed += 9.8 * delta;
    rifle.position.y = Math.max(height - dropped.speed * delta, floor);
    dropped.landed = rifle.position.y === floor;
    // Turns flat by the time it lands, sliding a little out of his way.
    const part = dropped.landed ? 1 : (height - rifle.position.y) / (height - floor);
    rifle.quaternion.slerp(dropped.flat, part);
    if (dropped.landed) return;
    rifle.position.x -= 0.25 * part * (height - floor);
    rifle.position.z += 0.25 * part * (height - floor);
  }

  private canReload = false;

  /** His rifle is at his shoulder, loaded and ready. */
  canFire = false;

  private handleRifle(delta: number, wanted: SoldierAction['rifle']): Hold {
    const length = (name: Move) => this.moves.get(name)!.getClip().duration;
    if (this.busy && (this.busy.time += delta) >= length(`body-${this.busy.with}`)) this.busy = undefined;
    const taken = length('body-unsling');
    const out = wanted !== 'slung' || this.busy !== undefined;
    // Putting it back is the same movement in reverse.
    this.drawn = Math.min(Math.max(this.drawn + (out ? delta : -delta), 0), taken);
    this.showStrap();
    this.canReload = this.drawn === taken && !this.busy;
    this.canFire = wanted === 'aim' && this.canReload;
    if (this.drawn === 0) return 'slung';
    if (this.drawn < taken) return 'unsling';
    if (this.busy) return this.busy.with;
    return wanted === 'aim' ? 'aim' : 'ready';
  }

  /** 1 while the rifle is slung, 0 once it has left his back. */
  private get slung(): number {
    const taken = this.moves.get('body-unsling')?.getClip().duration ?? 1;
    return Math.max(1 - this.drawn / (taken * OFF_BACK), 0);
  }

  /** The strap is either tight across his coat or hanging from the rifle. */
  private showStrap(): void {
    this.part('rifle-strap').visible = this.look.rifle && this.slung > 0;
    this.looseSling.visible = this.slung === 0;
  }

  /** A heavy man's arms hang further out, so his hands stay clear of his coat. */
  private widenArms(): void {
    const angle = Math.max(BUILDS[this.look.build], 0) * 0.065 * this.slung;
    if (angle === 0) return;
    for (const [bone, side] of this.arms) this.turnBone(bone, FORWARD, angle * side);
  }

  private placeRifle(): void {
    const { rifle, rifleBone, slung } = this;
    // The bolt slides and turns in the rifle as its bone does.
    this.boltBone.updateMatrix();
    const moved = this.boltBone.matrix.clone().multiply(this.boltRest);
    this.bolt.matrix.copy(this.rifleRest).invert().multiply(moved).multiply(this.rifleRest).multiply(this.boltHome);

    if (this.dropped) return;
    this.rifleRest.decompose(rifle.position, rifle.quaternion, rifle.scale);
    if (slung === 0) return;
    // Its upper end goes with his chest and its butt with his hips, so it lies flat when he leans.
    this.hip.updateWorldMatrix(true, false);
    rifle.updateWorldMatrix(true, false);
    const seen = rifleBone.matrixWorld.clone().invert();
    const top = rifle.localToWorld(UPPER_REST.clone()).applyMatrix4(seen);
    const butt = rifle.localToWorld(LOWER_REST.clone()).applyMatrix4(seen);
    const hip = this.hip.getWorldPosition(new Vector3()).applyMatrix4(seen);
    const turn = new Quaternion().setFromUnitVectors(top.clone().sub(butt).normalize(), top.clone().sub(hip).normalize());
    turn.slerp(new Quaternion(), 1 - slung);
    rifle.position.sub(top).applyQuaternion(turn).add(top);
    rifle.quaternion.premultiply(turn);
    // Snug against his coat. A heavier man's back is further out.
    rifle.position.addScaledVector(this.away, (BUILDS[this.look.build] * 0.015 - 0.022) * slung);
  }

  private turnHead(yaw: number): void {
    // Half each.
    for (const bone of [this.neck, this.head]) this.turnBone(bone, UP, yaw / 2);
  }

  private remember(bone: Object3D): void {
    if (!this.turned.has(bone)) this.turned.set(bone, bone.quaternion.clone());
  }

  /** Turns a bone around one of his own axes, on top of the animation. */
  private turnBone(bone: Object3D, axis: Vector3, angle: number): void {
    this.updateWorldMatrix(true, false);
    const own = this.getWorldQuaternion(new Quaternion());
    this.remember(bone);
    bone.parent!.updateWorldMatrix(true, false);
    const parent = own.invert().multiply(bone.parent!.getWorldQuaternion(new Quaternion()));
    const turn = new Quaternion().setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  }

  private showFeeling(delta: number, mood: SentryState): void {
    this.untilBlink -= delta;
    if (this.untilBlink < -BLINK) this.untilBlink = 2 + Math.random() * 4;
    this.shoutTime = mood === 'alert' ? this.shoutTime + delta : 0;
    // Two shouts, a breath, and again.
    const beat = this.shoutTime % 2.4;
    const shout = mood === 'alert' && beat < 1.3 ? Math.abs(Math.sin((beat / 1.3) * Math.PI * 2)) : 0;
    const alarm = { calm: 0, suspicious: 0.5, alert: 1, searching: 0.3 }[mood];
    this.alarm += (alarm - this.alarm) * (1 - Math.exp(-8 * delta));
    const blink = Math.max(1 - Math.abs(this.untilBlink / BLINK + 0.5) * 2, 0);
    for (const mesh of this.meshes) {
      setShape(mesh, 'blink', blink);
      setShape(mesh, 'shout', shout);
      setShape(mesh, 'alarm', this.alarm);
    }
  }

  /** Frees only what is his own. The rest belongs to the SoldierModel. */
  dispose(): void {
    this.mixer.stopAllAction();
    this.skin.dispose();
    for (const mesh of this.meshes) mesh.skeleton.dispose();
    this.removeFromParent();
  }

  /** Triangles he wears now, to compare with the art direction. */
  get triangles(): number {
    return this.meshes.reduce((sum, mesh) => sum + (mesh.visible ? modelStats(mesh).triangles : 0),
      this.rifle.visible ? modelStats(this.rifle).triangles : 0);
  }

  private part(name: string): Mesh {
    const mesh = this.meshes.find((candidate) => candidate.name === name);
    if (!mesh) throw new Error(`The soldier model has no part called ${name}`);
    return mesh;
  }
}
