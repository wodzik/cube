import { expect, it } from "bun:test";
import { parseAlg } from "@wodzik/cubecore/core";
import { loopPosition, loopTiming } from "./cubeLoops";

it("a loop holds the start, plays each move, holds the result and starts over", () => {
  const timing = loopTiming(parseAlg("R U2"));
  expect(loopPosition(timing, 0)).toEqual({ applied: 0, progress: 0 });
  expect(loopPosition(timing, timing.starts[0] + timing.lengths[0] / 2)).toEqual({ applied: 0, progress: 0.5 });
  expect(loopPosition(timing, timing.starts[1] - 1)).toEqual({ applied: 1, progress: 0 });
  expect(loopPosition(timing, timing.total - 1)).toEqual({ applied: 2, progress: 0 });
  expect(loopPosition(timing, timing.total)).toEqual({ applied: 0, progress: 0 });
  expect(timing.lengths[1]).toBeGreaterThan(timing.lengths[0]);
});
