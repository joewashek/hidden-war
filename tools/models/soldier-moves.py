"""How the soldier moves: a skeleton with animations and no body, so it builds in seconds.
It reads the finished soldier.glb to know where his surface is when he falls, so build `soldier` first.

Each animation moves either the legs or the upper body, so the game can mix them. The walk
and run are made for the speeds below, in metres per second. The game plays them faster or
slower to match how fast he really goes.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.append(os.path.dirname(__file__))
import body_shape as body
import kit
import skeleton
import face
from body_shape import JOINTS
from head_shape import EYE
from skeleton import BOLT, SLUNG, out, rifle_at

WALK, RUN = 1.25, 3.4
# How far the hips turn and tip with each step, in degrees. The upper body undoes this.
HIP_TURN, HIP_TIP = 3, 1.2
SLOPE = 8  # degrees his shoulders hang below how he was built
SIDES = (("_l", 1), ("_r", -1))
LEGS = ["hips", *(bone + end for bone in ("thigh", "shin", "foot", "toe") for end, _ in SIDES)]



def surface():
    """The points of the finished soldier that stick out furthest around each bone, as (bones, places, weights, main bone)."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(__file__), "../../public/assets/models/soldier.glb"))
    ways = np.random.default_rng(1).normal(size=(60, 3))
    names, places, weights = [], [], []
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.name not in ("coat", "gear", "helmet", "face", "hands-gloved"):
            continue
        groups = [g.name for g in obj.vertex_groups]
        spots = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
        held = [{groups[g.group]: g.weight for g in v.groups if g.weight > 0.01} for v in obj.data.vertices]
        main = np.array([max(h, key=h.get) for h in held])
        for bone in set(main):
            mine = np.flatnonzero(main == bone)
            for i in set(mine[np.argmax(spots[mine] @ ways.T, axis=0)]):
                names.append(bone)
                places.append(spots[i])
                weights.append(held[i])
    bones = sorted({b for h in weights for b in h})
    shares = np.array([[h.get(b, 0) for b in bones] for h in weights])
    return bones, np.array(places), shares / shares.sum(axis=1, keepdims=True), np.array(names)


SKIN = surface()
kit.start()
bpy.context.scene.render.fps = 30
knuckles = body.hand(1.0)[1]
rig = skeleton.build(knuckles)
UPPER = [b.name for b in rig.pose.bones if b.name not in LEGS and not b.name.startswith("eye")]


def wave(t, shift=0.0):
    return math.sin(2 * math.pi * (t + shift))


