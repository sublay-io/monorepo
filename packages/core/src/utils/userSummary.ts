import type { AuthUser, UserSummary } from "../interfaces/models/User";

/**
 * The signed-in user as a user summary, for an optimistic copy of something
 * they just wrote (a chat message, a comment). The account record carries no
 * `avatarFileId`, so it's read off its `avatarFile`.
 */
export function authUserToSummary(user: AuthUser): UserSummary {
  return {
    id: user.id,
    foreignId: user.foreignId,
    role: user.role,
    name: user.name,
    username: user.username,
    avatar: user.avatar,
    avatarFileId: user.avatarFile?.id ?? null,
    reputation: user.reputation,
    metadata: user.metadata,
    avatarFile: user.avatarFile ?? null,
  };
}
