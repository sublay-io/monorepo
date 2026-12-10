import { describe, it, expect } from "vitest";
import { keepHeldAvatar } from "./heldAvatar";

const avatar = { id: "avatar-1" } as any;
const held = { id: "user-1", avatarFileId: "avatar-1", avatarFile: avatar };

describe("keepHeldAvatar", () => {
  it("keeps nothing for an incoming null (a removed message's blanked sender)", () => {
    expect(keepHeldAvatar(null, held)).toBeNull();
  });

  it("lets an incoming avatarFile win: a new File, or null once removed", () => {
    const next = { id: "user-1", avatarFileId: "avatar-2", avatarFile: { id: "avatar-2" } as any };
    expect(keepHeldAvatar(next, held)).toBe(next);
    const removed = { id: "user-1", avatarFileId: null, avatarFile: null };
    expect(keepHeldAvatar(removed, held)?.avatarFile).toBeNull();
  });

  it("carries the held avatar over when the key is absent and the avatar id is unchanged", () => {
    expect((keepHeldAvatar({ id: "user-1", avatarFileId: "avatar-1" }, held) as any)?.avatarFile).toBe(avatar);
  });

  it("carries nothing when the avatar id changed, or for another person", () => {
    expect(keepHeldAvatar({ id: "user-1", avatarFileId: "avatar-2" }, held)).not.toHaveProperty("avatarFile");
    expect(keepHeldAvatar({ id: "user-2", avatarFileId: "avatar-1" }, held)).not.toHaveProperty("avatarFile");
    expect(keepHeldAvatar({ id: "user-1", avatarFileId: null }, held)).not.toHaveProperty("avatarFile");
  });
});
