import {
  AnimationMixer, Group, MathUtils, Mesh, Quaternion, Skeleton, SkinnedMesh, Vector3, type AnimationAction, type AnimationClip,
  type Bone, type Object3D, type PerspectiveCamera,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeObject } from '@lib/disposeObject';
import { Flame } from '@lib/effects/Flame';
import { drawInFront } from '@lib/render/drawInFront';
import { Handling, type Wishes } from './Handling';
import { Recoil } from './Recoil';
import { lungeAt, TASKS, TOOLS, type Task, type TaskName } from './tasks';
import { slideAt, WEAPONS, type Ejection, type Sound, type SoundCue, type Weapon } from './weapons';

/** What can be worn, and the bare part each hides. */
const COVERS = { sleeves: 'forearms', gloves: 'hands' } as const;
export type Slot = keyof typeof COVERS;

/** Names of models in the models folder. */
export interface ArmsKit {
  sleeves?: readonly string[];
  gloves?: readonly string[];
  /** Each needs an entry in WEAPONS, and "<name>-raise", "-aim", "-reload" and "-trigger"
   * in arms-moves, and "-cycle" if it has a bolt to work. What isn't a gun needs only "-raise". */
  held?: readonly string[];
  /** What tasks need. Each has an entry in TOOLS. */
  tools?: readonly string[];
}

/** How the player is walking, for the bob. `phase` counts steps; `amount` is 0 to 1. */
export interface Stride {
  phase: number;
  amount: number;
}

/** A shot: where it leaves the eye and the way it goes, and where the end of the barrel is. */
export interface Shot {
  from: Vector3;
  direction: Vector3;
  muzzle: Vector3;
  weapon: Weapon;
}

/** An empty case as it leaves a weapon. */
export interface ThrownCase {
  place: Vector3;
  velocity: Vector3;
  /** The way it points. */
  along: Vector3;
  length: number;
  radius: number;
}

const STILL: Stride = { phase: 0, amount: 0 };
const READY: Wishes = { raised: true, aim: false, trigger: false };
const LOWERED: Wishes = { raised: false, aim: false, trigger: false };
const MOVES = ['raise', 'aim', 'cycle', 'reload', 'trigger'] as const;
type ArmMove = (typeof MOVES)[number];
const LEVELS = 0.24; // seconds
const TRIGGER_TURN = 0.3; // radians

/** What is in hand now. */
interface Held {
  name: string;
  weapon: Weapon;
  model: Object3D;
  /** Parts on bones of their own, which don't hide with the model. */
  loose: readonly Object3D[];
  slide: Object3D | undefined;
  trigger: Object3D | undefined;
  handling: Handling;
  recoil: Recoil;
  actions: Partial<Record<ArmMove, AnimationAction>>;
}

/** Work the hands are doing instead of holding a weapon. */
interface Doing {
  name: TaskName;
  task: Task;
  action: AnimationAction;
  tool: Object3D | undefined;
  time: number;
}

/**
 * The player's own arms, seen through their eyes. The arms, their skeleton and every movement
 * are the same in all missions. Sleeves, gloves and what is held are separate models that
 * follow the same skeleton, so new ones need no new code or animations.
 */
