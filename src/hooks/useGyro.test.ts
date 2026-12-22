import { describe, expect, it, beforeEach } from "bun:test";
import "../testSetup";
import { GYRO_SMOOTHING_MS } from "@wodzik/cubecore/render";
import { gyroSmoothingMs, readGyroSmoothing, setGyroSmoothing } from "./useGyro";

describe("gyro smoothing setting", () => {
  beforeEach(() => localStorage.clear());

  it("Normal (cubecore's default) unless set; an unknown value is Normal too", () => {
    expect(readGyroSmoothing()).toBe("normal");
    expect(gyroSmoothingMs()).toBe(GYRO_SMOOTHING_MS);
    localStorage.setItem("nact_gyro_smoothing", "wobbly");
    expect(readGyroSmoothing()).toBe("normal");
  });

  it("kept, and Off snaps", () => {
    setGyroSmoothing("off");
    expect(readGyroSmoothing()).toBe("off");
    expect(gyroSmoothingMs()).toBe(0);
    setGyroSmoothing("strong");
    expect(gyroSmoothingMs()).toBeGreaterThan(GYRO_SMOOTHING_MS);
  });
});
