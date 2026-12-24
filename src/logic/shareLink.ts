/**
 * Share links — a finished solve packed into the URL fragment
 * (`…/#s=<payload>`), so anyone can open it in a read-only preview without a
 * backend: the app is static and localStorage-only. The fragment never
 * reaches a server (no request-size limits, nothing in logs).
 *
 * Only what the preview cannot recompute is stored: the scramble, every move
 * with its time, the total time and a few flags. Stage boundaries (cross, F2L,
 * OLL, PLL …) are NOT stored — SolveAnalysis derives them from the scramble
 * and the move log.
 *
 * Payload (version 1), base64url without padding:
 *   byte    version (1)
 *   byte    flags: bit0 DNF · bits1-2 method (0 unknown, 1 CFOP, 2 Roux, 3 LBL) · bit3 moveCountOnly ·
 *           bit4 a 2x2 solve (a link made before 2x2s never has it; an app from before them refuses one that does)
 *   varint  total time, ms
 *   varint  scramble length, then that many 5-bit symbols (face×3 + [none, ', 2])
 *   varint  move count, then that many 4-bit symbols (face×2 + [none, '])
 *   varint× per move: time since the previous move, in 10 ms units (rounded on
 *           the absolute value, so rounding never accumulates)
 * Varints are unsigned LEB128. A typical 100-move solve is ~245 characters.
 *
 * Version 2 — a solve with its rotations recorded (gyroscope): the same, then
 *   byte    bit0 the scramble's grip follows the rotations
 *   alg     how the cube was held at the start
 *   varint  rotation count, then per rotation: varint raw moves since the
 *           previous one · varint time since the previous one (10 ms) · alg
 *   alg     (bit0) the scramble's grip
 * where an alg is a varint count and that many bytes (axis×3 + [none, ', 2]).
 * Without them the preview can't show the moves as they were seen: an M is
 * two face turns on the faces the cube reports. A solve without rotations is
 * still written as version 1 — and so is any solve unless asked for
 * (`rotations`: Settings → Rotations in share links), since it makes the
 * link longer.
 *
 * Decoding is strict: unknown version, truncated or trailing bytes, absurd
 * sizes and bad symbols all return null. The result is display-only data.
 */

import type { MoveRecord } from "../types/session";
import type { SolveMethod, SolveRecord } from "../types/solve";
import { collapseIdenticalMoves } from "./moveReduction";

export const SHARE_VERSION = 1;
/** With rotations. */
export const SHARE_VERSION_ROTATIONS = 2;
export const SHARE_HASH_KEY = "s";
/** Timing resolution of shared moves. */
const TICK_MS = 10;
/** The timer stopped longer than this after the last turn was stopped by hand (less: rounding, a late signal). */
const HAND_STOP_MS = 50;

// Sanity limits for DECODING (an encoded solve of any real length is far below them).
const MAX_SCRAMBLE_MOVES = 300;
const MAX_SOLVE_MOVES = 5000;
const MAX_TIME_MS = 24 * 60 * 60 * 1000;

