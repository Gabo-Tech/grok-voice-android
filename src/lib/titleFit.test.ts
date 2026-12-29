import assert from "node:assert/strict";
import { nextSize } from "./titleFit.ts";

const floor = 18;
assert.equal(nextSize(30, 120, 200, floor), 30);
assert.equal(nextSize(30, 200, 200, floor), 30);
assert.equal(nextSize(30, 0, 200, floor), 30);
assert.equal(nextSize(30, 240, 200, floor), 24.8);
assert.equal(nextSize(30, 200.1, 200, floor), 29.8);
assert.equal(nextSize(30, 100000, 200, floor), floor);
assert.equal(nextSize(floor, 500, 200, floor), floor);
console.log("titleFit.test.ts ok");
