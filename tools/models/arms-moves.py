"""How the player's arms move: the skeleton with its poses and no body, so it builds in seconds.

They fit any sleeves or gloves. The eye is at (0, 0, 0), looking along -Y. Each weapon has poses
of its own, named after its model.
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix, Vector

sys.path.append(os.path.dirname(__file__))
import arm_shape as arm
import kit
from arm_shape import JOINTS, SIDES

kit.start()
bpy.context.scene.render.fps = 30
rig = arm.bones()
SIGN = dict(SIDES)
FORWARD, UP = Vector((0, -1, 0)), Vector((0, 0, 1))


def rest(name):
    bone = rig.data.bones[name]
    return bone.head_local.copy(), bone.tail_local.copy()


def frame(along, palm):
    """The turn that takes a hand lying palm down, pointing forwards, to these directions."""
    along = Vector(along).normalized()
    up = -Vector(palm)
    up = (up - along * up.dot(along)).normalized()
    return Matrix(((-along).cross(up), -along, up)).transposed()


def reach(end, wrist, turned, elbow, shift=(0, 0, 0)):
    """Puts the wrist somewhere with the hand turned that way. `elbow` is where the elbow points,
    and `shift` moves the shoulder, which is never seen."""
    shoulder, bend = rest("upperarm" + end)
    pose = rig.pose.bones["upperarm" + end]
    pose.location = pose.bone.matrix_local.to_3x3().inverted() @ Vector(shift)
    last = rest("hand" + end)[0]
    first, second = (bend - shoulder).length, (last - bend).length
    way = Vector(wrist) - shoulder - Vector(shift)
    far = min(way.length, (first + second) * 0.998)
    way.normalize()
    side = Vector(elbow)
    side = (side - way * side.dot(way)).normalized()
    along = (first ** 2 + far ** 2 - second ** 2) / (2 * far)
    upper = way * along + side * math.sqrt(max(first ** 2 - along ** 2, 0))
    lower = way * far - upper
    # Upper arm and forearm keep their top as far as possible in line with the elbow's bend
    a = frame(upper, side)
    b = frame(lower, a @ Vector((0, 0, -1)))
    # Half of the turn of the hand happens along the forearm
    roll = (b.inverted() @ turned).to_quaternion()
    twist = 2 * math.atan2(roll.y, roll.w)
    twist = (twist + math.pi) % (2 * math.pi) - math.pi
    share = Matrix.Rotation(twist * 0.45, 3, "Y")
    b = b @ share
    kit.set_turn(rig, "upperarm" + end, a)
    kit.set_turn(rig, "forearm" + end, a.inverted() @ b)
    kit.set_turn(rig, "twist" + end, Matrix.Rotation(twist * 0.45, 3, "Y"))
    kit.set_turn(rig, "hand" + end, b.inverted() @ turned)


def reach_easy(end, wrist, turned, natural, strain=0.4):
    """Like `reach`, but the arm follows the hand, so the wrist never bends far. `natural` is where the
    forearm would point by itself, and `strain` how far it goes that way: 0 is in line with the hand."""
    shoulder, bend = rest("upperarm" + end)
    head, tail = rest("hand" + end)
    along = turned @ (tail - head).normalized()
    along = along.lerp(Vector(natural).normalized(), strain).normalized()
    elbow = Vector(wrist) - along * (head - bend).length
    moved = elbow + (shoulder - elbow).normalized() * (bend - shoulder).length
    reach(end, wrist, turned, elbow - (moved + Vector(wrist)) / 2, moved - shoulder)


def fingers(end, **bends):
    """Degrees each joint bends, by finger: index=(20, 40, 25), and how far it leans towards the thumb if
    there is a fourth number. For the thumb, first the turn of its
    root as (towards the palm, across the palm, roll), then its two other joints."""
    sign = SIGN[end]
    for name in JOINTS:
        if name not in bends:
            continue
        joints = bends[name]
        for i in range(3):
            head, tail = rest(f"{name}{i + 1}{end}")
            along = (tail - head).normalized()
            up = Vector((-0.55 * sign, 0.1, 0.83)).normalized() if name == "thumb" else UP
            axis = up.cross(along).normalized()
            if name == "thumb" and i == 0:
                towards, across, roll = (math.radians(v) for v in joints[0])
                turn = (Matrix.Rotation(-across * sign, 3, "Z") @ Matrix.Rotation(towards, 3, "X") @ Matrix.Rotation(roll * sign, 3, along))
            else:
                turn = Matrix.Rotation(math.radians(joints[i]), 3, axis)
                if i == 0 and len(joints) > 3:
                    turn = Matrix.Rotation(math.radians(joints[3]) * -sign, 3, UP) @ turn
            kit.set_turn(rig, f"{name}{i + 1}{end}", turn)


def draw_in(end, amount):
    """Shortens the thumb by pushing its two last joints back into the hand, in metres."""
    for joint in (2, 3):
        rig.pose.bones[f"thumb{joint}{end}"].location = (0, -amount / 2, 0)


def carry(place):
    """Puts the weapon somewhere."""
    bone = rig.pose.bones["weapon"]
    base = bone.bone.matrix_local
    bone.matrix_basis = base.inverted() @ place @ base


def held(place, wrist, along, palm):
    """Wrist and hand given as seen from the weapon."""
    turn = place.to_3x3()
    return place @ Vector(wrist), turn @ frame(along, palm)


TRIGGER = [f"index{i}_r" for i in (1, 2, 3)]


def record(name, seconds, pose, only=None, whole=False):
    """Keys the pose for every bone but the trigger finger, or for `only` these. That finger has an
    animation of its own, so that he can fire whatever the rest is doing. `whole` keys it as well,
    for moves in which that hand lets go of the grip."""
    kit.animate(name, [rig])
    frames = max(round(seconds * 30), 1)
    for number in range(frames + 1):
        pose(number / 30 if only is None else number / frames)
        for bone in rig.pose.bones:
            if (bone.name in TRIGGER and not whole) if only is None else (bone.name not in only):
                bone.matrix_basis = Matrix()  # at rest, so it is left out of this animation
                continue
            bone.keyframe_insert("rotation_quaternion", frame=number)
            if bone.name in ("weapon", "loose", "load", "bolt", "extra") or bone.name.startswith(("upperarm", "thumb")):
                bone.keyframe_insert("location", frame=number)


def ease(value, start, end):
    """From 0 to 1 while `value` goes from start to end, gently at both ends."""
    t = min(max((value - start) / (end - start), 0), 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Between two numbers, or two equal nests of them."""
    if isinstance(a, dict):
        return {key: mix(a[key], b[key], t) for key in a}
    if isinstance(a, (tuple, list, Vector)):
        return tuple(mix(x, y, t) for x, y in zip(a, b))
    return a + (b - a) * t