export class Arms extends Group {
  private readonly mixer: AnimationMixer;
  private readonly bones = new Map<string, Bone>();
  onShot?: (shot: Shot) => void;
  /** Called when an empty case flies out. */
  onCase?: (thrown: ThrownCase) => void;
  /** Called when firing turns the player's view, in radians. */
  onKick?: (up: number, left: number) => void;
  /** Called when a sound of the weapon should start: a shot, or part of the reload. */
  onSound?: (sound: Sound) => void;
  /** Called when something happens in a task. The tool is where the hands have it at that moment. */
  onTask?: (event: string, tool: Object3D | undefined) => void;
  private readonly ahead = new Vector3();
  /** How high the player should be looking if they hadn't touched the mouse, in radians. */
  private expectedPitch: number | undefined;
  private readonly worn: Partial<Record<Slot, string>> = {};
  private held: Held | undefined;
  /** Every weapon held so far, so that each keeps its rounds. */
  private readonly known = new Map<string, Held>();
  private raised = false;
  private allowed = true;
  private doing: Doing | undefined;
  /** Always there, as adding its light in the middle of a game would make the picture freeze. */
  private readonly flame = new Flame();
  /** The task to start once the weapon in hand is down. */
  private asked: TaskName | undefined;
  private readonly happened: string[] = [];
  /** Directions of shots, and the number of cases, to report once the weapon is in its place. */
  private readonly fired: Vector3[] = [];
  private emptied = 0;
  /** What to take once the weapon in hand is down. */
  private next: string | undefined;
  /** How far the last shots have thrown the weapon back and its muzzle up, and how fast it moves. */
  private readonly kick = { back: 0, up: 0, backSpeed: 0, upSpeed: 0 };
  private time = 0;
  /** Parts of each weapon that hang on bones of their own. */
  private readonly loose = new Map<string, Object3D[]>();
  private readonly offset = new Vector3();
  private readonly turn = new Quaternion();

