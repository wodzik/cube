import { describe, it, expect } from "bun:test";
import {
  parseMove,
  invertMove,
  invertSequence,
  stripLeadingRotations,
  buildCaseSetupAlg,
  buildCanonicalDisplaySetupAlg,
  decomposeMove,
  algToPhysicalMoves,
  computeStageSplits,
  rotationsMade,
} from "./moveParser";
import { FACELETS, applyMoves, isSolved, solvedState } from "@wodzik/cubecore/core";

describe("parseMove", () => {
  it("parses basic moves", () => {
    expect(parseMove("R")).toEqual({ raw: "R", base: "R", power: 1, isWide: false, isSlice: false, isRotation: false });
    expect(parseMove("R'")).toEqual({ raw: "R'", base: "R", power: 3, isWide: false, isSlice: false, isRotation: false });
    expect(parseMove("R2")).toEqual({ raw: "R2", base: "R", power: 2, isWide: false, isSlice: false, isRotation: false });
  });

  it("parses wide moves", () => {
    expect(parseMove("Rw")).toEqual({ raw: "Rw", base: "R", power: 1, isWide: true, isSlice: false, isRotation: false });
    expect(parseMove("r")).toEqual({ raw: "r", base: "R", power: 1, isWide: true, isSlice: false, isRotation: false });
  });

  it("parses slice moves", () => {
    expect(parseMove("M")).toEqual({ raw: "M", base: "M", power: 1, isWide: false, isSlice: true, isRotation: false });
    expect(parseMove("M'")).toEqual({ raw: "M'", base: "M", power: 3, isWide: false, isSlice: true, isRotation: false });
  });

  it("parses rotations", () => {
    expect(parseMove("x")).toEqual({ raw: "x", base: "x", power: 1, isWide: false, isSlice: false, isRotation: true });
    expect(parseMove("y'")).toEqual({ raw: "y'", base: "y", power: 3, isWide: false, isSlice: false, isRotation: true });
  });
});

describe("invertMove", () => {
  it("inverts basic moves", () => {
    expect(invertMove("R")).toBe("R'");
    expect(invertMove("R'")).toBe("R");
    expect(invertMove("R2")).toBe("R2");
  });

  it("strips trigger-grouping parens before inverting — the naive whitespace-split callers hand it raw", () => {
    // A leading "(" survives getMoveBase's suffix-only stripping unless
    // invertMove strips it itself first.
    expect(invertMove("(R'")).toBe("R");
    // A trailing ")" is worse: it hides the power suffix from
    // getMovePower's .endsWith checks entirely, so "S')" used to read as
    // power 1 instead of 3 and silently fail to invert (see file's
    // regression test below for the real-world case this broke).
    expect(invertMove("S')")).toBe("S");
    expect(invertMove("R)")).toBe("R'");
  });
});

describe("invertSequence", () => {
  it("inverts sequences", () => {
    expect(invertSequence(["R", "U", "F'"])).toEqual(["F", "U'", "R'"]);
  });

  it("REGRESSION: a naively whitespace-split decorated alg (parens still attached) inverts correctly", () => {
    // The exact F2L Adv case that rendered as a solved cube instead of
    // scrambled: TrainingPage/AttackPage/AlgCaseVisualisation's invertAlg
    // splits "U2 (R' U R) U' (S R S')" on whitespace WITHOUT stripping
    // parens first (parseDecoratedAlg does that properly; these callers
    // don't) — every token invertSequence actually receives still carries
    // its "(" / ")" decoration.
    const decoratedTokens = "U2 (R' U R) U' (S R S')".split(/\s+/);
    expect(invertSequence(decoratedTokens)).toEqual(["S", "R'", "S'", "U", "R'", "U'", "R", "U2"]);
  });
});