def spot(pose):
    """A place from ((x, y, z), (turns around x, y and z in degrees)): muzzle down, roll, to his left."""
    where, turns = pose
    return Matrix.Translation(where) @ Euler([math.radians(v) for v in turns]).to_matrix().to_4x4()


# --- Thompson ---
# Places of the gun, whose origin is in the right hand. When he aims, the tip of the front sight is
# exactly in the middle of the view, just above the leaf of the rear sight.

HOLD = ((-0.115, -0.36, -0.195), (-3, 0, 4))
LOW = ((-0.115, -0.28, -0.46), (34, -8, 14))
AIM = ((0.0, -0.293, -0.1217), (-0.74, 0, 0))
OPENED = ((-0.095, -0.37, -0.150), (-13, -24, 16))  # turned to show him the magazine

# Hands: wrist, along the fingers, palm, all as seen from what they hold; then the fingers
RIGHT = ((-0.031, 0.069, 0.025), (0.17, -0.96, -0.20), (0.97, 0.18, 0.0))
WOOD = ((0.054, -0.225, 0.029), (-0.80, -0.60, 0.04), (-0.08, 0.05, 1.0))
MAGAZINE = ((0.047, -0.056, -0.078), (-0.16, -0.90, 0.40), (-0.98, 0.15, 0.0))
GRIP_FINGERS = dict(middle=(60, 80, 42), ring=(64, 82, 44), little=(66, 80, 44), thumb=((20, -10, 60), 25, 30))
WOOD_FINGERS = dict(index=(54, 64, 34), middle=(58, 66, 36), ring=(60, 66, 36), little=(60, 60, 34), thumb=((22, 0, 0), 6, 8))
MAGAZINE_FINGERS = dict(index=(58, 62, 30), middle=(60, 64, 32), ring=(62, 64, 32), little=(62, 60, 30), thumb=((34, -4, 0), 14, 16))
OPEN_FINGERS = dict(index=(16, 20, 12), middle=(18, 22, 12), ring=(20, 24, 14), little=(22, 24, 14), thumb=((2, 10, 0), 4, 6))


def loosen(moved, part="loose"):
    """Moves a part, such as the magazine, from its place in the gun."""
    bone = rig.pose.bones[part]
    base = bone.bone.matrix_local
    bone.matrix_basis = base.inverted() @ moved @ base


def parked():
    """The gun's own bones, for work that doesn't use them."""
    for part in ("loose", "load", "bolt", "extra"):
        loosen(Matrix(), part)


def between(a, b, t):
    """A hand on its way between two (wrist, turn)."""
    return Vector(mix(a[0], b[0], t)), a[1].to_quaternion().slerp(b[1].to_quaternion(), t).to_matrix()


def follow(path, t):
    """Where something is, from [(seconds, place, whether it falls there)]."""
    if t <= path[0][0]:
        return path[0][1]
    for (start, a, _), (end, b, falls) in zip(path, path[1:]):
        if t < end:
            return mix(a, b, ((t - start) / (end - start)) ** 2 if falls else ease(t, start, end))
    return path[-1][1]


def thompson(place, magazine=Matrix(), onto=0.0, left=WOOD_FINGERS, away=(0, 0, 0), aimed=0.0):
    """Right hand round the grip, left hand under the wood with the thumb up its left side, where the
    player sees it. `magazine` is how far that is from its place in the gun, `onto` how far the left
    hand has gone from the wood (0) to the magazine (1), and `away` a detour on the way. `aimed` lifts his right
    elbow out to the side, or his wrist would bend too far."""
    carry(place)
    loosen(magazine)
    reach("_r", *held(place, *RIGHT), mix((-0.6, 0.1, -1), (-1, 0.2, -0.35), aimed), mix((0, 0.22, 0), (0, 0.33, 0.04), aimed))
    fingers("_r", **GRIP_FINGERS)
    wrist, turned = between(held(place, *WOOD), held(place @ magazine, *MAGAZINE), onto)
    reach("_l", wrist + Vector(away), turned, (0.7, 0.1, -1))
    fingers("_l", **left)


