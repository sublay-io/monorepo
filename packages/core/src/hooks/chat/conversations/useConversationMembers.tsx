import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConversationMember,
  ConversationMemberRole,
} from "../../../interfaces/models/ConversationMember";
import type { SocketConversationMember } from "../../../types/socket";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { handleError } from "../../../utils/handleError";
import { SpaceReputationContextParams } from "../../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../../utils/spaceReputationParams";
import { SublayError, toSublayError } from "../../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../../errors/sdkErrorCodes";

export interface UseConversationMembersProps extends SpaceReputationContextParams {
  conversationId: string;
}

/** Members per page: the first load and each `loadMore()`. */
const MEMBERS_PAGE_SIZE = 50;

/**
 * `incoming` merged into the listed copy of the same member, or appended.
 * A `member:joined` row carries the member's `user` as a user summary with its
 * `avatarFile` but never a `spaceReputation`, so a merge keeps the
 * `spaceReputation` the list loaded when the incoming `user` lacks one.
 */
function mergeMember(
  prev: ConversationMember[],
  incoming: ConversationMember | SocketConversationMember
): ConversationMember[] {
  const idx = prev.findIndex((m) => m.userId === incoming.userId);
  if (idx === -1) return [...prev, incoming];
  const held = prev[idx];
  const merged: ConversationMember = { ...held, ...incoming };
  if (
    merged.user &&
    held.user &&
    merged.user !== held.user &&
    merged.user.spaceReputation === undefined &&
    held.user.spaceReputation !== undefined
  ) {
    merged.user = { ...merged.user, spaceReputation: held.user.spaceReputation };
  }
  const next = [...prev];
  next[idx] = merged;
  return next;
}

export interface UseConversationMembersValues {
  /**
   * The members loaded so far: the pages loaded, oldest first, with members
   * added live (`addMember`, `upsertMember`) at the end.
   */
  members: ConversationMember[];
  loading: boolean;
  /** The last load failure. Cleared when the next load starts; `loadMore()` retries it. */
  error: SublayError | null;
  /** Whether `loadMore()` has anything to fetch: more members, or a load that failed. */
  hasMore: boolean;
  /**
   * Loads the next page of members and appends it, or retries the load that
   * failed (a failed first page as the first page). Does nothing while a load
   * is running or when there is nothing more. Never rejects.
   */
  loadMore: () => Promise<void>;
  /** Reloads from the first page; what is loaded stays until it arrives. Never rejects. */
  refetch: () => Promise<void>;
  /** Adds the user and resolves to their member row, with its `user`. */
  addMember: ({ userId }: { userId: string }) => Promise<ConversationMember>;
  removeMember: ({ userId }: { userId: string }) => Promise<void>;
  leave: () => Promise<void>;
  /** Changes the member's role and resolves to their member row, with its `user`. */
  changeRole: ({
    userId,
    role,
  }: {
    userId: string;
    role: ConversationMemberRole;
  }) => Promise<ConversationMember>;
  /**
   * Upsert a member into the local list (for real-time socket updates). A
   * member already listed keeps its loaded `user`.
   */
  upsertMember: (member: ConversationMember | SocketConversationMember) => void;
  /** Remove a member from the local list by userId (for real-time socket updates). */
  removeMemberLocally: ({ userId }: { userId: string }) => void;
}