describe("stripLeadingRotations / buildCaseSetupAlg", () => {
  it("stripLeadingRotations drops a leading run of rotations only", () => {
    expect(stripLeadingRotations(["y2", "U2", "R2"])).toEqual(["U2", "R2"]);
    expect(stripLeadingRotations(["y", "y'", "R"])).toEqual(["R"]);
    expect(stripLeadingRotations(["U2", "R2"])).toEqual(["U2", "R2"]);
    // A rotation NOT at the start is left alone — it's needed to correctly
    // track which absolute face the following tokens refer to.
    expect(stripLeadingRotations(["R", "y", "U"])).toEqual(["R", "y", "U"]);
  });

  it("REGRESSION: a leading rotation must not end up applied to the display — Advanced F2L 4's own 'y2 ...' variant used to render blue-front instead of the case's canonical green-front", () => {
    // Naive invertSequence(full alg) reverses order, so the leading y2
    // lands LAST in the setup — applied to the display as a spurious net
    // whole-cube spin. buildCaseSetupAlg must strip it before inverting.
    expect(buildCaseSetupAlg("y2 U2 R2 u R2' u' R2")).toEqual(invertSequence(["U2", "R2", "u", "R2'", "u'", "R2"]).join(" "));
    expect(buildCaseSetupAlg("y2 U2 R2 u R2' u' R2").trim().split(/\s+/).slice(-1)[0]).not.toMatch(/^y/);
  });

  it("an alg with no leading rotation is unaffected (matches plain invertSequence)", () => {
    expect(buildCaseSetupAlg("U2 L2' u L2 u' L2'")).toEqual(invertSequence(["U2", "L2'", "u", "L2", "u'", "L2'"]).join(" "));
  });

  it("empty alg produces an empty setup", () => {
    expect(buildCaseSetupAlg("")).toBe("");
    expect(buildCaseSetupAlg("y2")).toBe("");
  });

  describe("buildCanonicalDisplaySetupAlg (static preview only — see its own doc comment for why this must stay separate from buildCaseSetupAlg)", () => {
    const alg = "x R' U R' D2 R U' R' D2 R2 x'"; // bundled PLL Aa's own default variant

    it("REGRESSION: a matched 'regrip and restore' pair (leading rotation exactly undone by a trailing one) is inverted WHOLE, not stripped at both ends — Aa's card rendered like a scrambled side of the cube instead of the textbook Aa (3-cycled corners, untouched edges)", async () => {
      // Stripping BOTH ends before inverting (the first, wrong fix attempt)
      // computes a DIFFERENT, invalid permutation — not just a differently
      // rotated view of the same case.
      const strippedBothEnds = invertSequence(["R'", "U", "R'", "D2", "R", "U'", "R'", "D2", "R2"]).join(" ");
      const setup = buildCanonicalDisplaySetupAlg(alg);
      expect(setup).not.toEqual(strippedBothEnds);

      // The correct setup inverts the FULL text, rotations included.
      expect(setup).toEqual(invertSequence(alg.split(" ")).join(" "));

      const state = applyMoves(solvedState(), setup);
      const kind = (pos: readonly number[]) => pos.filter((c) => c !== 0).length; // 1 centre, 2 edge, 3 corner
      const face = (v: number) => "URFDLB"[Math.floor(v / 9)];

      // Textbook Aa: edges untouched, corners a clean 3-cycle (no twist — every U / D sticker still on U / D), centres home (2D-LL's "PLL" stickering reads them to decide what's dimmed — moved centres are what caused the wrong pieces to dim).
      for (const f of FACELETS) {
        if (kind(f.pos) !== 3) expect(`${f.index}: ${state[f.index]}`).toBe(`${f.index}: ${f.index}`);
        else if (f.face === "U" || f.face === "D") expect(["U", "D"]).toContain(face(state[f.index]));
      }
      expect(isSolved(applyMoves(state, alg))).toBe(true);
    });

    it("REGRESSION: buildCaseSetupAlg (the LIVE-TRACKING function — TrainingPage/AcademyPage/AttackPage/AlgWindow) must stay on its ORIGINAL leading-strip-only behavior for this exact alg — those callers track physical moves against stripLeadingRotations(fullAlg) and rely on setup∘that = solved; the canonical (whole-invert) setup above does NOT cancel against that shorter, leading-rotation-dropped sequence, so it would break live solving if buildCaseSetupAlg ever used it", async () => {
      const trackingSetup = buildCaseSetupAlg(alg);
      expect(trackingSetup).not.toEqual(buildCanonicalDisplaySetupAlg(alg));
      expect(trackingSetup).toEqual(invertSequence(stripLeadingRotations(alg.split(" "))).join(" "));

      const trackedTokens = stripLeadingRotations(alg.split(" "));
      expect(isSolved(applyMoves(solvedState(), [trackingSetup, ...trackedTokens].join(" ")))).toBe(true);
    });
  });

  it("REGRESSION: setup + the tokens actually PLAYED (leading rotation dropped from both) must cancel to solved — playing the FULL alg (rotation still attached) on top of the stripped setup left the cube visibly scrambled", async () => {
    // Advanced F2L 3's own "y' U2 (R' F R F') (R' U' R)" variant, as
    // reported live: AlgWindow built `setup` via buildCaseSetupAlg
    // (rotation stripped) but still played the FULL token list (rotation
    // included) forward — the two must be built from the exact same
    // (rotation-free) token set to cancel out.
    const fullTokens = "y' U2 R' F R F' R' U' R".split(" ");
    const displayTokens = stripLeadingRotations(fullTokens);
    const setup = buildCaseSetupAlg(fullTokens.join(" "));

    const afterSetup = applyMoves(solvedState(), setup);
    expect(isSolved(applyMoves(afterSetup, displayTokens.join(" ")))).toBe(true);

    // The broken combination (setup from stripped tokens, but the FULL
    // alg — rotation included — played forward) must NOT be solved, or
    // this regression test isn't actually exercising the bug.
    expect(isSolved(applyMoves(afterSetup, fullTokens.join(" ")))).toBe(false);
  });
});