# Seconds, and where the magazine is then, seen from the gun: straight out, down to his pouch, back
SWAP = [(0.62, ((0, 0, 0), (0, 0, 0)), False), (0.86, ((0.004, 0.004, -0.115), (0, 0, 0)), False), (1.18, ((0.09, 0.16, -0.40), (-25, -10, 0)), False),
        (1.42, ((0.09, 0.16, -0.40), (-25, -10, 0)), False), (1.86, ((0.004, 0.006, -0.122), (-3, 2, 0)), False), (2.00, ((0, 0, -0.100), (0, 0, 0)), False),
        (2.12, ((0, 0, 0), (0, 0, 0)), False)]


def thompson_reload(t):
    place = mix(HOLD, OPENED, ease(t, 0.0, 0.42) - ease(t, 2.25, 2.80))
    # The gun gives when the magazine is pulled, and more when the new one is pushed home
    give = -0.006 * (ease(t, 0.60, 0.70) - ease(t, 0.72, 0.90)) + 0.013 * (ease(t, 2.05, 2.13) - ease(t, 2.14, 2.36))
    place = spot(((place[0][0], place[0][1], place[0][2] + give), (place[1][0] - give * 160, place[1][1], place[1][2])))
    onto = ease(t, 0.10, 0.48) - ease(t, 2.26, 2.66)
    grip = ease(t, 0.42, 0.60) - ease(t, 2.16, 2.32)
    loosened = ease(t, 0.05, 0.22) - ease(t, 2.48, 2.74)
    left = mix(mix(WOOD_FINGERS, OPEN_FINGERS, loosened), MAGAZINE_FINGERS, grip)
    round_it = 4 * onto * (1 - onto)  # below the gun on the way, not through it
    thompson(place, spot(follow(SWAP, t)), onto, left, (0.030 * round_it, 0, -0.045 * round_it))


def trigger(t, straight=(-16, 8, 6), resting=(4, 38, 26), pulled=(6, 50, 34)):
    """Straight along the outside of the guard, resting on the trigger half-way, pulled at the end."""
    fingers("_r", index=mix(straight, resting, min(t * 2, 1)) if t < 0.5 else mix(resting, pulled, t * 2 - 1))


RAISE, TO_AIM = 0.5, 0.3  # seconds
record("thompson-raise", RAISE, lambda t: thompson(spot(mix(LOW, HOLD, ease(t, 0, RAISE)))))
record("thompson-aim", TO_AIM, lambda t: thompson(spot(mix(HOLD, AIM, ease(t, 0, TO_AIM))), aimed=ease(t, 0, TO_AIM)))
record("thompson-reload", 2.8, thompson_reload)
record("thompson-trigger", 0.2, trigger, TRIGGER)


# --- Colt ---
# In one hand from the hip. When he aims, his left hand takes hold of his right wrist, as Fairbairn and
# Sykes taught the men of SOE. See docs/missions/vemork.md.

COLT_HOLD = ((-0.105, -0.47, -0.175), (-3, 0, 14))  # turned in, to be more in line with the forearm
COLT_LOW = ((-0.115, -0.36, -0.47), (32, 0, 12))
COLT_AIM = ((0.0, -0.470, -0.0857), (-1.05, 0, 0))
COLT_OPENED = ((-0.055, -0.40, -0.135), (-24, -26, 20))

# Fitted to the shape of the grip: palm against its back, fingers round the front, and the
# thumb under the tail at the back and along the left side. The hand points where the barrel does
COLT_RIGHT = ((-0.0317, 0.0778, -0.0018), (0.07, -0.96, -0.10), (0.97, 0.07, 0.0))
COLT_FINGERS = dict(middle=(55, 93, 37), ring=(46, 90, 38), little=(26, 74, 38), thumb=((43, -35, 58), -21, -10))
# His right wrist lies across the middle of the left palm: 7 cm from that wrist, 4.2 cm off the palm's bones
WRIST = ((0.038, 0.090, -0.076), (-0.72, -0.64, 0.24), (-0.34, 0.10, 0.93))
WRIST_FINGERS = dict(index=(44, 50, 28), middle=(48, 52, 30), ring=(50, 52, 30), little=(52, 50, 28), thumb=((26, 6, 0), 10, 12))
COLT_MAGAZINE = ((0.030, 0.062, -0.138), (-0.14, -0.42, 0.90), (-0.97, -0.10, -0.20))
COLT_MAGAZINE_FINGERS = dict(index=(52, 58, 30), middle=(60, 66, 34), ring=(66, 68, 36), little=(68, 66, 36), thumb=((30, 4, 0), 16, 18))
BESIDE = (Vector((0.21, -0.20, -0.47)), frame((-0.1, -1, 0.1), (-0.5, 0, -1)))  # his left hand, out of sight

DOWN = Vector((0, 0.26, -0.966))  # the way the magazine leaves the grip


def out(distance):
    return tuple(DOWN * distance), (0, 0, 0)


COLT_SWAP = [(0.38, out(0), False), (0.50, out(0.10), True), (0.70, ((0.05, 0.10, -0.50), (20, 0, 0)), False), (0.74, ((0.08, 0.10, -0.40), (0, 0, 0)), False),
             (1.16, ((0.006, 0.034, -0.128), (0, 0, 0)), False), (1.30, out(0.095), False), (1.50, out(0.018), False), (1.58, out(0), False)]


def colt(place, magazine=Matrix(), left=BESIDE, left_fingers=OPEN_FINGERS, press=0.0, aimed=0.0):
    """`press` moves his right thumb to the catch or the slide stop."""
    carry(place)
    loosen(magazine)
    reach_easy("_r", *held(place, *COLT_RIGHT), mix((0.32, -0.75, 0.6), (0.20, -0.75, 0.6), aimed), 0.5)
    fingers("_r", **mix(COLT_FINGERS, {**COLT_FINGERS, "thumb": ((38, -42, 58), -10, 0)}, press))
    draw_in("_r", 0.013)  # it looks long lying along the side
    reach("_l", *left, mix((0.7, 0.1, -1), (1, 0.1, -0.45), aimed))
    fingers("_l", **left_fingers)


