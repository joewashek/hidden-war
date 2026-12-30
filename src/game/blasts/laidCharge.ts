import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';

// A charge laid by hand on something upright that faces +z. All offsets are from where it goes.
const FUSE = [[0, 0.13, 0.17], [0.015, 0.095, 0.155], [0.09, 0.015, 0.12], [0.175, -0.05, 0.06], [0.2, -0.035, 0.025], [0.175, -0.005, 0.012]] as const;

/** The way its fuse hangs, from the end held out for the match. */
export const fusePath = (charge: Vector3): CatmullRomCurve3 => new CatmullRomCurve3(FUSE.map(([x, y, z]) => new Vector3(x, y, z).add(charge)));
export const fuseEnd = (charge: Vector3): Vector3 => new Vector3(...FUSE[0]).add(charge);
/** How the hands leave the charge. */
export const LAID = {
  offset: new Vector3(0, 0, 0.005),
  turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0))),
};
