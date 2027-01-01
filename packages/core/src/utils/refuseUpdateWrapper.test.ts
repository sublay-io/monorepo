import { describe, it, expect } from "vitest";

import { refuseUpdateWrapper } from "./refuseUpdateWrapper";
import { SublayError } from "../errors/SublayError";
import { SDK_ERROR_CODES } from "../errors/sdkErrorCodes";

describe("refuseUpdateWrapper", () => {
  it("throws a SublayError with sdk/invalid-input for a wrapped update", () => {
    let caught: unknown;
    try {
      refuseUpdateWrapper("useThing", { id: "x", update: { a: 1 } }, "next to id");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SublayError);
    expect((caught as SublayError).code).toBe("sdk/invalid-input");
    expect((caught as SublayError).code).toBe(SDK_ERROR_CODES.invalidInput);
    expect((caught as SublayError).status).toBeUndefined();
    expect((caught as SublayError).message).toBe(
      "[Sublay] useThing: pass the changes next to id, not inside an `update` object.",
    );
  });

  it("lets anything without an own update key through", () => {
    expect(() => refuseUpdateWrapper("useThing", { id: "x" }, "next to id")).not.toThrow();
    expect(() => refuseUpdateWrapper("useThing", null, "next to id")).not.toThrow();
    expect(() => refuseUpdateWrapper("useThing", "update", "next to id")).not.toThrow();
  });
});

describe("SDK_ERROR_CODES", () => {
  it("is the fixed set of sdk/ codes", () => {
    expect(SDK_ERROR_CODES).toEqual({
      notSignedIn: "sdk/not-signed-in",
      invalidState: "sdk/invalid-state",
      notLoaded: "sdk/not-loaded",
      invalidInput: "sdk/invalid-input",
      inProgress: "sdk/in-progress",
      canceled: "sdk/canceled",
      sessionUserChanged: "sdk/session-user-changed",
    });
  });
});