def colt_aim(t):
    way = ease(t, 0, COLT_TO_AIM)
    place = spot(mix(COLT_HOLD, COLT_AIM, way))
    colt(place, left=between(BESIDE, held(place, *WRIST), way), left_fingers=mix(OPEN_FINGERS, WRIST_FINGERS, ease(t, COLT_TO_AIM * 0.55, COLT_TO_AIM)), aimed=way)


def colt_reload(t):
    place = mix(COLT_HOLD, COLT_OPENED, ease(t, 0.0, 0.36) - ease(t, 1.84, 2.30))
    give = 0.012 * (ease(t, 1.52, 1.59) - ease(t, 1.60, 1.80)) - 0.005 * (ease(t, 1.80, 1.84) - ease(t, 1.85, 1.98))
    place = spot(((place[0][0], place[0][1], place[0][2] + give), (place[1][0] - give * 260, place[1][1], place[1][2])))
    magazine = spot(follow(COLT_SWAP, t))
    onto = ease(t, 0.45, 0.73) - ease(t, 1.64, 1.98)
    left = between(BESIDE, held(place @ magazine, *COLT_MAGAZINE), onto)
    grip = ease(t, 0.55, 0.73) - ease(t, 1.58, 1.70)
    press = ease(t, 0.26, 0.38) - ease(t, 0.46, 0.60) + ease(t, 1.66, 1.79) - ease(t, 1.84, 2.0)
    colt(place, magazine, left, mix(OPEN_FINGERS, COLT_MAGAZINE_FINGERS, grip), press)


COLT_RAISE, COLT_TO_AIM = 0.36, 0.28
record("colt-raise", COLT_RAISE, lambda t: colt(spot(mix(COLT_LOW, COLT_HOLD, ease(t, 0, COLT_RAISE)))))
record("colt-aim", COLT_TO_AIM, colt_aim)
record("colt-reload", 2.3, colt_reload)
record("colt-trigger", 0.2, lambda t: trigger(t, (-14, 4, 4, 13), (-16, 90, 50, 15), (-12, 95, 52, 15)), TRIGGER)

draw_in("_r", 0)

# --- Rifle ---
# The Karabiner 98k. His right hand does everything while the left holds the rifle.

RIFLE_HOLD = ((-0.120, -0.330, -0.190), (-3, 0, 4))
RIFLE_LOW = ((-0.130, -0.250, -0.530), (36, -8, 14))
RIFLE_AIM = ((0.0, -0.270, -0.0830), (-0.60, 0, 0))
BOLTING = ((-0.115, -0.375, -0.200), (-5, 15, 7))  # rolled, to show him the bolt
LOADING = ((-0.085, -0.385, -0.215), (-3, 12, 11))

RIFLE_RIGHT = ((-0.044, 0.060, 0.030), (0.15, -0.84, -0.52), (0.95, 0.24, -0.10))
RIFLE_FINGERS = dict(middle=(56, 68, 38), ring=(60, 70, 40), little=(62, 68, 40), thumb=((30, 0, 60), 20, 22))
STRAIGHT = dict(index=(-10, 8, 6))
FORE = ((0.057, -0.262, -0.014), (-0.80, -0.60, 0.04), (-0.08, 0.05, 1.0))
KNOB, AXIS = Vector((-0.041, -0.096, 0.005)), Vector((0, 0, 0.052))
ON_KNOB = ((-0.093, -0.030, 0.0095), (0.35, -0.90, 0.10), (0.80, 0.35, -0.45))
KNOB_FINGERS = dict(index=(46, 62, 34), middle=(56, 70, 40), ring=(62, 72, 42), little=(64, 70, 42), thumb=((24, 0, 30), 22, 24))
ON_CLIP = ((-0.070, -0.082, 0.088), (0.32, -0.93, 0.12), (0.90, 0.32, -0.28))  # beside them, thumb on top
CLIP_FINGERS = dict(index=(24, 34, 20), middle=(30, 40, 24), ring=(38, 46, 26), little=(44, 50, 28), thumb=((42, 6, 20), 16, 18))
LIFT, THROW = 74, 0.110  # degrees and metres the bolt moves
PRESSED = 0.060  # how far the cartridges go down


def bolt_at(lift, back):
    turned = Matrix.Rotation(math.radians(LIFT * lift), 4, "Y")
    return Matrix.Translation(AXIS + Vector((0, THROW * back, 0))) @ turned @ Matrix.Translation(-AXIS)


def rifle(place, bolt=(0, 0), to_knob=0.0, to_clip=0.0, load=Matrix(), charger=Matrix(), lifted=0.0, aimed=0.0):
    """`to_knob` and `to_clip` take the right hand from the grip to the bolt and to the cartridges."""
    carry(place)
    loosen(bolt_at(*bolt), "bolt")
    loosen(load, "load")
    loosen(charger, "loose")
    # The hand follows the knob, but turns only half as far as the bolt does
    roll = Matrix.Rotation(math.radians(LIFT * bolt[0] * 0.5), 4, "Y")
    knob = bolt_at(*bolt) @ KNOB
    follows = Matrix.Translation(knob) @ roll @ Matrix.Translation(-KNOB)
    hand = between(held(place, *RIFLE_RIGHT), held(place @ follows, *ON_KNOB), to_knob)
    hand = between(hand, held(place @ load, *ON_CLIP), to_clip)
    hand = (hand[0] + Vector((-0.03, 0, 0.02)) * lifted, hand[1])
    reach("_r", *hand, mix((-0.7, 0.1, -1), (-1, 0.2, -0.35), aimed), mix(mix((0, 0.20, 0), (0.02, 0.30, 0.04), aimed), (0, 0.11, 0), to_clip))  # leaning in to load
    grip = {**RIFLE_FINGERS, **STRAIGHT}
    fingers("_r", **mix(mix(grip, KNOB_FINGERS, to_knob), CLIP_FINGERS, to_clip))
    reach("_l", *held(place, *FORE), (0.7, 0.1, -1))
    fingers("_l", **WOOD_FINGERS)


