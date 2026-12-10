import type { File } from "../interfaces/models/File";

/** A person or space as a response nests it: its avatar id, and the File when `files` was asked. */
interface AvatarHolder {
  id?: string;
  avatarFileId?: string | null;
  avatarFile?: File | null;
}

/**
 * The incoming copy of a nested person (or space) merged over the one held,
 * so a response that didn't ask for `files` doesn't wipe an avatar the cache
 * already has:
 *
 * - an incoming `null` (a removed message's or a placeholder's blanked
 *   sender) is kept as it is: nothing is carried over;
 * - an incoming copy that has the `avatarFile` key wins, an object (the
 *   avatar as it is now) or `null` (removed);
 * - an incoming copy without the key (the response didn't ask for `files`)
 *   gets the held `avatarFile` only when it is the same person and the held
 *   File's `id` still equals the incoming `avatarFileId`. Otherwise the
 *   avatar changed and the new one wasn't sent, so none is carried over.
 */
export function keepHeldAvatar<T extends AvatarHolder>(
  incoming: T | null | undefined,
  held: AvatarHolder | null | undefined,
): T | null | undefined {
  if (!incoming) return incoming;
  if ("avatarFile" in incoming) return incoming;
  if (
    held?.avatarFile &&
    (held.id === undefined || held.id === incoming.id) &&
    incoming.avatarFileId != null &&
    held.avatarFile.id === incoming.avatarFileId
  ) {
    return { ...incoming, avatarFile: held.avatarFile };
  }
  return incoming;
}
