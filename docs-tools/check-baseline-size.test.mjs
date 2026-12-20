import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addedFailures, listFailures } from "./check-baseline-size.mjs";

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

test("lists every message, repeats included", () => {
  assert.equal(listFailures({ "v8/a": { word: ["x", "x"], link: ["y"] }, "v8/b": { word: ["z"] } }).length, 4);
  assert.deepEqual(listFailures({}), []);
});

test("names the new entries, even when the total didn't grow", () => {
  const before = { "v8/a": { word: ["x", "y"] } };
  assert.deepEqual(addedFailures(before, { "v8/a": { word: ["x", "z"] } }), ["v8/a  [word] z"]);
  assert.deepEqual(addedFailures(before, { "v8/a": { word: ["x", "x"] } }), ["v8/a  [word] x"]);
  assert.deepEqual(addedFailures(before, before), []);
});

test("passes when the baseline is the same or smaller, fails when it grew", () => {
  assert.equal(compareWith(baseline), true);
  assert.equal(compareWith({ ...baseline, "v8/extra": { word: ["one more"] } }), true);
  const [page] = Object.keys(baseline);
  const { [page]: _removed, ...smaller } = baseline;
  if (page) assert.equal(compareWith(smaller), false);
});