def rifle_cycle(t):
    place = spot(mix(RIFLE_HOLD, BOLTING, ease(t, 0.0, 0.24) - ease(t, 0.84, 1.14)))
    lift = ease(t, 0.22, 0.34) - ease(t, 0.74, 0.86)
    back = ease(t, 0.33, 0.50) - ease(t, 0.55, 0.75)
    to_knob = ease(t, 0.02, 0.21) - ease(t, 0.87, 1.10)
    rifle(place, (lift, back), to_knob, lifted=4 * to_knob * (1 - to_knob))


POUCH = ((-0.16, 0.22, -0.42), (0, -20, 0))
LOAD = [(0.95, POUCH, False), (1.45, ((0, 0.004, 0.034), (-6, 0, 0)), False), (1.66, ((0, 0, 0), (0, 0, 0)), False)]
FLUNG = [(2.62, ((0, 0, 0), (0, 0, 0)), False), (2.76, ((-0.05, 0.02, 0.09), (40, -70, 0)), False), (3.10, ((-0.22, 0.05, -0.50), (160, -200, 0)), True)]


def rifle_reload(t):
    place = mix(RIFLE_HOLD, LOADING, ease(t, 0.0, 0.30) - ease(t, 2.84, 3.20))
    give = 0.008 * (ease(t, 1.72, 1.86) - ease(t, 2.02, 2.22))  # the rifle gives under his thumb
    place = spot(((place[0][0], place[0][1], place[0][2] - give), (place[1][0] + give * 150, place[1][1], place[1][2])))
    lift = ease(t, 0.26, 0.38) - ease(t, 2.72, 2.84)
    back = ease(t, 0.37, 0.55) - ease(t, 2.52, 2.72)
    to_knob = ease(t, 0.03, 0.25) - ease(t, 2.86, 3.12)
    to_clip = ease(t, 0.60, 0.94) - ease(t, 2.10, 2.46)
    load = follow(LOAD, t)
    pressed = spot(mix(load, ((0, 0, -PRESSED), (0, 0, 0)), ease(t, 1.74, 2.02))) if t > 1.66 else spot(load)
    charger = spot(follow(FLUNG, t) if t > 1.66 else load)
    rifle(place, (lift, back), to_knob, to_clip, pressed, charger, lifted=4 * to_knob * (1 - to_knob) + 4 * to_clip * (1 - to_clip) * (t > 2))


RIFLE_RAISE, RIFLE_TO_AIM = 0.55, 0.32
record("rifle-raise", RIFLE_RAISE, lambda t: rifle(spot(mix(RIFLE_LOW, RIFLE_HOLD, ease(t, 0, RIFLE_RAISE)))))
record("rifle-aim", RIFLE_TO_AIM, lambda t: rifle(spot(mix(RIFLE_HOLD, RIFLE_AIM, ease(t, 0, RIFLE_TO_AIM))), aimed=ease(t, 0, RIFLE_TO_AIM)))
record("rifle-cycle", 1.15, rifle_cycle, whole=True)
record("rifle-reload", 3.2, rifle_reload, whole=True)
record("rifle-trigger", 0.2, lambda t: trigger(t, STRAIGHT["index"], (10, 44, 30), (12, 56, 38)), TRIGGER)

# --- Knife ---
# In his right fist, the blade up and turned in. His left hand stays out of sight until it is needed.

KNIFE_HOLD = ((-0.135, -0.400, -0.215), (-38, 0, 24))
KNIFE_LOW = ((-0.150, -0.280, -0.500), (-10, 0, 16))
KNIFE_FINGERS = dict(index=(62, 80, 42), middle=(66, 84, 44), ring=(68, 84, 44), little=(70, 80, 42), thumb=((44, -26, 46), 26, 30))
ALONG, PALM = Vector((0, -0.64, -0.77)), Vector((1, 0, 0))  # his hand, seen from the knife: half in line with the blade
KNIFE_RIGHT = (-ALONG * 0.078 - PALM * 0.030, ALONG, PALM)


def knife(place, left=BESIDE, left_fingers=OPEN_FINGERS, elbow=(-0.6, 0.2, -1), lean=(0, 0.05, 0), left_lean=(0, 0, 0)):
    carry(place)
    parked()
    reach("_r", *held(place, *KNIFE_RIGHT), elbow, lean)
    fingers("_r", **KNIFE_FINGERS)
    reach("_l", *left, (0.8, 0.1, -0.9), left_lean)
    fingers("_l", **left_fingers)


KNIFE_RAISE = 0.36

# --- Work without a gun ---
# Each starts and ends out of sight. What he works on is at a fixed place in front of his eyes, which
# src/game/arms/tasks.ts repeats: change them together. How he does each of these is made up.

