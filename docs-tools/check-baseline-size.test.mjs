import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { countFailures } from "./check-baseline-size.mjs";

const here = import.meta.dirname;
const baseline = JSON.parse(readFileSync(join(here, "baseline.json"), "utf8"));
const script = join(here, "check-baseline-size.mjs");

function compareWith(other) {
  const folder = mkdtempSync(join(tmpdir(), "baseline-"));
  const path = join(folder, "baseline.json");
  writeFileSync(path, JSON.stringify(other));
  try {
    execFileSync(process.execPath, [script, path], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("counts every message", () => {
  assert.equal(countFailures({ "v8/a": { word: ["x", "x"], link: ["y"] }, "v8/b": { word: ["z"] } }), 4);
  assert.equal(countFailures({}), 0);
});

test("passes when the baseline is the same or smaller, fails when it grew", () => {
  assert.equal(compareWith(baseline), true);
  assert.equal(compareWith({ ...baseline, "v8/extra": { word: ["one more"] } }), true);
  const [page] = Object.keys(baseline);
  const { [page]: _removed, ...smaller } = baseline;
  if (page) assert.equal(compareWith(smaller), false);
});