function useConversationMembers({
  conversationId,
  spaceReputation,
}: UseConversationMembersProps): UseConversationMembersValues {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const reputationParams = buildSpaceReputationParams({ spaceReputation });
  const reputationKey = JSON.stringify(reputationParams);

  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<SublayError | null>(null);

  // The last page loaded, and the load in flight. `generation` changes with
  // the conversation (or the reputation params), so a page that arrives for
  // the previous one is dropped.
  const pageRef = useRef(0);
  const loadingRef = useRef(false);
  const generation = useRef(0);
  // What the list currently shows. A `loadMore` / `refetch` kept from an
  // earlier render names its own conversation; it does nothing once the
  // hook shows another one.
  const queryKey = `${projectId}|${conversationId}|${reputationKey}`;
  const currentQueryKey = useRef(queryKey);
  currentQueryKey.current = queryKey;

  const fetchPage = useCallback(
    async (page: number, gen: number) => {
      loadingRef.current = true;
      setLoading(true);
      setError(null);
      try {
        // Always with files: each member's `user.avatarFile`, as the live
        // `member:joined` copy carries it.
        const params: Record<string, any> = {
          page,
          limit: MEMBERS_PAGE_SIZE,
          include: "files",
          ...reputationParams,
        };
        const response = await axios.get(
          `/${projectId}/chat/conversations/${conversationId}/members`,
          { params }
        );
        if (gen !== generation.current) return;
        const pageMembers = response.data.data as ConversationMember[];
        pageRef.current = page;
        setHasMore(Boolean(response.data.pagination?.hasMore));
        // A later page can repeat a member an earlier one (or a live update)
        // already added: merge by userId instead of appending twice.
        setMembers((prev) =>
          pageMembers.reduce((list, m) => mergeMember(list, m), page === 1 ? [] : prev)
        );
      } catch (err) {
        if (gen === generation.current) {
          handleError(err, "Failed to load conversation members");
          // `loadMore()` retries this page: the page counter didn't move.
          setError(toSublayError(err));
        }
      } finally {
        if (gen === generation.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [projectId, conversationId, reputationKey, axios] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    generation.current += 1;
    pageRef.current = 0;
    loadingRef.current = false;
    setMembers([]);
    setHasMore(false);
    setError(null);
    if (!projectId || !conversationId) {
      setLoading(false);
      return;
    }
    fetchPage(1, generation.current);
  }, [projectId, conversationId, reputationKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = useCallback(async () => {
    if (!projectId || !conversationId) return;
    if (queryKey !== currentQueryKey.current) return;
    if (loadingRef.current || !(hasMore || error !== null)) return;
    await fetchPage(pageRef.current + 1, generation.current);
  }, [projectId, conversationId, queryKey, hasMore, error, fetchPage]);

  const refetch = useCallback(async () => {
    if (!projectId || !conversationId) return;
    if (queryKey !== currentQueryKey.current) return;
    // A new generation: a page still in flight is dropped, and page 1
    // replaces the list when it arrives. The page counter restarts, so if
    // page 1 fails, `loadMore()` retries page 1.
    generation.current += 1;
    pageRef.current = 0;
    await fetchPage(1, generation.current);
  }, [projectId, conversationId, queryKey, fetchPage]);

  const addMember = useCallback(
    async ({ userId }: { userId: string }): Promise<ConversationMember> => {
      if (!projectId) throw new SublayError("No projectId available.");
      if (!conversationId) {
        throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] addMember: no conversationId.");
      }
      if (!userId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] addMember: no userId.");
      }
      try {
        const response = await axios.post(
          `/${projectId}/chat/conversations/${conversationId}/members`,
          { userId, include: ["files"] }
        );
        const newMember = response.data as ConversationMember;
        setMembers((prev) => mergeMember(prev, newMember));
        return newMember;
      } catch (err) {
        throw toSublayError(err);
      }
    },
    [projectId, conversationId, axios]
  );

  const removeMember = useCallback(
    async ({ userId }: { userId: string }): Promise<void> => {
      if (!projectId) throw new SublayError("No projectId available.");
      if (!conversationId) {
        throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] removeMember: no conversationId.");
      }
      if (!userId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] removeMember: no userId.");
      }
      try {
        await axios.delete(
          `/${projectId}/chat/conversations/${conversationId}/members/${userId}`
        );
        setMembers((prev) => prev.filter((m) => m.userId !== userId));
      } catch (err) {
        throw toSublayError(err);
      }
    },
    [projectId, conversationId, axios]
  );

  const leave = useCallback(async (): Promise<void> => {
    if (!projectId) throw new SublayError("No projectId available.");
    if (!conversationId) {
      throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] leave: no conversationId.");
    }
    try {
      await axios.delete(
        `/${projectId}/chat/conversations/${conversationId}/members/me`
      );
    } catch (err) {
      throw toSublayError(err);
    }
  }, [projectId, conversationId, axios]);

  const upsertMember = useCallback(
    (member: ConversationMember | SocketConversationMember) => {
      setMembers((prev) => mergeMember(prev, member));
    },
    []
  );

  const removeMemberLocally = useCallback(({ userId }: { userId: string }) => {
    setMembers((prev) => prev.filter((m) => m.userId !== userId));
  }, []);

  const changeRole = useCallback(
    async ({
      userId,
      role,
    }: {
      userId: string;
      role: ConversationMemberRole;
    }): Promise<ConversationMember> => {
      if (!projectId) throw new SublayError("No projectId available.");
      if (!conversationId) {
        throw sdkError(SDK_ERROR_CODES.notLoaded, "[Sublay] changeRole: no conversationId.");
      }
      if (!userId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] changeRole: no userId.");
      }
      try {
        const response = await axios.patch(
          `/${projectId}/chat/conversations/${conversationId}/members/${userId}/role`,
          { role, include: ["files"] }
        );
        const updated = response.data as ConversationMember;
        setMembers((prev) =>
          prev.some((m) => m.userId === userId) ? mergeMember(prev, updated) : prev
        );
        return updated;
      } catch (err) {
        throw toSublayError(err);
      }
    },
    [projectId, conversationId, axios]
  );

  return {
    members,
    loading,
    error,
    // A failed load is still to do: `loadMore()` retries it.
    hasMore: hasMore || error !== null,
    loadMore,
    refetch,
    addMember,
    removeMember,
    leave,
    changeRole,
    upsertMember,
    removeMemberLocally,
  };
}

export default useConversationMembers;