def grip_bar(end, bar, along, palm, reach_in=0.078, off=0.031):
    """Wrist and turn of a hand closed round a bar that passes through `bar`."""
    along, palm = Vector(along).normalized(), Vector(palm).normalized()
    return Vector(bar) - along * reach_in - palm * off, frame(along, palm)


def pinch(end, spot_, along, palm, bends):
    """Wrist and turn of a hand whose thumb and forefinger meet at `spot_`."""
    fingers(end, **bends)
    bpy.context.view_layer.update()
    hand = rig.pose.bones["hand" + end]
    turned = frame(along, palm)
    tips = (rig.pose.bones["index3" + end].tail + rig.pose.bones["thumb3" + end].tail) / 2 - hand.head
    now = hand.matrix.to_3x3() @ hand.bone.matrix_local.to_3x3().inverted()
    return Vector(spot_) - turned @ (now.inverted() @ tips), turned


def hinge(part, point, degrees):
    loosen(Matrix.Translation(point) @ Matrix.Rotation(math.radians(degrees), 4, "X") @ Matrix.Translation(-Vector(point)), part)


# Cutting a chain 0.85 m ahead and 0.36 m below his eyes
BAR_FINGERS = dict(index=(60, 72, 38), middle=(64, 74, 40), ring=(66, 74, 40), little=(66, 70, 38), thumb=((52, -30, 50), 24, 26))
HANDLE, JAW = (0, -0.382, 0), 0.438
CUT_LOW = ((-0.02, -0.20, -0.62), (38, 0, 0))
CUT_READY = ((0.0, -0.32, -0.30), (5, 0, 0))
CUT_ON = ((0.0, -0.385, -0.318), (5, 0, 0))
CUT_ROLL = Matrix.Rotation(math.radians(78), 4, "Y")  # one handle to each side


def cut(t):
    push = ease(t, 0.55, 0.95) - ease(t, 2.25, 2.60)
    place = mix(mix(CUT_LOW, CUT_READY, ease(t, 0, 0.55)), CUT_ON, push)
    place = mix(place, CUT_LOW, ease(t, 2.55, 3.10))
    strain = ease(t, 1.15, 1.45) * (t < 1.95)
    shake = strain * math.sin(t * 71) * 0.0012
    jolt = ease(t, 1.95, 1.99) - ease(t, 2.0, 2.25)
    place = spot(((place[0][0] + shake, place[0][1] - 0.012 * jolt, place[0][2] - 0.014 * jolt + shake), place[1])) @ CUT_ROLL
    # Degrees each handle is open. It stops on the chain, gives a little, then snaps shut.
    opened = 13 + 6 * ease(t, 0.2, 0.6) - 9.5 * ease(t, 0.95, 1.15) - 2.5 * ease(t, 1.2, 1.94) - 7 * ease(t, 1.95, 1.985) + 5 * ease(t, 2.2, 2.6)
    carry(place)
    for up, handle, jaw, end in ((1, "loose", "bolt", "_l"), (-1, "load", "extra", "_r")):
        hinge(handle, HANDLE, up * opened)
        hinge(jaw, (0, -JAW, up * 0.0135), -up * opened * 0.42)
        side = 1 if end == "_l" else -1
        turn = Matrix.Translation(HANDLE) @ Matrix.Rotation(math.radians(up * opened), 4, "X") @ Matrix.Translation(-Vector(HANDLE))
        bar = place @ turn @ Vector((0, 0.035, up * 0.068))
        reach(end, *grip_bar(end, bar, (-0.62 * side, -0.76, 0.02), (-0.45 * side, 0, -0.89)), (0.9 * side, 0.1, -0.7), (0, 0.10, 0))
        fingers(end, **BAR_FINGERS)


# Pressing a charge onto something 0.60 m ahead and 0.34 m below his eyes. It lies across his view.
CHARGE_LOW = ((-0.06, -0.26, -0.62), (0, 0, 78))
CHARGE_SEEN = ((0.0, -0.44, -0.30), (0, 24, 90))
CHARGE_ON = ((0.0, -0.578, -0.34), (0, 0, 90))
CRADLE = dict(index=(30, 38, 22), middle=(34, 42, 24), ring=(38, 44, 26), little=(40, 44, 26), thumb=((26, 6, 0), 12, 16))
PRESSING = dict(index=(8, 14, 10), middle=(10, 16, 10), ring=(12, 18, 12), little=(14, 20, 12), thumb=((12, 14, 0), 6, 8))


def place_charge(t):
    onto = ease(t, 0.85, 1.35)
    place = mix(mix(CHARGE_LOW, CHARGE_SEEN, ease(t, 0, 0.60)), CHARGE_ON, onto)
    press = 0.004 * (ease(t, 1.45, 1.60) - ease(t, 1.75, 1.95) + ease(t, 2.35, 2.5) - ease(t, 2.6, 2.75))
    place = spot(((place[0][0], place[0][1] - press, place[0][2]), place[1]))
    carry(place)
    parked()
    leaving = ease(t, 2.80, 3.35)
    # Then his hands run out over it to the ends and press it down
    flat = ease(t, 1.95, 2.30)
    for side, end in ((1, "_l"), (-1, "_r")):
        middle = place @ Vector((0, 0, 0))
        hold = grip_bar(end, middle + Vector((side * 0.085, 0, 0.002)), (-0.42 * side, -0.88, 0.22), (-0.10 * side, 0.20, 0.97), 0.095, 0.034)
        smooth = grip_bar(end, middle + Vector((side * (0.07 + 0.05 * ease(t, 2.25, 2.75)), 0.018 - press, 0.012)), (-0.30 * side, -0.55, 0.78), (0.0, -0.86, -0.50), 0.115, 0.016)
        hand = between(hold, smooth, flat)
        away = (hand[0] + Vector((side * 0.10, 0.22, -0.34)), hand[1])
        hand = between(hand, away, leaving)
        back = 4 * flat * (1 - flat)
        reach(end, hand[0] + Vector((side * 0.02, 0.045, 0)) * back, hand[1], (0.8 * side, 0.1, -0.9), (side * 0.05, 0.03, -0.02))
        fingers(end, **mix(CRADLE, PRESSING, flat))


