/**
 * Case hold (GLOSSARY): how the cube in the hands is held while a case on the screen only (Steps, Recognize) is shown
 * with its blocks at the sides. Two cubes: the case's, whose centres are where its M slice left them, and the one in
 * the hands, turned about by the M slices of the cases before. Both are held blocks down — so a turn is the case's
 * layer in the same place, whatever its centre is on either.
 */

import { FACES, FRAMES, type Frame, type State, applyMoves, parseAlg } from "@wodzik/cubecore/core";
import { blocksHomeFrame, lseEdges } from "./edgeView";
import { type Quaternion, frameQuaternion, heldAlg, inverseFrame, quaternionProduct } from "./frameView";

const frameWhere = (face: (held: (typeof FACES)[number]) => string): Frame => FRAMES.find((f) => FACES.every((h) => f.face[h] === face(h)))!;

/** Turned by less than this from upright, a cube is held that way (it is held at a tilt: ADR 9). */
const UPRIGHT = Math.cos((35 * Math.PI) / 180);

/** Which of the holds of `frame` turned about its L–R axis a cube read as `q` by the gyroscope is upright in; null: none (between two, or on its side). */
export function uprightHold(q: Quaternion, frame: Frame): Frame | null {
  return (
    FRAMES.find((f) => {
      if (f.face.R !== frame.face.R) return false;
      const h = frameQuaternion(f);
      const tilt = quaternionProduct(q, { x: -h.x, y: -h.y, z: -h.z, w: h.w });
      return tilt.w ** 2 - tilt.x ** 2 + tilt.y ** 2 - tilt.z ** 2 >= UPRIGHT;
    }) ?? null
  );
}

export interface HeldAs {
  /** How the connected cube is held … */
  cube: Frame;
  /** … where the picture is held as this. */
  picture: Frame;
  /** The cube's hold as its turns alone give it, where the gyroscope said another (`cube`): what "Reset gyro" goes by. */
  followed?: Frame;
}

export class CaseHold {
  private held: HeldAs;
  private state: State | null = null;
  /** The case's own hold now. */
  private now: Frame;
  private turned = false;

  /** `frame`: the hold with the blocks' colours down, which a cube with its centres at home is held in. */
  constructor(readonly frame: Frame) {
    this.held = { cube: frame, picture: frame };
    this.now = frame;
  }

  /** How the two were held when the case came. */
  get start(): HeldAs {
    return this.held;
  }

  /** How the cube is held now: turned from the start as the case has been. */
  get cube(): Frame {
    const back = inverseFrame(this.held.picture);
    return frameWhere((h) => this.held.cube.face[back.face[this.now.face[h]]]);
  }

  /** Another case on the screen: the cube is held on as the last one left it. */
  begin(caseState: State): HeldAs {
    const cube = this.cube;
    this.now = blocksHomeFrame(caseState, this.frame);
    this.held = { cube, picture: this.now };
    this.state = caseState;
    this.turned = false;
    return this.held;
  }

  /** The gyroscope says how the cube is held; only before the case's first turn. Whether that is another way. */
  seen(cube: Frame | null): boolean {
    if (!cube || this.turned || cube === this.held.cube) return false;
    this.held = { ...this.held, cube, followed: this.held.followed ?? this.held.cube };
    return true;
  }

  /** What the gyroscope said doesn't count (it was calibrated anew). Whether that is another hold. */
  unseen(): boolean {
    const { cube, picture, followed = cube } = this.held;
    this.held = { cube: followed, picture };
    return followed !== cube;
  }

  /** A turn the cube reports (by its centres), as the case's own. */
  turn(move: string): string {
    const back = inverseFrame(this.held.picture);
    const turn = heldAlg(parseAlg(move), frameWhere((face) => this.held.cube.face[back.face[face]]));
    this.turned = true;
    if (this.state) {
      this.state = applyMoves(this.state, turn);
      // (Between the two face turns of an M, or off the blocks: held as it last was with them.)
      if (lseEdges(this.state, this.frame)) this.now = blocksHomeFrame(this.state, this.frame);
    }
    return turn;
  }
}