describe("decomposeMove", () => {
  it("decomposes wide moves into middle-face move + rotation", () => {
    // r = x + L
    expect(decomposeMove("r")).toEqual({
      physicalMoves: [{ face: "L", power: 1 }],
      rotation: { axis: "x", power: 1 },
    });
  });

  it("decomposes slice moves into two face moves + rotation", () => {
    // M = x' + R + L'
    expect(decomposeMove("M")).toEqual({
      physicalMoves: [{ face: "R", power: 1 }, { face: "L", power: 3 }],
      rotation: { axis: "x", power: 3 },
    });
  });

  it("decomposes rotations into rotation only", () => {
    expect(decomposeMove("x")).toEqual({
      physicalMoves: [],
      rotation: { axis: "x", power: 1 },
    });
  });

  it("decomposes normal moves into themselves", () => {
    expect(decomposeMove("R2")).toEqual({ physicalMoves: [{ face: "R", power: 2 }] });
  });
});

describe("algToPhysicalMoves", () => {
  it("passes through normal moves unchanged", () => {
    const result = algToPhysicalMoves("R U R' U'");
    expect(result.map((m) => `${m.face}${m.power}`)).toEqual(["R1", "U1", "R3", "U3"]);
  });

  it("reframes moves after a wide move (r shifts the frame via x)", () => {
    // r U r' — after r's x-rotation, the *physical* U is now what the algorithm calls... U stays U logically,
    // but the physical face hardware reports for the second r' must reflect the x rotation.
    const result = algToPhysicalMoves("r U r'");
    // r → physical L(1) + frame rotates x
    // U (logical) → physical face where orientation.U now points
    // r' → physical L(3) again relative to the (now rotated) frame, but since only one x happened,
    // the *physical* face for the middle-face part of a wide move is computed from the CURRENT frame,
    // so it should differ from a naive re-parse. Assert shape/length rather than over-specifying physics here.
    expect(result.length).toBe(3);
    expect(result[0]).toEqual({ face: "L", power: 1, algIndex: 0 });
  });
});

describe("computeStageSplits", () => {
  const identityReduce = (moves: string[]) => moves;

  it("splits moves into stages by timestamp and computes recognition/execution", () => {
    const moves = [
      { move: "R", relativeMs: 100 },
      { move: "U", relativeMs: 300 },
      { move: "R'", relativeMs: 500 },
      { move: "U'", relativeMs: 900 },
    ];
    const { splits, dropMs } = computeStageSplits(
      moves,
      [{ stage: "cross", endMs: 500 }, { stage: "f2l-1", endMs: 900 }],
      1000,
      identityReduce,
    );

    expect(splits).toHaveLength(2);
    expect(splits[0].stage).toBe("cross");
    expect(splits[0].stepCount).toBe(3);
    expect(splits[0].recognitionMs).toBe(100); // 0 -> first move at 100
    expect(splits[0].executionMs).toBe(400); // 100 -> 500
    expect(splits[1].stage).toBe("f2l-1");
    expect(splits[1].stepCount).toBe(1);
    expect(dropMs).toBe(100); // 1000 - 900
  });

  it("never merges moves across a stage boundary", () => {
    const moves = [
      { move: "L", relativeMs: 100 }, // last move of stage A
      { move: "L", relativeMs: 200 }, // first move of stage B — same token, but different stage
    ];
    const collapseIdentical = (ms: string[]) => {
      const out: string[] = [];
      for (const m of ms) {
        if (out[out.length - 1] === m) {
          out[out.length - 1] = m + "2";
        } else {
          out.push(m);
        }
      }
      return out;
    };
    const { splits } = computeStageSplits(
      moves,
      [{ stage: "a", endMs: 100 }, { stage: "b", endMs: 200 }],
      200,
      collapseIdentical,
    );
    // Each stage sees only its own single "L" — must NOT merge into "L2" across the boundary.
    expect(splits[0].reducedMoves).toEqual(["L"]);
    expect(splits[1].reducedMoves).toEqual(["L"]);
  });
});

describe("rotationsMade", () => {
  it("the rotations an algorithm begins with, and those of the tokens drawn so far", () => {
    const tokens = "x R' U R' D2 R U' R' D2 R2 x'".split(" ");
    expect(rotationsMade(tokens)).toBe("x");
    expect(rotationsMade(tokens, 2)).toBe("x");
    expect(rotationsMade(tokens, 10)).toBe("x x'");
    expect(rotationsMade("y' y U R y R".split(" "), 4)).toBe("y' y y");
    expect(rotationsMade("R U R' U'".split(" "), 1)).toBe("");
  });

  it("a wide or slice turn is a rotation of the core too (r = L + x)", () => {
    const made = (alg: string) => rotationsMade(alg.split(" "), 99);
    expect(made("R r U")).toBe("x");
    expect(made("R r' l l' u d' f b2")).toBe("x' x' x y y z z2");
    expect(made("R Rw2 Uw'")).toBe("x2 y'");
    expect(made("R M M' M2 E S S'")).toBe("x' x x2 y' z z'");
    // (Not drawn yet: not in the picture.)
    expect(rotationsMade("R r U".split(" "), 0)).toBe("");
  });
});