# Striking a match on the box, then holding it to a fuse 0.50 m ahead and 0.25 m below his eyes
BOX_LOW = ((0.10, -0.25, -0.55), (0, 0, 0))
BOX_AT = ((0.030, -0.335, -0.175), (-14, 24, -28))
BOX_AWAY = ((0.11, -0.30, -0.46), (0, 20, -20))
BOX_FINGERS = dict(index=(22, 30, 18), middle=(26, 32, 18), ring=(34, 38, 22), little=(42, 44, 26), thumb=((44, -4, 20), 10, 14))
PINCH = dict(index=(44, 48, 24), middle=(50, 52, 30), ring=(56, 56, 32), little=(60, 58, 34), thumb=((40, -6, 30), 14, 18))
MATCH = Vector((-0.0305, 0.023, 0.0018))  # the end he holds, before it is moved. The head is 0.047 further on
FUSE = Vector((0.0, -0.50, -0.25))


def match_at(end, head):
    """Turns and moves the match so that it runs from `end` to `head`."""
    way = (Vector(head) - Vector(end)).normalized()
    return Matrix.Translation(end) @ Vector((0, -1, 0)).rotation_difference(way).to_matrix().to_4x4()


def light(t):
    box = spot(mix(mix(BOX_LOW, BOX_AT, ease(t, 0, 0.55)), BOX_AWAY, ease(t, 1.45, 1.95)))
    carry(box)
    parked()
    # Along the striking side of the box, which faces his right hand. Seen from the box.
    ready, struck = Vector((-0.0215, 0.022, 0.006)), Vector((-0.0215, -0.030, 0.006))
    head = ready.lerp(struck, ease(t, 0.88, 1.02))
    head += Vector((-0.030, 0.012, 0.012)) * (1 - ease(t, 0.55, 0.80)) + Vector((-0.045, -0.035, 0.020)) * ease(t, 1.01, 1.22)
    slant = Vector((-0.026, 0.037, 0.012))
    head_w, end_w = box @ head, box @ (head + slant)
    # Then away from the box, upright so that it burns, and down to the fuse
    held_up = Vector((-0.045, -0.36, -0.150))
    fuse_head = FUSE + Vector((-0.004, 0.006, 0.001))
    go, down = ease(t, 1.12, 1.55), ease(t, 1.60, 2.10)
    head_w = head_w.lerp(held_up, go).lerp(fuse_head, down)
    stick = (end_w - box @ head).lerp(Vector((-0.020, 0.030, -0.030)), go).lerp(Vector((-0.024, 0.038, -0.012)), down)
    # Shaken out, and gone
    out, gone = ease(t, 2.75, 2.95), ease(t, 3.05, 3.50)
    head_w = head_w + Vector((-0.05, 0.10, 0.03)) * out + Vector((-0.10, 0.12, -0.34)) * gone
    head_w += Vector((0.020, 0, 0.008)) * math.sin((t - 2.85) * 38) * (ease(t, 2.85, 2.92) - ease(t, 3.10, 3.20))
    low = Vector((-0.10, 0.10, -0.40)) * (1 - ease(t, 0.05, 0.60))
    head_w += low
    end_w = head_w + stick.normalized() * 0.047
    moved = match_at(end_w, head_w) @ Matrix.Translation(-MATCH)
    loosen(box.inverted() @ moved)
    hand = pinch("_r", end_w.lerp(head_w, 0.12), mix((0.62, -0.74, 0.26), (0.42, -0.90, 0.10), go), mix((0.60, 0.30, -0.74), (0.70, 0.20, -0.68), go), PINCH)
    reach("_r", *hand, (-0.8, 0.1, -0.9), (0, 0.06, 0))
    hold = pinch("_l", box @ Vector((0.006, 0.002, 0.018)), box.to_3x3() @ Vector((-0.86, -0.48, 0.10)), box.to_3x3() @ Vector((0.05, 0.10, 0.99)), BOX_FINGERS)
    reach("_l", *hold, (0.8, 0.1, -0.9), (0, 0.06, 0))


# His shoulder against a door, twice. The view itself is thrown forward by the game.
FIST = dict(index=(74, 88, 50), middle=(78, 90, 50), ring=(80, 90, 50), little=(80, 86, 48), thumb=((56, -34, 50), 36, 40))
FLAT = dict(index=(-4, 10, 8), middle=(-4, 10, 8), ring=(-2, 12, 8), little=(0, 14, 10), thumb=((6, 16, 0), 6, 8))