const FACES = "URFDLB";
const METHODS: SolveMethod[] = ["unknown", "CFOP", "Roux", "LBL"];
const SCRAMBLE_TOKEN = /^([URFDLB])(2|')?$/;
const MOVE_TOKEN = /^([URFDLB])(')?$/;

export interface SharedSolve {
  record: SolveRecord;
  /** The sharer's session hid times (StoredSession.moveCountOnly) — the preview honours that. */
  moveCountOnly: boolean;
}

// ─── varints & bit packing ───

function writeVarint(out: number[], value: number): void {
  let n = Math.max(0, Math.floor(value));
  while (n >= 128) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

class Reader {
  pos = 0;
  constructor(private readonly bytes: Uint8Array) {}

  byte(): number | null {
    return this.pos < this.bytes.length ? this.bytes[this.pos++] : null;
  }

  varint(): number | null {
    let result = 0;
    let scale = 1;
    for (let i = 0; i < 6; i++) {
      const b = this.byte();
      if (b === null) return null;
      result += (b & 127) * scale;
      if (b < 128) return result;
      scale *= 128;
    }
    return null; // longer than any value we write
  }

  /** `count` values of `width` bits, packed LSB-first; consumes whole bytes. */
  packed(count: number, width: number): number[] | null {
    const needed = Math.ceil((count * width) / 8);
    if (this.pos + needed > this.bytes.length) return null;
    const values: number[] = [];
    let acc = 0;
    let bits = 0;
    let p = this.pos;
    for (let i = 0; i < count; i++) {
      while (bits < width) {
        acc |= this.bytes[p++] << bits;
        bits += 8;
      }
      values.push(acc & ((1 << width) - 1));
      acc >>= width;
      bits -= width;
    }
    this.pos += needed;
    return values;
  }

  get done(): boolean {
    return this.pos === this.bytes.length;
  }
}

function pack(out: number[], values: number[], width: number): void {
  let acc = 0;
  let bits = 0;
  for (const v of values) {
    acc |= v << bits;
    bits += width;
    while (bits >= 8) {
      out.push(acc & 255);
      acc >>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) out.push(acc & 255);
}

function toBase64Url(bytes: number[]): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// ─── rotations ───

const AXES = "xyz";
const TURNS = ["", "'", "2"];
/** Far more than a solve has; reading them back costs the square of it (cubecore heldTokens). */
const MAX_ROTATIONS = 200;
const MAX_ALG = 8;

/** A rotation alg ("", "x", "x2 y'") as symbols; null if it has anything else in it. */
function rotationSymbols(alg: string): number[] | null {
  const out: number[] = [];
  for (const token of alg.trim().split(/\s+/).filter(Boolean)) {
    const m = /^([xyz])(2'?|')?$/.exec(token);
    if (!m) return null;
    out.push(AXES.indexOf(m[1]) * 3 + (m[2] === undefined ? 0 : m[2] === "'" ? 1 : 2));
  }
  return out;
}

function writeAlg(out: number[], symbols: number[]): void {
  writeVarint(out, symbols.length);
  out.push(...symbols);
}

function readAlg(r: Reader): string | null {
  const n = r.varint();
  if (n === null || n > MAX_ALG) return null;
  const tokens: string[] = [];
  for (let i = 0; i < n; i++) {
    const s = r.byte();
    if (s === null || s > 8) return null;
    tokens.push(AXES[Math.floor(s / 3)] + TURNS[s % 3]);
  }
  return tokens.join(" ");
}

/** The rotations of a solve as the bytes after version 1's; null: none recorded, or not writable. */
function rotationBytes(record: SolveRecord): number[] | null {
  if (record.startRotation === undefined) return null;
  const start = rotationSymbols(record.startRotation);
  const grip = record.scrambleGrip === undefined ? undefined : rotationSymbols(record.scrambleGrip);
  // In the order they're read back in (heldTokens): by the move they came before, then by time.
  const rotations = (record.rotations ?? []).map((x) => ({ ...x, symbols: rotationSymbols(x.move) })).sort((a, b) => a.after - b.after || a.t - b.t);
  // Only what decodeSolve takes back: else the link is without them.
  const fits = (s: number[] | null | undefined, min = 0): s is number[] => !!s && s.length >= min && s.length <= MAX_ALG;
  if (!fits(start) || (grip !== undefined && !fits(grip)) || rotations.length > MAX_ROTATIONS) return null;
  if (rotations.some((x) => !fits(x.symbols, 1) || !Number.isInteger(x.after) || x.after < 0 || x.after > record.moves.length)) return null;
  const out: number[] = [grip ? 1 : 0];
  writeAlg(out, start);
  writeVarint(out, rotations.length);
  let [after, tick] = [0, 0];
  for (const x of rotations) {
    const at = x.after;
    // (Sorted by move first: a time can step back, and is held.)
    const now = Math.max(tick, Math.round(Math.max(0, x.t) / TICK_MS));
    writeVarint(out, at - after);
    writeVarint(out, now - tick);
    writeAlg(out, x.symbols!);
    [after, tick] = [at, now];
  }
  if (grip) writeAlg(out, grip);
  return out;
}

function readRotations(r: Reader, moveCount: number): Pick<SolveRecord, "startRotation" | "rotations" | "scrambleGrip"> | null {
  const flags = r.byte();
  if (flags === null || flags > 1) return null;
  const startRotation = readAlg(r);
  const count = r.varint();
  if (startRotation === null || count === null || count > MAX_ROTATIONS) return null;
  const rotations: NonNullable<SolveRecord["rotations"]> = [];
  let [after, tick] = [0, 0];
  for (let i = 0; i < count; i++) {
    const [moves, ticks] = [r.varint(), r.varint()];
    const move = readAlg(r);
    if (moves === null || ticks === null || !move) return null;
    after += moves;
    tick += ticks;
    if (after > moveCount) return null;
    rotations.push({ after, t: tick * TICK_MS, move });
  }
  if (!(flags & 1)) return { startRotation, rotations };
  const scrambleGrip = readAlg(r);
  return scrambleGrip === null ? null : { startRotation, rotations, scrambleGrip };
}

// ─── encode ───

export interface ShareOptions {
  moveCountOnly?: boolean;
  /** Put the solve's rotations in the link (version 2). */
  rotations?: boolean;
}

/** Why a solve can't be shared, or null if it can. Cheap enough to call while rendering. */
export function shareBlocker(record: SolveRecord): "unsupported-moves" | "no-moves" | null {
  if (record.moves.length === 0) return "no-moves";
  if (record.moves.some((m) => !MOVE_TOKEN.test(m.move))) return "unsupported-moves";
  if (record.scramble.trim().split(/\s+/).filter(Boolean).some((t) => !SCRAMBLE_TOKEN.test(t))) return "unsupported-moves";
  return null;
}

/** The base64url payload for a solve, or null if it can't be shared (see shareBlocker). */
export function encodeSolve(record: SolveRecord, options: ShareOptions = {}): string | null {
  if (shareBlocker(record) !== null) return null;

  const scramble = record.scramble.trim().split(/\s+/).filter(Boolean).map((token) => {
    const m = SCRAMBLE_TOKEN.exec(token)!;
    return FACES.indexOf(m[1]) * 3 + (m[2] === undefined ? 0 : m[2] === "'" ? 1 : 2);
  });
  const moves = record.moves.map((m) => {
    const t = MOVE_TOKEN.exec(m.move)!;
    return FACES.indexOf(t[1]) * 2 + (t[2] ? 1 : 0);
  });

  const flags = (record.isDNF ? 1 : 0) | (Math.max(0, METHODS.indexOf(record.method)) << 1) | (options.moveCountOnly ? 8 : 0) | (record.puzzle === "2x2" ? 16 : 0);
  const rotations = options.rotations ? rotationBytes(record) : null;
  const out: number[] = [rotations ? SHARE_VERSION_ROTATIONS : SHARE_VERSION, flags];
  writeVarint(out, record.timeMs);
  writeVarint(out, scramble.length);
  pack(out, scramble, 5);
  writeVarint(out, moves.length);
  pack(out, moves, 4);

  let previousTick = 0;
  for (const m of record.moves) {
    const tick = Math.max(previousTick, Math.round(Math.max(0, m.relativeMs) / TICK_MS));
    writeVarint(out, tick - previousTick);
    previousTick = tick;
  }
  if (rotations) out.push(...rotations);
  return toBase64Url(out);
}

// ─── decode ───

export function decodeSolve(payload: string): SharedSolve | null {
  const bytes = fromBase64Url(payload);
  if (!bytes) return null;
  const r = new Reader(bytes);

  const version = r.byte();
  if (version !== SHARE_VERSION && version !== SHARE_VERSION_ROTATIONS) return null;
  const flags = r.byte();
  if (flags === null || flags >= 32) return null;
  const timeMs = r.varint();
  if (timeMs === null || timeMs > MAX_TIME_MS) return null;

  const scrambleLength = r.varint();
  if (scrambleLength === null || scrambleLength > MAX_SCRAMBLE_MOVES) return null;
  const scrambleSymbols = r.packed(scrambleLength, 5);
  if (!scrambleSymbols || scrambleSymbols.some((s) => s > 17)) return null;

  const moveCount = r.varint();
  if (moveCount === null || moveCount < 1 || moveCount > MAX_SOLVE_MOVES) return null;
  const moveSymbols = r.packed(moveCount, 4);
  if (!moveSymbols || moveSymbols.some((s) => s > 11)) return null;

  const moves: MoveRecord[] = [];
  let tick = 0;
  for (let i = 0; i < moveCount; i++) {
    const delta = r.varint();
    if (delta === null) return null;
    tick += delta;
    const s = moveSymbols[i];
    const relativeMs = tick * TICK_MS;
    moves.push({ move: FACES[s >> 1] + (s & 1 ? "'" : ""), timestamp: relativeMs, relativeMs, phase: "active" });
  }
  const rotations = version === SHARE_VERSION_ROTATIONS ? readRotations(r, moveCount) : {};
  if (!rotations || !r.done) return null;

  const scrambleMoves = scrambleSymbols.map((s) => FACES[Math.floor(s / 3)] + ["", "'", "2"][s % 3]);
  const reducedMoves = collapseIdenticalMoves(moves.map((m) => m.move));
  const method = METHODS[(flags >> 1) & 3];

  return {
    moveCountOnly: (flags & 8) !== 0,
    record: {
      id: `shared-${payload.slice(0, 12)}`,
      sessionId: "shared",
      method,
      // Not in the link, but the times tell: the cube starts a solve with its first turn and ends
      // it with its last. Which hand timer it was, they don't.
      startMethod: moves[0].relativeMs > 0 ? "spacebar" : "cube-move",
      stopMethod: timeMs - moves[moves.length - 1].relativeMs > HAND_STOP_MS ? "spacebar" : "cube-solved",
      timerStartedAt: 0,
      firstMoveAt: moves[0].relativeMs,
      timeToFirstMoveMs: moves[0].relativeMs,
      endedAt: timeMs,
      timeMs,
      scramble: scrambleMoves.join(" "),
      scrambleMoves,
      moves,
      reducedMoves,
      moveCount: reducedMoves.length,
      tps: timeMs > 0 ? reducedMoves.length / (timeMs / 1000) : 0,
      cfop: [],
      roux: [],
      lbl: [],
      isDNF: (flags & 1) !== 0,
      ...(flags & 16 ? { puzzle: "2x2" as const } : {}),
      ...rotations,
    },
  };
}

// ─── URLs ───

/** `…#s=<payload>` for the current page, or null if the solve can't be shared. */
export function buildShareUrl(record: SolveRecord, options: ShareOptions = {}, base?: string): string | null {
  const payload = encodeSolve(record, options);
  if (payload === null) return null;
  const page = base ?? (typeof location !== "undefined" ? `${location.origin}${location.pathname}` : "");
  return `${page}#${SHARE_HASH_KEY}=${payload}`;
}

/** The payload of a `#s=…` location hash, or null if the hash isn't a share link. */
export function parseShareHash(hash: string): string | null {
  const m = new RegExp(`^#${SHARE_HASH_KEY}=(.+)$`).exec(hash);
  return m ? m[1] : null;
}