  /** `pieces` holds the sleeves, gloves and held things by name. The arms own all they are given. */
  constructor(
    private readonly body: Object3D,
    private readonly clips: readonly AnimationClip[],
    private readonly pieces: ReadonlyMap<string, Object3D>,
  ) {
    super();
    // Models face +z, but a camera looks along -z.
    body.rotation.y = Math.PI;
    this.add(body, this.flame);
    drawInFront(this.flame);
    body.traverse((object) => {
      if ((object as Bone).isBone) this.bones.set(object.name, object as Bone);
    });
    this.updateMatrixWorld(true);
    for (const [name, piece] of pieces) this.fit(name, piece);
    this.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.receiveShadow = true;
      object.frustumCulled = false; // always in view, and the bones move it far from where it was made
    });
    drawInFront(this, () => !this.doing?.task.among);

    this.mixer = new AnimationMixer(body);
    this.raise(false);
  }

  static async load(kit: ArmsKit, folder = 'assets/models'): Promise<Arms> {
    const loader = new GLTFLoader();
    const load = (name: string) => loader.loadAsync(`${folder}/${name}.glb`);
    const names = [...(kit.sleeves ?? []), ...(kit.gloves ?? []), ...(kit.held ?? []), ...(kit.tools ?? [])];
    const [body, moves, ...pieces] = await Promise.all(['arms', 'arms-moves', ...names].map(load));
    return new Arms(body!.scene, moves!.animations, new Map(names.map((name, i) => [name, pieces[i]!.scene])));
  }

  /** Puts on sleeves or gloves, or takes them off. */
  wear(slot: Slot, name?: string): void {
    const next = name === undefined ? undefined : this.piece(name);
    const before = this.worn[slot];
    if (before !== undefined) this.piece(before).visible = false;
    if (next) next.visible = true;
    this.worn[slot] = name;
    this.body.getObjectByName(COVERS[slot])!.visible = !next;
  }

  /** Lowers the weapon in hand and takes another. */
  take(name: string): void {
    if (!this.held) this.hold(name);
    else this.next = name === this.held.name ? undefined : name;
  }

  /** Has a weapon in hand at once, still lowered. Nothing means empty hands, out of sight. */
  hold(name?: string): void {
    const next = name === undefined ? undefined : this.known.get(name) ?? this.prepare(name);
    if (name !== undefined && next) this.known.set(name, next);
    this.next = undefined;
    if (this.held) {
      this.held.handling.putAway();
      this.showHeld(false);
    }
    this.mixer.stopAllAction();
    this.held = next;
    if (!next) {
      this.raise(false);
      return;
    }
    next.model.visible = true;
    this.pose(next);
  }

  /** Puts the weapon down, does a task and takes the weapon up again. Ignored while busy with another, and for a task
   * done with a weapon that isn't `ready`. */
  perform(name: TaskName): void {
    const { with: weapon }: Task = TASKS[name];
    if (!this.doing && (weapon === undefined || weapon === this.ready)) this.asked = name;
  }

  /** The task being done or about to be, during which the player should stand still. */
  get task(): TaskName | undefined {
    return this.doing?.name ?? this.asked;
  }

  /** The weapon in hand, whatever it is doing. */
  get holding(): string | undefined {
    return this.held?.name;
  }

  /** The weapon that is up with the hands free to use it. */
  get ready(): string | undefined {
    if (!this.held || this.task || this.next !== undefined) return undefined;
    const { raised, reloading, cycling } = this.held.handling;
    return raised === 1 && reloading === undefined && cycling === undefined ? this.held.name : undefined;
  }

  /** Hides the arms and what they hold. Don't use `visible`: that would also take away the light of the flame, and the picture would freeze. */
  set shown(shown: boolean) {
    this.allowed = shown;
    this.raise(this.raised);
  }

  /** How far the task throws the player's view forward, in metres. */
  get lunge(): number {
    return this.doing ? lungeAt(this.doing.task, this.doing.time) : 0;
  }

  /** How the weapon in hand is doing. */
  get handling(): Readonly<Handling> | undefined {
    return this.held?.handling;
  }

  /** Changes the magazine as soon as the hands are free. */
  reload(): void {
    this.held?.handling.reload();
  }

  /** Call after the camera has moved. During a task the camera should look down by its `lookDown`. */
  update(delta: number, camera: PerspectiveCamera, wishes: Wishes = READY, stride: Stride = STILL): void {
    this.time += delta;
    if (this.asked && ((TASKS[this.asked] as Task).with || !(this.held && this.held.handling.raised > 0))) this.begin(this.asked);
    if (this.doing) this.work(delta, this.doing);
    if (!this.doing) this.handle(delta, wishes, camera, stride.amount);
    const { phase } = stride;
    const { kick } = this;
    const steady = this.held ? 1 - this.held.handling.aimed * (1 - this.held.weapon.aimedSway) : 1;
    const amount = stride.amount * steady;
    const idle = (1 - stride.amount * 0.7) * steady;
    const step = phase * Math.PI; // a full swing from side to side takes two steps
    // Breathing, then the swing of the walk: a flat figure of eight
    this.offset.set(
      Math.sin(this.time * 0.9) * 0.0012 * idle + Math.sin(step) * 0.009 * amount,
      Math.sin(this.time * 1.7) * 0.0022 * idle - Math.abs(Math.cos(step)) * 0.008 * amount - kick.up * 0.12,
      Math.sin(step * 2) * 0.003 * amount + kick.back,
    );
    if (this.doing) this.offset.multiplyScalar(0.3); // the hands rest on what they work on
    this.rotation.set(Math.sin(this.time * 1.7 + 0.6) * 0.0025 * idle + kick.up + (this.doing ? this.levelled(this.doing) : 0), Math.sin(step) * 0.008 * amount, 0);
    this.turn.copy(this.quaternion);
    this.quaternion.copy(camera.quaternion).multiply(this.turn);
    this.position.copy(this.offset).applyQuaternion(camera.quaternion).add(camera.position);
    if (this.held && (this.fired.length > 0 || this.emptied > 0)) this.report(this.held, camera);
    if (this.happened.length > 0) {
      this.updateMatrixWorld(true);
      for (const event of this.happened.splice(0)) this.onTask?.(event, this.doing?.tool);
    }
  }

  /** Also frees everything that can be worn or held. */
  dispose(): void {
    this.mixer.stopAllAction();
    this.flame.dispose();
    // Not `this`: disposeObject would call this method again, without end
    for (const part of [...this.children]) disposeObject(part);
    this.removeFromParent();
  }

  /** Moves the hands and the parts of the weapon to where they should be now. */
  private handle(delta: number, wanted: Wishes, camera: PerspectiveCamera, moving: number): void {
    if (this.next !== undefined && this.held?.handling.raised === 0) this.hold(this.next);
    const { held, kick } = this;
    const wishes = this.next === undefined && this.asked === undefined ? wanted : LOWERED;
    if (!held) return;
    const { handling, recoil, weapon, actions } = held;
    const before = { reload: handling.reloading, cycle: handling.cycling };
    const wasEmpty = handling.rounds === 0;
    const shots = handling.update(delta, wishes);
    const sound = (cues: readonly SoundCue[], from: number | undefined, to: number | undefined) => {
      const start = from ?? -1;
      const end = to ?? (from === undefined ? -1 : Infinity);
      for (const cue of cues) if (cue.at > start && cue.at <= end && (wasEmpty || !cue.whenEmpty)) this.onSound?.(cue);
    };
    sound(weapon.reloadSounds, before.reload, handling.reloading);
    sound(weapon.cycleSounds ?? [], before.cycle, handling.cycling);
    const { onCycle = Infinity, onReload = Infinity } = weapon.ejects;
    if ((before.cycle ?? 0) < onCycle && (handling.cycling ?? 0) >= onCycle) this.emptied++;
    if (wasEmpty && (before.reload ?? 0) < onReload && (handling.reloading ?? 0) >= onReload) this.emptied++;
    if (handling.clicked) this.onSound?.(weapon.emptySound);
    for (let i = 0; i < shots; i++) {
      kick.backSpeed += weapon.recoil.back * (1 + recoil.heat * 0.4) * (0.85 + Math.random() * 0.3);
      kick.upSpeed += weapon.recoil.up * (1 + recoil.heat * 0.6) * (0.7 + Math.random() * 0.6);
      if (weapon.shotSound) this.onSound?.(weapon.shotSound);
      this.fired.push(this.scatter(camera, recoil.cone(handling.aimed, moving)));
      if (weapon.ejects.onCycle === undefined) this.emptied++;
      recoil.shoot(handling.aimed);
    }
    const pitch = Math.asin(Math.min(Math.max(camera.getWorldDirection(this.ahead).y, -1), 1));
    const turned = recoil.update(delta, (this.expectedPitch ?? pitch) - pitch);
    this.expectedPitch = pitch + turned.up;
    if (turned.up || turned.left) this.onKick?.(turned.up, turned.left);
    const { stiffness, damping } = weapon.recoil;
    // Small steps, or the spring would fly apart when the picture stutters.
    for (let left = Math.min(delta, 0.25); left > 0; left -= 0.008) {
      const t = Math.min(left, 0.008);
      kick.backSpeed -= (kick.back * stiffness + kick.backSpeed * damping) * t;
      kick.upSpeed -= (kick.up * stiffness + kick.upSpeed * damping) * t;
      kick.back += kick.backSpeed * t;
      kick.up += kick.upSpeed * t;
    }

    // Raising ends, and the other moves begin, in the same pose, so they need no blending.
    const move: ArmMove = handling.reloading !== undefined ? 'reload' : handling.cycling !== undefined ? 'cycle' : handling.aimed > 0 ? 'aim' : 'raise';
    const part = { raise: handling.raised, aim: handling.aimed, trigger: handling.finger };
    // Some moves need that finger for something else.
    const fingerFree = !actions[move]?.getClip().tracks.some((track) => track.name.startsWith('index1_r'));
    for (const name of MOVES) {
      const action = actions[name];
      if (!action) continue;
      const { duration } = action.getClip();
      const time = name === 'reload' ? handling.reloading : name === 'cycle' ? handling.cycling : part[name] * duration;
      action.time = Math.min(time ?? 0, duration);
      action.setEffectiveWeight(name === move || (name === 'trigger' && fingerFree) ? 1 : 0);
    }
    this.mixer.update(0);
    this.raise(handling.raised > 0);
    for (const one of held.loose) one.visible = handling.reloading !== undefined || !weapon.reloadOnly?.includes(one.name);

    if (held.slide && weapon.slide) held.slide.position.z = (held.slide.userData.rest as number) + slideAt(weapon.slide, handling.sinceShot, handling.rounds, handling.reloading);
    if (held.trigger) held.trigger.rotation.x = Math.max(handling.finger * 2 - 1, 0) * TRIGGER_TURN;
  }

  private report({ model, weapon }: Held, camera: PerspectiveCamera): void {
    this.updateMatrixWorld(true);
    const { from, velocity, length, radius }: Ejection = weapon.ejects;
    const muzzle = model.localToWorld(new Vector3(...weapon.muzzle));
    for (const direction of this.fired.splice(0)) this.onShot?.({ from: camera.position.clone(), direction, muzzle: muzzle.clone(), weapon });
    const turn = model.getWorldQuaternion(new Quaternion());
    for (; this.emptied > 0; this.emptied--) {
      const speed = new Vector3(...velocity).multiplyScalar(0.8 + Math.random() * 0.4).add(new Vector3().randomDirection().multiplyScalar(0.25));
      this.onCase?.({ place: model.localToWorld(new Vector3(...from)), velocity: speed.applyQuaternion(turn), along: new Vector3(0, 0, 1).applyQuaternion(turn), length, radius });
    }
  }

  private begin(name: TaskName): void {
    const task: Task = TASKS[name];
    const clip = this.clips.find((one) => one.name === task.move);
    if (!clip) throw new Error(`No animation called ${task.move}`);
    const tool = task.with !== undefined ? this.held?.model : task.tool === undefined ? undefined : this.piece(task.tool);
    this.asked = undefined;
    if (task.with === undefined) this.showHeld(false);
    this.mixer.stopAllAction();
    Object.assign(this.kick, { back: 0, up: 0, backSpeed: 0, upSpeed: 0 });
    this.expectedPitch = undefined; // the player looks elsewhere for a while
    this.doing = { name, task, tool, time: 0, action: this.mixer.clipAction(clip).reset().setEffectiveTimeScale(0).setEffectiveWeight(1).play() };
    this.showTool(true);
  }

  /** Puts the flame on its match, upright however that is turned. */
  private burn(delta: number, task: Task, now: number): void {
    if (!task.flame) return;
    const { flame } = this;
    flame.update(delta, now >= task.flame.from && now < task.flame.to);
    flame.position.set(...task.flame.at);
    this.loosePart(task.tool!, task.flame.part).localToWorld(flame.position);
    this.worldToLocal(flame.position);
    flame.quaternion.copy(this.quaternion).invert();
  }

  private work(delta: number, doing: Doing): void {
    const { task, action } = doing;
    const before = doing.time;
    const { duration } = action.getClip();
    const now = (doing.time = Math.min(before + delta, duration));
    const passed = ({ at }: { at: number }) => at > before && at <= now;
    action.time = now;
    this.mixer.update(0);
    this.raise(true);
    this.burn(delta, task, now);
    if (task.leavesToolAt !== undefined && now >= task.leavesToolAt) this.showTool(false);
    this.happened.push(...task.events.filter(passed).map((event) => event.name));
    for (const sound of task.sounds?.filter(passed) ?? []) this.onSound?.(sound);
    if (now < duration) return;
    if (task.with !== undefined && this.held) {
      this.doing = undefined;
      this.mixer.stopAllAction();
      this.pose(this.held);
      return;
    }
    this.showTool(false);
    this.flame.update(1, false);
    this.doing = undefined;
    this.hold(this.next ?? this.held?.name);
  }

  /** How far the arms are turned up against the view, which looks down at the work. A weapon that was in view already
   * must not jump, so then this comes and goes gradually. */
  private levelled({ task, time, action }: Doing): number {
    if (task.with === undefined) return task.lookDown;
    const { duration } = action.getClip();
    return task.lookDown * MathUtils.smoothstep(time, 0, LEVELS) * (1 - MathUtils.smoothstep(time, duration - LEVELS * 2, duration));
  }

  /** Gets the moves of a weapon ready. They are set to the right moment by hand, not left to run. */
  private pose({ actions }: Held): void {
    for (const move of MOVES) actions[move]?.reset().setEffectiveTimeScale(0).setEffectiveWeight(0).play();
  }

  /** Whether the arms are up where they can be seen. */
  private raise(raised: boolean): void {
    this.raised = raised;
    this.body.visible = raised && this.allowed;
  }

  private showHeld(shown: boolean): void {
    if (!this.held) return;
    this.held.model.visible = shown;
    for (const part of this.held.loose) part.visible = shown;
  }

  private showTool(shown: boolean): void {
    const { tool, task } = this.doing!;
    if (!tool) return;
    tool.visible = shown;
    for (const part of (task.tool && this.loose.get(task.tool)) || []) part.visible = shown;
  }

  private loosePart(tool: string, name: string): Object3D {
    const part = this.loose.get(tool)?.find((one) => one.name === name);
    if (!part) throw new Error(`${tool} has no part called ${name}`);
    return part;
  }

  /** A direction somewhere in the cone around the middle of the view, more often near the middle. */
  private scatter(camera: PerspectiveCamera, cone: number): Vector3 {
    const away = Math.tan(cone) * Math.random();
    const around = Math.random() * 2 * Math.PI;
    return new Vector3(Math.cos(around) * away, Math.sin(around) * away, -1).normalize().applyQuaternion(camera.quaternion);
  }

  private prepare(name: string): Held {
    const model = this.piece(name);
    const weapon = WEAPONS[name];
    if (!weapon) throw new Error(`Nothing is known about holding ${name}`);
    const actions = Object.fromEntries(MOVES.map((move) => {
      const clip = this.clips.find((one) => one.name === `${name}-${move}`);
      if (!clip && (weapon.fire === 'none' ? move !== 'raise' : move === 'cycle' && weapon.fire !== 'bolt')) return [move, undefined];
      if (!clip) throw new Error(`No animation called ${name}-${move}`);
      return [move, this.mixer.clipAction(clip)];
    })) as Held['actions'];
    const duration = (move: ArmMove) => actions[move]?.getClip().duration ?? 0;
    const timing = { raise: duration('raise'), aim: duration('aim'), reload: duration('reload'), cycle: duration('cycle') };
    return {
      name, weapon, model, actions,
      loose: this.loose.get(name) ?? [],
      slide: weapon.slide && this.part(model, weapon.slide.part),
      trigger: model.getObjectByName('trigger'),
      handling: new Handling(timing, weapon), recoil: new Recoil(weapon.recoil, weapon.spread),
    };
  }

  private part(model: Object3D, name: string): Object3D {
    const part = model.getObjectByName(name);
    if (!part) throw new Error(`A weapon has no part called ${name}`);
    return part;
  }

  private piece(name: string): Object3D {
    const piece = this.pieces.get(name);
    if (!piece) throw new Error(`${name} was not loaded with the arms`);
    return piece;
  }

  /** Hangs a piece on the skeleton: clothes follow all the bones, held things the weapon bone. */
  private fit(name: string, piece: Object3D): void {
    piece.visible = false;
    const clothes: SkinnedMesh[] = [];
    piece.traverse((object) => {
      if (object instanceof SkinnedMesh) clothes.push(object);
    });
    this.body.add(piece);
    this.updateMatrixWorld(true);
    if (clothes.length === 0) {
      this.bones.get('weapon')!.attach(piece);
      const weapon = WEAPONS[name];
      const parts = weapon?.parts ?? TOOLS[name]?.parts;
      if (!parts) return;
      const loose = Object.entries(parts).map(([bone, called]) => {
        const part = this.part(piece, called);
        this.bones.get(bone)!.attach(part);
        part.visible = false;
        return part;
      });
      this.loose.set(name, loose);
      if (weapon?.slide) {
        const slide = this.part(piece, weapon.slide.part);
        slide.userData.rest = slide.position.z;
      }
      return;
    }
    for (const mesh of clothes) {
      const bones = mesh.skeleton.bones.map((bone) => {
        const own = this.bones.get(bone.name);
        if (!own) throw new Error(`The arms have no bone called ${bone.name}`);
        return own;
      });
      mesh.bind(new Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
    }
  }
}