def shove(t):
    carry(spot(((0, -0.2, -0.8), (0, 0, 0))))
    parked()
    up = ease(t, 0, 0.40) - ease(t, 1.62, 2.10)
    hit = sum(ease(t, at - 0.13, at) - ease(t, at + 0.05, at + 0.34) for at in SHOVES)
    draw = sum(ease(t, at - 0.40, at - 0.16) - ease(t, at - 0.13, at) for at in SHOVES)
    # Right forearm across his chest, left hand open against the door
    right = Vector((0.050, -0.285 - 0.030 * hit + 0.035 * draw, -0.170 + 0.015 * hit))
    left = Vector((0.215, -0.385 + 0.030 * hit + 0.015 * draw, -0.195))
    low = Vector((0, 0.12, -0.42)) * (1 - up)
    reach("_r", right + low, frame((0.93, -0.30, 0.20), (0.10, 0.80, -0.58)), (-1, -0.55, -0.15), (0.02, -0.07 - 0.05 * hit, 0.0))
    fingers("_r", **FIST)
    reach("_l", left + low, frame((-0.16, -0.30, 0.94), (0.05, -0.95, -0.30)), (0.9, 0.2, -0.7), (0, 0.02, 0))
    fingers("_l", **mix(OPEN_FINGERS, FLAT, up))


# Killing a guard from behind with the knife. He stands a little to the player's left, and moves as in "caught" in
# soldier-moves.py, which starts at SEIZED: his places below were measured there, seen from the player's eyes.
SEIZED, CUT, LET_GO = 0.25, 0.74, 1.27
THROAT = Vector((0.100, -0.550, -0.270))
# From his throat once he is pulled back
HIS_SHOULDER = [(at, Vector(THROAT) + Vector(place), False) for at, place in (
    (0, (0.168, -0.130, -0.070)), (0.08, (0.168, -0.041, -0.071)), (0.24, (0.168, 0.023, -0.082)), (0.44, (0.168, 0.057, -0.087)),
    (0.66, (0.170, 0.056, -0.088)), (0.80, (0.202, 0.034, -0.107)), (1.04, (0.255, -0.006, -0.154)))]
GRAB = dict(index=(34, 44, 24), middle=(38, 46, 26), ring=(42, 48, 28), little=(46, 48, 28), thumb=((18, 14, 0), 10, 12))


def blade(where, along, palm):
    """Places the knife: its origin in his hand, the way the blade points and the way his palm faces."""
    k = Vector(along).normalized()
    x = Vector(palm)
    x = (x - k * x.dot(k)).normalized()
    return Matrix.Translation(where) @ Matrix((x, -k, x.cross(-k))).transposed().to_4x4()


SILENCE = [
    (0.0, spot(KNIFE_HOLD)),
    (0.24, blade((-0.120, -0.510, -0.170), (0.55, -0.80, 0.25), (0.6, 0.3, -0.7))),  # past his right shoulder
    (0.46, blade(THROAT + Vector((-0.100, -0.075, 0.020)), (0.97, -0.10, 0.02), (0.1, 0.6, -0.8))),
    (0.62, blade(THROAT + Vector((-0.085, -0.016, 0.004)), (0.97, -0.05, 0.04), (0.1, 0.6, -0.8))),
    (0.72, blade(THROAT + Vector((-0.080, -0.010, 0.002)), (0.97, -0.05, 0.04), (0.1, 0.6, -0.8))),
    (0.88, blade(THROAT + Vector((-0.235, 0.010, 0.010)), (0.90, -0.42, 0.10), (0.2, 0.6, -0.8))),
    (1.04, blade((-0.190, -0.460, -0.190), (0.45, -0.80, 0.35), (0.6, 0.3, -0.7))),
    (1.35, blade((-0.180, -0.430, -0.210), (0.40, -0.75, 0.50), (0.8, 0.1, -0.5))),
    (1.95, spot(KNIFE_HOLD)),
]


def path(keys, t):
    for (start, a), (end, b) in zip(keys, keys[1:]):
        if t <= end:
            way = ease(t, start, end)
            turn = a.to_quaternion().slerp(b.to_quaternion(), way)
            return Matrix.Translation(a.translation.lerp(b.translation, way)) @ turn.to_matrix().to_4x4()
    return keys[-1][1]


def silence(t):
    place = path(SILENCE, t)
    over = ease(t, 0.05, 0.30) - ease(t, 0.95, 1.40)  # his elbow goes out, past the man's shoulder
    shoulder = Vector(follow(HIS_SHOULDER, max(t - SEIZED, 0)))
    along, palm = Vector((-0.35, -0.85, -0.10)).normalized(), Vector((-0.50, 0.10, -0.86)).normalized()  # over the top of it
    grab = shoulder - along * 0.075 - palm * 0.090, frame(along, palm)
    onto = ease(t, 0.0, SEIZED)
    gone = ease(t, LET_GO, LET_GO + 0.45)
    hand = between(BESIDE, grab, onto)
    hand = between(hand, BESIDE, gone)
    out = Vector((0.05, 0, 0)) * 4 * onto * (1 - onto)
    grip = ease(t, SEIZED - 0.05, SEIZED + 0.06) - ease(t, LET_GO - 0.06, LET_GO + 0.08)
    knife(place, (hand[0] + out, hand[1]), mix(OPEN_FINGERS, GRAB, grip), mix((-0.6, 0.2, -1), (-1, 0.35, -0.55), over),
          mix((0, 0.05, 0), (-0.04, -0.10, 0.02), over), Vector((0, -0.06, 0)) * (onto - gone))


SHOVES = (0.75, 1.45)
record("cut", 3.1, cut, whole=True)
record("place-charge", 3.35, place_charge, whole=True)
record("light-fuse", 3.5, light, whole=True)
record("shove", 2.1, shove, whole=True)
record("knife-raise", KNIFE_RAISE, lambda t: knife(spot(mix(KNIFE_LOW, KNIFE_HOLD, ease(t, 0, KNIFE_RAISE)))), whole=True)
record("silence", 1.95, silence, whole=True)
kit.finish()
