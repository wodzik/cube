/**
 * Counting cube rotations (x, y, z) in solves from the gyroscope
 * (services/gyroOrientation, logic/solveRotations): always, when the cube
 * has one — turning the gyro off (useGyro) only stops the shown cube from
 * turning. A cube whose gyroscope reads wrong can be left out (My cubes).
 */

import { useEffect, useMemo, useState } from "react";
import { listCubes, onCubesChange } from "../services/cubeRegistry";
import { useSmartCubeConnection } from "./useSmartCube";

export interface RotationCounting {
  /** Count them now: the connected cube has a gyroscope, and isn't left out. */
  active: boolean;
}

export function useRotationCounting(): RotationCounting {
  const conn = useSmartCubeConnection();
  const cubeId = conn?.cubeId ?? null;
  const session = conn?.session ?? null;
  const [cubesVersion, setCubesVersion] = useState(0);
  useEffect(() => onCubesChange(() => setCubesVersion((n) => n + 1)), []);
  const leftOut = useMemo(
    () => (cubeId ? listCubes().find((c) => c.id === cubeId)?.rotations === false : false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cubeId, cubesVersion]
  );
  return { active: !leftOut && !!session?.info.capabilities.gyroscope };
}