def smooth(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


# --- legs: say where the feet go, and the joints follow ---

def ball_to_ankle(pitch):
    """From the ball of the foot to the ankle, with the heel raised by `pitch` degrees."""
    a = math.radians(pitch)
    f, z = -12.5, 7.0
    return f * math.cos(a) + z * math.sin(a), -f * math.sin(a) + z * math.cos(a)


def leg(end, ball, pitch, hip_drop, flat_toe, across=0.0):
    """`ball` is (forward, up) of the ball of the foot, in centimetres on the ground.
    `across` puts the foot that far to his left of where it hangs from the hip."""
    hip, knee, ankle = (JOINTS[n] for n in ("thigh", "shin", "foot"))
    a, b = (knee[1] - hip[1], knee[2] - hip[2]), (ankle[1] - knee[1], ankle[2] - knee[2])
    upper, lower = math.hypot(*a), math.hypot(*b)
    df, dz = ball_to_ankle(pitch)
    f, z = ball[0] + df - hip[1], ball[1] + dz - (hip[2] - hip_drop)
    reach = min(math.hypot(f, z), (upper + lower) * 0.999)
    lean = math.atan2(f, -z)
    thigh = lean + math.acos((upper ** 2 + reach ** 2 - lower ** 2) / (2 * upper * reach))
    kf, kz = upper * math.sin(thigh), -upper * math.cos(thigh)
    tf, tz = reach * math.sin(lean), -reach * math.cos(lean)
    shin = math.atan2(tf - kf, -(tz - kz))
    turn_thigh = -math.degrees(thigh - math.atan2(a[0], -a[1]))
    turn_shin = -math.degrees(shin - math.atan2(b[0], -b[1]))
    roll = -math.degrees(math.atan2(across, -z))
    kit.turn(rig, "thigh" + end, x=turn_thigh, y=roll)
    kit.turn(rig, "shin" + end, x=turn_shin - turn_thigh)
    kit.turn(rig, "foot" + end, x=pitch - turn_shin, y=-roll)
    kit.turn(rig, "toe" + end, x=-max(pitch, 0) * flat_toe)


def hips(drop, x=0, y=0, z=0, shift=0.0):
    """`shift` moves them to his left, in centimetres."""
    kit.turn(rig, "hips", x, y, z)
    bone = rig.pose.bones["hips"]
    bone.location = bone.bone.matrix_local.to_3x3().inverted() @ Vector((shift / 100, 0, -drop / 100))


def gait(t, speed, period, stance, ahead, push, lift, drop, bob, sway, inset):
    """One moment of walking or running. The planted foot moves back exactly as fast as he goes.
    His hips `sway` over the foot that carries him, and the feet land `inset` nearer the middle."""
    low = drop + bob * math.cos(4 * math.pi * (t - 0.02))
    shift = sway * wave(t, -stance / 2 + 0.25)
    hips(low, y=HIP_TIP * wave(t, 0.05), z=-HIP_TURN * math.cos(2 * math.pi * t), shift=shift)
    travel = speed * 100 * period * stance
    for end, sign in SIDES:
        p = (t if sign > 0 else t + 0.5) % 1
        if p < stance:
            s = p / stance
            f = ahead - travel * s
            pitch = -14 * (1 - smooth(s / 0.18)) + push * smooth((s - 0.55) / 0.45) ** 1.3
            z = 3.0
            toe = 1
        else:
            s = (p - stance) / (1 - stance)
            f = ahead - travel + travel * smooth(s)
            pitch = push * (1 - smooth(s / 0.55)) - 14 * smooth((s - 0.5) / 0.5)
            z = 3.0 + lift * math.sin(math.pi * s ** 0.8)
            toe = 1 - smooth(s / 0.3)
        leg(end, (f, z + math.radians(max(-pitch, 0)) * 16), pitch, low, toe, -inset * sign - shift)


# --- upper body: say which way the arms point ---

def arm(end, sign, upper, fore, curl=20, point=False, roll=0):
    """Directions as (outwards, forwards, up), seen from the chest. `curl` closes the hand,
    `roll` turns the palm inwards. Set the shoulders first: the arm allows for them."""
    seen = carried("shoulder" + end).to_3x3().inverted()

    def way(v):
        return seen @ Vector((v[0] * sign, -v[1], v[2])).normalized()
    rest = {name: (rig.data.bones[name + end].tail_local - rig.data.bones[name + end].head_local).normalized()
            for name in ("upperarm", "forearm")}
    first = rest["upperarm"].rotation_difference(way(upper)).to_matrix()
    second = rest["forearm"].rotation_difference(way(fore)).to_matrix()
    kit.set_turn(rig, "upperarm" + end, first)
    kit.set_turn(rig, "forearm" + end, first.inverted() @ second)
    kit.set_turn(rig, "hand" + end, Matrix.Rotation(math.radians(-sign * roll), 3, rest["forearm"]))
    close(end, curl, -12 if point else None)


def close(end, curl, index=None):
    """Curls the fingers, in degrees per joint. The index finger can do something else."""
    for finger in ("index", "grip", "thumb"):
        a, b, c = (rig.data.bones[f"{finger}1{end}"].head_local, rig.data.bones[f"{finger}2{end}"].head_local,
                   rig.data.bones[f"{finger}2{end}"].tail_local)
        axis = (b - a).cross(c - b).normalized()
        amount = index if finger == "index" and index is not None else curl * (0.4 if finger == "thumb" else 1)
        for joint in "12":
            kit.set_turn(rig, f"{finger}{joint}{end}", Matrix.Rotation(math.radians(amount), 3, axis))


def trunk(lean=0, twist=0, tilt=0, head=0, head_turn=0):
    kit.turn(rig, "spine", x=lean * 0.5, y=tilt * 0.5, z=twist * 0.4)
    kit.turn(rig, "chest", x=lean * 0.5, y=tilt * 0.5, z=twist * 0.6)
    kit.turn(rig, "neck", x=-lean * 0.4 + head * 0.4 + 2, z=head_turn * 0.4 - twist * 0.4)
    kit.turn(rig, "head", x=-lean * 0.6 + head * 0.6 - 2, y=-tilt, z=head_turn * 0.6 - twist * 0.6)


def stride_trunk(t, turn, lean, head):
    """Keeps the chest level and turns it `turn` degrees against the hips, with the head still."""
    beat = math.cos(2 * math.pi * t)
    twist = (HIP_TURN + turn) * beat
    trunk(lean=lean, twist=twist, tilt=-HIP_TIP * wave(t, 0.05), head=head, head_turn=HIP_TURN * beat)


def shoulders(up=0, roll=0):
    """They slope when he is at ease. `up` lifts both, and `roll` lifts his left and drops his right."""
    for end, sign in SIDES:
        kit.turn(rig, "shoulder" + end, y=sign * (SLOPE - up - roll * sign))


# --- the animations ---

def record(name, seconds, bones, pose, step=2):
    """`pose` takes the time from 0 to 1. The last frame matches the first, so it loops."""
    kit.animate(name, [rig])
    frames = round(seconds * 30)
    for frame in range(0, frames + 1, step if frames % step == 0 else 1):
        pose(frame / frames)
        for bone in bones:
            rig.pose.bones[bone].keyframe_insert("rotation_quaternion", frame=frame)
        for bone in ("hips", "rifle", "bolt"):
            if bone in bones:
                rig.pose.bones[bone].keyframe_insert("location", frame=frame)


def between_holds(t, *moments):
    """Goes from one value to the next around each (time, value, seconds it takes), and round again."""
    value = moments[-1][1]
    for when, target, taken in moments:
        value += (target - value) * smooth((t - when) / taken + 0.5)
    return value


def stand(t):
    """Stands on one leg, then the other, with the idle knee loose."""
    side = between_holds(t, (0.08, 1, 0.14), (0.62, -1, 0.12))  # 1 is on his left leg
    low = 1.2 + 0.5 * (1 - side * side)
    hips(low, y=-1.6 * side, z=1.5 * side, shift=2.6 * side)
    for end, sign in SIDES:
        idle = max(-side * sign, 0)
        leg(end, (11.0 + sign * 2, 3.0), 0, low + 1.3 * idle, 0, -2.6 * side)


def brace(t):
    """Feet apart, the left one forward and his knees a little bent: steady enough to shoot from."""
    low = 4.0 + 0.3 * wave(t)
    hips(low, y=0.5 * wave(t))
    leg("_l", (30.0, 3.0), 0, low, 0, 3.0)
    leg("_r", (-6.0, 3.0), 0, low, 0, -4.0)


def turning(t):
    hips(2.0 + 0.6 * math.cos(4 * math.pi * t))
    for end, sign in SIDES:
        up = max(wave(t, 0 if sign > 0 else 0.5), 0)
        leg(end, (11.0, 3.0 + 6 * up), 14 * up, 2.0 + 0.6 * math.cos(4 * math.pi * t), 1)


def calm(t):
    """A sentry with time on his hands: he breathes, looks about, and hunches against the cold."""
    breath = wave(t * 2 % 1)
    look = between_holds(t, (0.1, 13, 0.1), (0.36, 0, 0.1), (0.52, -11, 0.09), (0.84, 0, 0.12))
    nod = between_holds(t, (0.36, 0, 0.1), (0.52, 2, 0.1), (0.66, 5, 0.06), (0.86, 0, 0.1))
    hunch = smooth((t - 0.62) / 0.05) * (1 - smooth((t - 0.7) / 0.1))
    trunk(lean=3 - breath * 0.8 + hunch, twist=look * 0.12, tilt=wave(t) * 0.8, head=breath * 0.6 + nod, head_turn=look)
    shoulders(breath + 5 * hunch)
    for end, sign in SIDES:
        arm(end, sign, (0.13 - 0.03 * hunch, -0.05, -1), (0.06, 0.2 + 0.02 * breath + 0.1 * hunch, -1), curl=22 + 30 * hunch)


def walk_arms(t):
    """Loose arms: each swings against the leg on its side, the elbow giving as it comes forward."""
    stride_trunk(t, 3, lean=5, head=wave(t * 2 % 1) * 0.8)
    shoulders(roll=-1.5 * math.cos(2 * math.pi * t))
    for end, sign in SIDES:
        s = -math.cos(2 * math.pi * t) * sign
        late = -math.cos(2 * math.pi * (t - 0.07)) * sign  # the forearm follows a moment later
        arm(end, sign, (0.14, 0.36 * s - 0.05, -1), (0.03 - 0.05 * max(late, 0), 0.42 * late + 0.28 + 0.2 * max(late, 0), -1), curl=26)


def run_arms(t):
    """The arms swing from the shoulder with the elbows bent, so the hands go from hip to chest."""
    stride_trunk(t, 4, lean=15, head=4)
    shoulders(2)
    for end, sign in SIDES:
        s = -math.cos(2 * math.pi * t) * sign  # 1 is fully forward, against the leg on that side
        late = -math.cos(2 * math.pi * (t - 0.05)) * sign  # the forearm follows a moment later
        upper = math.radians(-14 + 36 * s)  # from straight down, forwards
        fore = upper + math.radians(84 + 16 * late)  # the elbow closes in front and opens behind
        arm(end, sign, (0.22 - 0.04 * s, math.sin(upper), -math.cos(upper)),
            (-0.14 - 0.16 * late, math.sin(fore), -math.cos(fore)), curl=72, roll=45)


def alert(t):
    """Points at the intruder and shouts, thrusting his arm twice per round."""
    push = abs(wave(t)) ** 0.7
    trunk(lean=9 + 5 * push, twist=16 + 5 * push, head=3)
    shoulders(6)
    arm("_r", -1, (0.05, 1, -0.12 + 0.12 * push), (-0.05, 1, 0.12 * push + 0.1 * (1 - push)), curl=62, point=True)
    arm("_l", 1, (0.6, -0.2, -0.9), (0.35, 0.7, -0.5), curl=55)


# --- with the rifle in his hands: say where the rifle is, and the arms follow ---

def carried(*names):
    """How far these bones, each on the last, have moved from where they rest."""
    moved = Matrix()
    for name in names:
        bone = rig.pose.bones[name]
        rest = bone.bone.matrix_local
        moved = moved @ rest @ bone.matrix_basis @ rest.inverted()
    return moved


def frame_of(fingers, palm):
    """The turn that points a hand's fingers and palm these ways."""
    f = fingers.normalized()
    p = (palm - f * palm.dot(f)).normalized()
    return Matrix((f, p, f.cross(p))).transposed()


def reach(end, sign, wrist, hand, elbow, curl, index=None):
    """Bends one arm so that the wrist gets there. `elbow` is the way the elbow points."""
    seen = carried("spine", "chest", "shoulder" + end).inverted()
    turned = seen.to_3x3()
    bones = [rig.data.bones[name + end] for name in ("upperarm", "forearm", "hand")]
    start, bend, last = (b.head_local for b in bones)
    first, second = (bend - start).length, (last - bend).length
    way = seen @ wrist - start
    far = min(way.length, (first + second) * 0.995)
    way.normalize()
    side = turned @ Vector(out(np.array(elbow) * (sign, 1, 1)))
    side = (side - way * side.dot(way)).normalized()
    along = (first ** 2 + far ** 2 - second ** 2) / (2 * far)
    upper = way * along + side * math.sqrt(max(first ** 2 - along ** 2, 0))
    a = (bend - start).rotation_difference(upper).to_matrix()
    b = (last - bend).rotation_difference(way * far - upper).to_matrix()
    palm = Vector((-sign, 0, 0))
    c = turned @ hand @ frame_of(last - bend, palm).transposed()
    kit.set_turn(rig, "upperarm" + end, a)
    kit.set_turn(rig, "forearm" + end, a.inverted() @ b)
    kit.set_turn(rig, "hand" + end, b.inverted() @ c)
    close(end, curl, index)


def on_sling(sway=0.0):
    """His right hand takes hold of the rifle's sling where it crosses his chest."""
    chest = carried("spine", "chest")
    fingers, palm = Vector(out((0.62, 0.1, 0.78))), Vector(out((0.15, -1, 0.1)))
    wrist = chest @ Vector(out((-5.5 + sway, 16.0, 125.5)))
    reach("_r", -1, wrist, chest.to_3x3() @ frame_of(fingers, palm), (0.75, -0.35, -1), 58, 50)


def suspicious(t):
    """Stops and peers, his head pushed forward, and a hand goes to the sling of his rifle."""
    breath = wave(t * 2 % 1)
    peer = wave(t)
    trunk(lean=11 + breath, twist=5 + 2 * peer, tilt=1.5 * peer, head=5 + 2 * peer, head_turn=4 * wave(t, 0.2))
    shoulders(4, roll=-2)
    arm("_l", 1, (0.3, 0.02, -1), (0.2, 0.55, -1), curl=14)
    on_sling(0.4 * breath)


def search(t):
    """Low and tense, a hand on the sling, turning from side to side to look."""
    trunk(lean=13, twist=18 * wave(t), tilt=2 * wave(t, 0.25), head=4, head_turn=24 * wave(t, 0.08))
    shoulders(5)
    arm("_l", 1, (0.4, 0.1, -1), (0.2, 0.85, -0.6), curl=30)
    on_sling()


def put_rifle(place, lift=0.0, back=0.0):
    """`lift` turns the bolt handle up, in degrees, and `back` pulls the bolt, in metres."""
    bone = rig.pose.bones["rifle"]
    rest = bone.bone.matrix_local
    bone.matrix_basis = rest.inverted() @ carried("spine", "chest").inverted() @ place @ SLUNG.inverted() @ rest
    slide = Matrix.Translation(BOLT + Vector((0, back, 0))) @ Matrix.Rotation(math.radians(lift), 4, "Y") @ Matrix.Translation(-BOLT)
    bone = rig.pose.bones["bolt"]
    rest = bone.bone.matrix_local
    bone.matrix_basis = rest.inverted() @ SLUNG @ slide @ SLUNG.inverted() @ rest
    return slide


def hold(place, spot, fingers, palm, depth):
    """Wrist and hand for a palm lying on `spot`, all as seen from the rifle."""
    fingers, palm = Vector(fingers).normalized(), Vector(palm).normalized()
    wrist = Vector(spot) - fingers * 0.075 - palm * depth
    return place @ wrist, place.to_3x3() @ frame_of(fingers, palm)


def on_grip(place, rise=-0.3):
    """`rise` tips the fingers up, for a hand that comes from below."""
    return hold(place, (-0.021, 0.012, -0.006), (0.12, -0.85, rise), (1, 0, 0), 0.02)


def on_stock(place):
    return hold(place, (0.0, -0.285, 0.004), (-0.8, -0.6, 0.0), (0, 0, 1), 0.024)


def on_bolt(place, slide):
    return hold(place @ slide, (-0.043, -0.088, 0.008), (0.45, -0.8, 0.25), (0.9, 0.3, -0.3), 0.012)


def between(a, b, t):
    """Part of the way from one (place, turn) to another."""
    return a[0].lerp(b[0], t), a[1].to_quaternion().slerp(b[1].to_quaternion(), t).to_matrix()


def blend(a, b, t):
    turn = a.to_quaternion().slerp(b.to_quaternion(), t)
    return Matrix.Translation(a.translation.lerp(b.translation, t)) @ turn.to_matrix().to_4x4()


ELBOW_R, ELBOW_L = (0.55, -0.35, -1), (0.35, 0.0, -1)


AIM_R, AIM_L, AIM_RISE = (0.75, -0.1, -1), (0.15, 0, -1), 0.45  # elbows and right hand while aiming


def both_hands(place, elbow_r=ELBOW_R, elbow_l=ELBOW_L, index=8, rise=-0.3):
    reach("_r", -1, *on_grip(place, rise), elbow_r, 52, index)
    reach("_l", 1, *on_stock(place), elbow_l, 46)


READY = ((-15, 19, 111), (0.72, 0.62, -0.32), (-0.1, 0.25, 1))


def ready(t):
    """Across his body, muzzle low."""
    breath = wave(t * 2 % 1)
    trunk(lean=7 + breath * 0.6, twist=-12 + 2 * wave(t), head=2, head_turn=0)
    shoulders(2 + breath * 0.5)
    grip, muzzle, up = READY
    place = carried("spine", "chest") @ carried_ready.inverted() @ rifle_at(grip, muzzle, up)
    put_rifle(place)
    both_hands(place)


def port(t):
    """Running, with the rifle up across his chest. It sways a little with each step."""
    beat = -math.cos(2 * math.pi * t)
    stride_trunk(t, 4, lean=15, head=4)
    shoulders(4)
    place = carried("spine", "chest") @ rifle_at((-13 + beat, 19, 106 + 1.2 * math.cos(4 * math.pi * t)), (0.62 + 0.04 * beat, 0.22, 0.75), (-0.5, 0.75, 0.2))
    put_rifle(place)
    both_hands(place)


def aim_pose(t, kick=0.0, dip=0.0):
    """Looks along the sights with his right eye. Returns where the rifle is."""
    breath = wave(t)
    trunk(lean=9 - kick * 3, twist=-34, head=7)
    kit.turn(rig, "head", x=-2, y=-9, z=16)
    shoulders(7)
    eye = carried("spine", "chest", "neck", "head") @ Vector(face.place((-EYE[0], EYE[1], EYE[2])))
    tilt = 0.004 * breath + 0.07 * kick - 0.05 * dip
    turn = rifle_at((0, 0, 0), (0, 1, tilt), (0, 0, 1)).to_3x3()
    # The sights are 2.9 cm above the barrel, and his eye is 18 cm from the butt.
    grip = eye - turn @ Vector((0, 0.12, 0.081)) + Vector((0, 0.03 * kick, -0.03 * dip))
    return Matrix.Translation(grip) @ turn.to_4x4()


def aim(t):
    place = aim_pose(t)
    put_rifle(place)
    both_hands(place, AIM_R, AIM_L, rise=AIM_RISE)


FIRE_TIME, UNSLING_TIME, RELOAD_TIME = 1.7, 1.4, 4.0


def fire(t):
    """Fires, then works the bolt: up, back, forward, down."""
    s = t * FIRE_TIME
    kick = smooth(s / 0.05) * (1 - smooth((s - 0.05) / 0.35))
    dip = smooth((s - 0.35) / 0.25) * (1 - smooth((s - 1.35) / 0.3))
    place = aim_pose(0, kick, dip)
    lift = 72 * (smooth((s - 0.62) / 0.12) - smooth((s - 1.16) / 0.12))
    back = 0.085 * (smooth((s - 0.74) / 0.16) - smooth((s - 0.98) / 0.16))
    slide = put_rifle(place, lift, back)
    away = smooth((s - 0.38) / 0.22) - smooth((s - 1.3) / 0.24)
    reach("_r", -1, *between(on_grip(place, AIM_RISE), on_bolt(place, slide), away), AIM_R, 52 - 14 * away, 8 + 26 * away + 20 * (kick > 0.5))
    reach("_l", 1, *on_stock(place), AIM_L, 46)


def hanging(end, sign):
    """Where a hand is when he stands calmly."""
    start = rig.data.bones["upperarm" + end].head_local
    upper, fore = (Vector((x * sign, -f, z)).normalized() for x, f, z in ((0.13, -0.05, -1), (0.06, 0.2, -1)))
    wrist = start + upper * rig.data.bones["upperarm" + end].length + fore * rig.data.bones["forearm" + end].length
    moved = carried("spine", "chest", "shoulder" + end)
    return moved @ wrist, moved.to_3x3() @ frame_of(fore, Vector((-sign, 0, 0)))


def unsling(t):
    """Reaches behind him, swings the rifle round his right side and takes it in both hands."""
    turn_ = math.sin(math.pi * min(t / 0.7, 1))
    trunk(lean=3 + 4 * smooth(t), twist=-12 * smooth(t) - 14 * turn_, head=2)
    shoulders(2 + 4 * turn_)
    chest = carried("spine", "chest")
    beside = rifle_at((-37, -3, 104), (0.0, 0.25, 0.95), (0.0, -0.95, 0.25))
    end = carried_ready.inverted() @ rifle_at(*READY)
    first, second = smooth((t - 0.18) / 0.4), smooth((t - 0.45) / 0.5)
    place = chest @ blend(blend(SLUNG, beside, first), end, second)
    put_rifle(place)
    right, left = smooth(t / 0.2), smooth((t - 0.5) / 0.4)
    reach("_r", -1, *between(hanging("_r", -1), on_grip(place), right), ELBOW_R, 20 + 32 * right, 20 - 12 * right)
    reach("_l", 1, *between(hanging("_l", 1), on_stock(place), left), ELBOW_L, 20 + 26 * left)


def reload(t):
    """Opens the bolt, takes a clip of cartridges from his belt, presses it in from above and closes the bolt."""
    s = t * RELOAD_TIME

    def during(start, end):
        return smooth((s - start) / (end - start))
    up = during(0, 0.45) - during(3.4, 3.95)
    trunk(lean=7 + 3 * up, twist=-12, head=2 + 17 * up)
    shoulders(2 + 2 * up)
    chest = carried("spine", "chest")
    loading = rifle_at((-14, 21, 119), (0.55, 0.8, 0.12), (-0.05, 0, 1))
    press = 0.012 * (during(2.15, 2.3) - during(2.35, 2.5))
    place = chest @ carried_ready.inverted() @ blend(rifle_at(*READY), loading, up)
    place = Matrix.Translation((0, 0, -press)) @ place
    slide = put_rifle(place, 72 * (during(0.65, 0.8) - during(3.05, 3.2)), 0.085 * (during(0.8, 0.98) - during(2.87, 3.05)))
    grip, bolt = on_grip(place), on_bolt(place, slide)
    # The pouch right of the buckle, then above the open bolt
    turned = chest.to_3x3()
    pouch = (chest @ Vector(out((-12, 21, 113))), turned @ frame_of(Vector(out((0.35, -0.25, -1))), Vector(out((0.2, -1, 0.2)))))
    above = hold(place, (0.0, -0.15, 0.088 - 1.8 * press), (0.35, -0.75, -0.55), (0.1, -0.5, -0.85), 0.03)
    hand = between(grip, bolt, during(0.35, 0.62))
    hand = between(hand, pouch, during(1.05, 1.4))
    hand = between(hand, above, during(1.6, 2.1))
    hand = between(hand, bolt, during(2.55, 2.85))
    hand = between(hand, grip, during(3.22, 3.55))
    busy = during(0.35, 0.62) - during(3.22, 3.55)
    reach("_r", -1, *hand, ELBOW_R, 52 - 10 * busy, 8 + 30 * busy)
    reach("_l", 1, *on_stock(place), ELBOW_L, 46)


# --- falling: say how his joints bend, and the ground does the rest ---

CHAINS = {}
for bone in rig.pose.bones:
    CHAINS[bone.name] = (*(p.name for p in reversed(bone.parent_recursive)), bone.name)


def fall_pose(pose):
    """Joints from {bone: (x, y, z) degrees} and {"arm_l": (upper, fore)}, with ways as seen from his chest."""
    for name, value in pose.items():
        if name.startswith("arm"):
            end = name[3:]
            arm(end, dict(SIDES)[end], value[0:3], value[3:6], curl=28)
        else:
            kit.turn(rig, name, *value)


REST = {name: (0, 0, 0) for name in ("hips", "spine", "chest", "neck", "head", "thigh_l", "thigh_r", "shin_l", "shin_r", "foot_l", "foot_r", "toe_l", "toe_r", "shoulder_l", "shoulder_r")}
REST.update(arm_l=(0.16, -0.06, -1, 0.08, 0.24, -1), arm_r=(0.16, -0.06, -1, 0.08, 0.24, -1))


def lying():
    """Where the points of SKIN are in this pose, in metres."""
    bones, places, weights, _ = SKIN
    moved = np.array([np.array(carried(*CHAINS[b]))[:3] for b in bones])
    points = np.c_[places, np.ones(len(places))]
    return np.einsum("vb,bij,vj->vi", weights, moved, points)


def settle(pose, resting):
    """Lets go of him: bends the joints a little until everything in `resting` lies on the ground.
    Returns the new pose and how high he must be. Without this he lies stiffly on one elbow, in the air."""
    names = [n for n in pose if not n.startswith("toe")]
    start = np.concatenate([np.array(pose[n], float) for n in names] + [[0.0]])
    # How far each number may go for the price of a centimetre above the ground
    ease = np.concatenate([np.full(len(pose[n]), 0.15 if n.startswith("arm") else 3 if n in ("spine", "chest") else 8) for n in names] + [[1000.0]])
    parts = [(SKIN[3] == b, b in resting, 0.3 if b.startswith("thigh") else 1) for b in sorted(set(SKIN[3]))]

    def unpack(x):
        cuts = np.cumsum([len(pose[n]) for n in names])[:-1]
        return {**pose, **{n: tuple(v) for n, v in zip(names, np.split(x[:-1], cuts))}}

    def wrong(x):
        fall_pose(unpack(x))
        rig.pose.bones["hips"].location = (0, 0, 0)
        up = lying()[:, 2] * 100 + x[-1]
        lows = [(up[mine].min(), rests, firm) for mine, rests, firm in parts]
        return np.array([low if low > 0 and rests else 2 * firm * min(low, 0) for low, rests, firm in lows] + list((x - start) / ease))

    fall_pose(pose)
    x = start.copy()
    x[-1] = -lying()[:, 2].min() * 100
    now, damp = wrong(x), 1.0
    for _ in range(25):
        slope = np.array([(wrong(x + step) - now) / step.sum() for step in np.diag(ease * 0.02)]).T
        while damp < 1e6:
            step = np.linalg.solve(slope.T @ slope + damp * np.diag(1 / ease ** 2), -slope.T @ now)
            new = wrong(x + step)
            if new @ new < now @ now:
                x, now, damp = x + step, new, damp / 4
                break
            damp *= 4
        else:
            break
    return unpack(x), (x[-1] - SINKS) / 100


SINKS = 0.8  # centimetres his weight presses into cloth and snow


def fall(name, keys, resting=()):
    """`keys` are (seconds, how to get there, changed joints). Joints that aren't named stay as they were.
    In the end the bones in `resting` lie on the ground."""
    full, last = [], dict(REST)
    for when, ease_, changed in keys:
        last = {**last, **changed}
        full.append((when, ease_, last))
    hips_bone = rig.pose.bones["hips"]
    level = hips_bone.bone.matrix_local.to_3x3().inverted()
    where, touching = Vector((0, 0, 0)), None
    height = 0
    if resting:
        when, ease_, last = full[-1]
        last, height = settle(last, resting)
        full[-1] = when, ease_, last

    def pose(t):
        nonlocal where, touching
        s = t * full[-1][0]
        i = next(k for k in range(1, len(full)) if s <= full[k][0] + 1e-6)
        (a, _, before), (b, ease_, after) = full[i - 1], full[i]
        u = (s - a) / (b - a)
        u = {"speeding": u ** 1.8, "slowing": 1 - (1 - u) ** 2, "smooth": smooth(u)}[ease_]
        fall_pose({n: tuple(np.array(before[n], float) * (1 - u) + np.array(after[n], float) * u) for n in before})
        hips_bone.location = (0, 0, 0)
        spots = [Vector(p) for p in lying()]
        lows = [p.z for p in spots]
        if touching is not None:  # what touched the ground stays where it was
            index, spot = touching
            where = Vector((spot.x - spots[index].x, spot.y - spots[index].y, 0))
        low = int(np.argmin(lows))
        part = u if resting and i == len(full) - 1 else 0
        where = Vector((where.x, where.y, -lows[low] * (1 - part) + height * part))
        touching = low, spots[low] + where
        hips_bone.location = level @ where
    record(name, full[-1][0], LEGS + [b for b in UPPER if b not in ("rifle", "bolt")], pose, step=1)


FALLS = {
    # Knocked back: his knees give way and he goes down on his back.
    "fall-back": [
        (0, "smooth", {}),
        (0.2, "slowing", {"hips": (-6, 0, 0), "spine": (-8, 0, 6), "chest": (-9, 0, 8), "head": (14, 0, 0), "thigh_l": (-10, 0, 0), "shin_l": (20, 0, 0), "thigh_r": (-4, 0, 0), "shin_r": (14, 0, 0),
                          "arm_l": (0.4, 0.5, -0.8, 0.3, 0.9, -0.3), "arm_r": (0.5, 0.3, -0.8, 0.4, 0.9, -0.1)}),
        (0.62, "speeding", {"hips": (-34, 3, 4), "spine": (8, 0, 2), "chest": (8, 0, 4), "head": (10, 0, 0), "thigh_l": (-34, 0, 0), "shin_l": (74, 0, 0), "foot_l": (-8, 0, 0), "thigh_r": (-22, 0, 0), "shin_r": (58, 0, 0), "foot_r": (-4, 0, 0),
                            "arm_l": (0.8, 0.5, -0.4, 0.5, 0.9, 0.1), "arm_r": (0.8, 0.3, -0.5, 0.6, 0.8, 0.2)}),
        (0.95, "speeding", {"hips": (-80, 3, 6), "spine": (10, 0, 0), "chest": (10, 0, 0), "head": (16, 0, 0), "thigh_l": (-34, 0, 6), "shin_l": (62, 0, 0), "thigh_r": (-16, 0, -4), "shin_r": (34, 0, 0),
                            "arm_l": (0.95, 0.3, -0.2, 0.7, 0.6, 0.4), "arm_r": (0.95, 0.2, -0.4, 0.9, 0.5, 0.0)}),
        (1.1, "smooth", {"hips": (-90, 2, 6), "spine": (0, 0, 0), "chest": (0, 0, 0), "head": (-6, 0, 8), "foot_l": (18, 0, 0), "foot_r": (22, 0, 0)}),
        (1.75, "slowing", {"head": (-3, 0, 38), "thigh_l": (-24, 10, 0), "shin_l": (46, 0, 0), "foot_l": (12, 0, 0), "thigh_r": (-4, -9, 0), "shin_r": (8, 0, 0), "foot_r": (24, 0, -24),
                           "arm_l": (1, 0.0, 0.1, 0.6, 0.12, 0.8), "arm_r": (0.8, 0.0, -0.6, 0.7, 0.1, -0.7)}),
    ],
    # Hit from behind: onto his knees, then flat on his face.
    "fall-front": [
        (0, "smooth", {}),
        (0.2, "slowing", {"hips": (7, 0, 0), "spine": (-9, 0, 0), "chest": (-11, 0, -6), "head": (-14, 0, 0), "thigh_l": (-14, 0, 0), "shin_l": (24, 0, 0), "thigh_r": (-8, 0, 0), "shin_r": (20, 0, 0),
                          "arm_l": (0.6, -0.4, -0.8, 0.5, 0.2, -0.8), "arm_r": (0.6, -0.4, -0.8, 0.5, 0.2, -0.8)}),
        (0.7, "speeding", {"hips": (6, 2, 0), "spine": (5, 0, 0), "chest": (6, 0, 0), "head": (12, 0, 0), "thigh_l": (-16, 0, 0), "shin_l": (98, 0, 0), "foot_l": (34, 0, 0), "thigh_r": (-10, 0, 0), "shin_r": (94, 0, 0), "foot_r": (34, 0, 0),
                           "arm_l": (0.3, 0.1, -1, 0.1, 0.5, -0.9), "arm_r": (0.3, 0.1, -1, 0.1, 0.5, -0.9)}),
        (1.2, "speeding", {"hips": (74, 3, 0), "spine": (3, 0, 0), "chest": (2, 0, 0), "head": (-10, 0, 14), "thigh_l": (-6, 0, 0), "shin_l": (34, 0, 0), "foot_l": (50, 0, 0), "thigh_r": (-2, 0, 0), "shin_r": (24, 0, 0), "foot_r": (50, 0, 0),
                           "arm_l": (0.9, 0.15, 0.4, 0.4, 0.2, 0.8), "arm_r": (0.8, 0.15, -0.5, 0.3, 0.2, -0.6)}),
        (1.32, "smooth", {"hips": (89, 2, 0), "spine": (-2, 0, 0), "chest": (-2, 0, 0), "head": (-16, 0, 30)}),
        (1.9, "slowing", {"hips": (90, 2, 0), "spine": (0, 0, 0), "chest": (0, 0, 0), "head": (-8, 0, 58), "thigh_l": (-2, 9, 0), "shin_l": (4, 0, 0), "foot_l": (62, 0, 0), "thigh_r": (-2, -7, 0), "shin_r": (10, 0, 0), "foot_r": (58, 0, 0),
                          "arm_l": (0.95, 0.12, 0.35, 0.1, 0.05, 1), "arm_r": (0.55, 0.05, -0.85, 0.2, 0.1, -1)}),
    ],
    # His legs fold and he sinks down onto his left side.
    "fall-side": [
        (0, "smooth", {}),
        (0.25, "slowing", {"hips": (4, 5, 0), "spine": (9, 3, 0), "chest": (10, 3, 0), "head": (16, 0, 0), "thigh_l": (-20, 0, 0), "shin_l": (38, 0, 0), "foot_l": (-10, 0, 0), "thigh_r": (-14, 0, 0), "shin_r": (32, 0, 0), "foot_r": (-8, 0, 0),
                           "arm_l": (0.3, 0.3, -0.9, -0.5, 0.8, 0.1), "arm_r": (0.3, 0.2, -0.9, -0.6, 0.8, 0.0)}),
        (0.8, "speeding", {"hips": (12, 20, 0), "spine": (12, 6, 0), "chest": (12, 6, 0), "head": (18, 4, 0), "thigh_l": (-40, 0, 0), "shin_l": (108, 0, 0), "foot_l": (30, 0, 0), "thigh_r": (-34, 0, 0), "shin_r": (104, 0, 0), "foot_r": (30, 0, 0)}),
        (1.25, "speeding", {"hips": (6, 80, 0), "spine": (10, 4, 0), "chest": (10, 4, 0), "head": (12, -8, 0), "thigh_l": (-52, 0, 0), "shin_l": (92, 0, 0), "thigh_r": (-40, 0, 0), "shin_r": (78, 0, 0),
                            "arm_l": (0.1, 0.9, 0.1, 0.0, 0.9, 0.3), "arm_r": (0.3, 0.5, -0.8, -0.3, 0.9, -0.2)}),
        (1.38, "smooth", {"hips": (4, 90, 0), "head": (8, 6, 0)}),
        (2.0, "slowing", {"hips": (4, 93, 0), "spine": (7, 2, 0), "chest": (7, 2, 0), "head": (14, 12, 0), "thigh_l": (-38, 0, 0), "shin_l": (62, 0, 0), "thigh_r": (-72, 0, 0), "shin_r": (88, 0, 0),
                          "arm_l": (0.0, 1, 0.15, 0.0, 0.8, 0.6), "arm_r": (0.0, 0.75, -0.65, -0.3, 1, 0.1)}),
    ],
}

LIMBS = ("upperarm", "forearm", "hand", "shin", "foot")
RESTING = {
    "fall-back": {"hips", "chest", "head", "thigh_r", *(b + end for b in ("upperarm", "forearm", "hand", "foot") for end, _ in SIDES), "shin_r"},
    "fall-front": {"hips", "chest", "head", *(b + end for b in LIMBS for end, _ in SIDES)},
    "fall-side": {"hips", "chest", "head", "thigh_l", "shoulder_l", *(b + "_l" for b in LIMBS), "hand_r", "shin_r", "foot_r"},
}

# Seized from behind: pulled back off his balance with his chin up, his hands going to the arm at his throat, then
# his strength leaves him. The player's arms follow this in arms-moves.py: "silence". Change them together.
CAUGHT = [
    (0, "smooth", {}),
    (0.24, "slowing", {"hips": (-3, 0, 0), "spine": (-4, 0, 0), "chest": (-6, 0, 3), "neck": (-4, 5, 0), "head": (-8, 12, 4), "shoulder_l": (0, -8, 0), "shoulder_r": (0, 8, 0),
                       "thigh_l": (-20, 0, 0), "shin_l": (30, 0, 0), "foot_l": (-7, 0, 0), "thigh_r": (-12, 0, 0), "shin_r": (22, 0, 0), "foot_r": (-7, 0, 0),
                       "arm_l": (0.6, 0.5, -0.7, 0.1, 0.9, 0.4), "arm_r": (0.6, 0.4, -0.8, 0.2, 0.9, 0.3)}),
    (0.44, "smooth", {"hips": (-4, 0, 0), "spine": (-5, 0, 0), "chest": (-7, 0, 4), "neck": (-5, 9, 0), "head": (-9, 20, 8),
                      "arm_l": (0.45, 0.8, -0.45, -0.5, 0.35, 0.8), "arm_r": (0.5, 0.7, -0.6, -0.3, 0.5, 0.8)}),
    (0.60, "smooth", {"head": (-10, 21, 10), "arm_l": (0.4, 0.85, -0.4, -0.5, 0.2, 0.85), "arm_r": (0.45, 0.8, -0.55, -0.35, 0.35, 0.85)}),
    (1.05, "smooth", {"hips": (-3, 3, 0), "spine": (0, 2, 0), "chest": (-1, 2, 2), "neck": (2, 5, 0), "head": (6, 12, 6), "thigh_l": (-30, 0, 0), "shin_l": (50, 0, 0), "foot_l": (-17, 0, 0), "thigh_r": (-24, 0, 0), "shin_r": (44, 0, 0), "foot_r": (-17, 0, 0),
                      "arm_l": (0.4, 0.6, -0.7, -0.5, 0.4, 0.7), "arm_r": (0.4, 0.5, -0.8, -0.4, 0.5, 0.6)}),
]

WALK_TIME, RUN_TIME = 1.0, 0.667
record("legs-stand", 9, LEGS, stand)
record("legs-brace", 4, LEGS, brace)
record("legs-turn", 0.8, LEGS, turning)
record("legs-walk", WALK_TIME, LEGS, lambda t: gait(t, WALK, 1.0, 0.62, 40, 42, 8, 3.6, 0.9, 1.8, 2.5))
record("legs-run", RUN_TIME, LEGS, lambda t: gait(t, RUN, 20 / 30, 0.36, 34, 55, 24, 8.5, -2.2, 0.8, 4.0))
record("body-calm", 11, UPPER, calm)
record("body-walk", WALK_TIME, UPPER, walk_arms)
record("body-run", RUN_TIME, UPPER, run_arms)
record("body-suspicious", 4, UPPER, suspicious)
record("body-alert", 1.2, UPPER, alert)
record("body-search", 4, UPPER, search)
# How his chest is turned while the rifle is ready, to keep the rifle still against it
trunk(lean=7, twist=-12, head=2)
carried_ready = carried("spine", "chest")
record("body-ready", 4, UPPER, ready)
record("body-port", RUN_TIME, UPPER, port)
record("body-aim", 3, UPPER, aim)
record("body-fire", FIRE_TIME, UPPER, fire, step=1)
record("body-unsling", UNSLING_TIME, UPPER, unsling, step=1)
record("body-reload", RELOAD_TIME, UPPER, reload, step=1)
for name, keys in FALLS.items():
    fall(name, keys, RESTING[name])
fall("caught", CAUGHT)
kit.turn(rig, "hips")
rig.pose.bones["hips"].location = (0, 0, 0)
kit.animate("eyes-wander", [rig])
for frame, side, up in ((0, 0, 0), (25, 0, 0), (29, 24, 0), (60, 24, 0), (64, -22, 4), (95, -22, 4), (99, 0, -8), (120, 0, 0)):
    for end, _ in SIDES:
        kit.turn(rig, "eye" + end, x=-up, z=side).keyframe_insert("rotation_quaternion", frame=frame)
bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, 150
kit.finish()
