import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStableObject } from "../useStableObject";

import useFetchSpace from "./useFetchSpace";
import useFetchSpaceByShortId from "./useFetchSpaceByShortId";
import useFetchSpaceBySlug from "./useFetchSpaceBySlug";
import useFetchSpaceBreadcrumb from "./useFetchSpaceBreadcrumb";
import type { SpaceBreadcrumbEntry } from "../../interfaces/SpaceBreadcrumb";
import useUpdateSpace, { UpdateSpaceProps, mergeSpaceUpdate } from "./useUpdateSpace";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useDeleteSpace from "./useDeleteSpace";
import useJoinSpace from "./useJoinSpace";
import useLeaveSpace from "./useLeaveSpace";
import useSpacePermissions from "./useSpacePermissions";

import {
  SpaceDetailed,
  SpaceIncludeParam,
  SpaceSummary,
  SpaceWithPermissions,
} from "../../interfaces/models/Space";
import { SpaceMember, SpaceMemberStatus } from "../../interfaces/models/SpaceMember";
import { handleError } from "../../utils/handleError";
import { SublayError, toSublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { useSublaySelector } from "../../store/hooks";
import { selectUser } from "../../store/slices/authSlice";

export interface UseSpaceDataProps {
  /**
   * A space already fetched with a single-space read. A space summary (a
   * space nested in an entity, an event or a report) is not one: it lacks
   * the permissions and settings the provider reads, so pass its `spaceId`.
   */
  space?: SpaceDetailed;
  spaceId?: string | undefined | null;
  shortId?: string | undefined | null;
  slug?: string | undefined | null;
  /**
   * `"files"` brings the space's `avatarFile` and `bannerFile`, the
   * `avatarFile` of its `parentSpace` and `childSpaces`, and the `avatarFile`
   * of each visible breadcrumb entry.
   */
  include?: SpaceIncludeParam;
}

export interface UseSpaceDataValues {
  space: SpaceDetailed | null | undefined;
  setSpace: React.Dispatch<React.SetStateAction<SpaceDetailed | null | undefined>>;

  // Permissions
  isMember: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  canPost: boolean;
  canModerate: boolean;
  canRead: boolean;
  membershipStatus: SpaceMemberStatus | null;
  isPending: boolean;
  isBanned: boolean;

  // Hierarchy
  // Root first. A space above that the viewer can't see is `{ hidden: true }`.
  breadcrumb: SpaceBreadcrumbEntry[];
  parentSpace: SpaceSummary | null;
  childSpaces: SpaceSummary[];

  // Operations
  //
  // Each one rejects with a `SublayError` when it fails. Before sending:
  // `"sdk/not-signed-in"` with no signed-in user, then `"sdk/not-loaded"`
  // when no space is held yet (neither sets `error`). Otherwise the server's
  // error, which is also set as `error`. A later success of any of them
  // clears `error`. When the provider moved to another space while the
  // request was out, the action still resolves (it happened) and nothing is
  // written to the space shown now.
  /**
   * Update the space this provider holds; pass the changes alone. Resolves
   * with the updated space as the server sent it, which the provider merges
   * onto the space it shows (keeping `parentSpace` / `childSpaces`). Also
   * rejects with `"sdk/invalid-input"` when the changes are wrapped in an
   * `update` object.
   */
  updateSpace(
    changes: Omit<UpdateSpaceProps, "spaceId">
  ): Promise<SpaceWithPermissions>;
  /**
   * Delete the space this provider holds. Resolves once the server deleted
   * it; `space` becomes `undefined`.
   */
  deleteSpace: () => Promise<void>;
  /**
   * Join the space this provider holds. Resolves with the membership the
   * server sent (its `status` is `"pending"` for a space that approves
   * members), after the provider loaded the space again for the viewer's
   * standing and powers. That load is a load: its failure doesn't reject
   * the join, it sets `error` and keeps the space as it was.
   */
  joinSpace: () => Promise<SpaceMember>;
  /**
   * Leave the space this provider holds. Resolves once the viewer is no
   * longer a member (including when an earlier leave already landed), after
   * the provider loaded the space again: a space the viewer can no longer
   * see becomes `null`. A failure of that load sets `error` and doesn't
   * reject.
   */
  leaveSpace: () => Promise<void>;

  // State
  loading: boolean;
  error: SublayError | null;
}

// The `code` of a server error response, if there is one.
function errorCode(err: unknown): unknown {
  return toSublayError(err).code;
}

function useSpaceData({
  spaceId,
  shortId,
  slug,
  space: spaceProp,
  include,
}: UseSpaceDataProps): UseSpaceDataValues {
  const [space, setSpace] = useState<SpaceDetailed | undefined | null>(spaceProp);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<SublayError | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<SpaceBreadcrumbEntry[]>([]);

  // Cache to store fetched spaces keyed by unique identifier
  const spaceCache = useRef<Record<string, SpaceDetailed>>({});
  // The key (`spaceId-shortId-slug`) of a space dropped because the viewer
  // can no longer see it, so the fetch effect doesn't load it again.
  const goneKey = useRef<string | null>(null);

  // Fetch hooks
  const fetchSpace = useFetchSpace();
  const fetchSpaceByShortId = useFetchSpaceByShortId();
  const fetchSpaceBySlug = useFetchSpaceBySlug();
  const fetchSpaceBreadcrumb = useFetchSpaceBreadcrumb();

  // The actions need a signed-in user: refused before sending without one.
  const signedInId = useSublaySelector(selectUser)?.id ?? null;
  const requireSignedIn = useCallback(
    (action: string) => {
      if (!signedInId) {
        throw sdkError(
          SDK_ERROR_CODES.notSignedIn,
          `[Sublay] ${action}: no signed-in user.`
        );
      }
    },
    [signedInId]
  );

  // Operation hooks
  const updateSpaceHook = useUpdateSpace();
  const deleteSpaceHook = useDeleteSpace();
  const joinSpaceHook = useJoinSpace();
  const leaveSpaceHook = useLeaveSpace();

  // Stabilize include param to prevent infinite loops when passed as inline array
  const stableInclude = useMemo(
    () => include,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(include)]
  );

  // The breadcrumb accepts only `"files"`: pass it when the provider's
  // include has it, so the breadcrumb's spaces carry their `avatarFile` too.
  const breadcrumbInclude = useMemo(() => {
    if (!stableInclude) return undefined;
    const values = Array.isArray(stableInclude)
      ? stableInclude
      : String(stableInclude).split(",");
    return values.some((v) => v.trim() === "files") ? ("files" as const) : undefined;
  }, [stableInclude]);

  // Compute permissions: the standing flags come from the space's
  // `userStatus` / `isMember`, the powers from its `memberPermissions`, all
  // from the server.
  const permissions = useSpacePermissions({
    memberPermissions: space?.memberPermissions,
    userStatus: space?.userStatus,
    isMember: space?.isMember,
  });

  // The space held now, read after an await: an action's result lands only
  // while the hook still holds the space it was for.
  const spaceRef = useRef(space);
  spaceRef.current = space;
  const isHeld = useCallback((id: string) => spaceRef.current?.id === id, []);

  // Show a change to a space and keep the cache in step, so switching to
  // another space and back shows the change rather than the space as first
  // fetched. The change is applied to the current state (never to the space
  // captured when the action started, so a change that landed meanwhile
  // stays), and only while the hook holds that space.
  const applySpace = useCallback(
    (id: string, change: (current: SpaceDetailed) => SpaceDetailed) => {
      for (const key of Object.keys(spaceCache.current)) {
        if (spaceCache.current[key].id === id) {
          spaceCache.current[key] = change(spaceCache.current[key]);
        }
      }
      setSpace((current) => (current && current.id === id ? change(current) : current));
    },
    []
  );

  // Handle space update
  const handleUpdateSpace = useCallback(
    async (
      changes: Omit<UpdateSpaceProps, "spaceId">
    ): Promise<SpaceWithPermissions> => {
      requireSignedIn("updateSpace");
      if (!space) {
        throw sdkError(
          SDK_ERROR_CODES.notLoaded,
          "[Sublay] updateSpace: no space is loaded yet."
        );
      }
      refuseUpdateWrapper("useSpace().updateSpace", changes, "as the argument itself");
      const id = space.id;
      let newSpace: SpaceWithPermissions;
      try {
        newSpace = await updateSpaceHook({ ...changes, spaceId: id });
      } catch (err) {
        const error = toSublayError(err);
        if (isHeld(id)) setError(error);
        throw error;
      }
      if (isHeld(id)) setError(null);
      // The response is the space with the caller's standing and powers,
      // but without `parentSpace` / `childSpaces`: keep those from the
      // current state (and a held image only while it is still the
      // space's).
      applySpace(id, (current) => mergeSpaceUpdate(current, newSpace));
      return newSpace;
    },
    [space, requireSignedIn, updateSpaceHook, applySpace, isHeld]
  );

  // Handle space delete
  const handleDeleteSpace = useCallback(async (): Promise<void> => {
    requireSignedIn("deleteSpace");
    if (!space) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] deleteSpace: no space is loaded yet."
      );
    }
    const id = space.id;
    try {
      await deleteSpaceHook({ spaceId: id });
    } catch (err) {
      const error = toSublayError(err);
      if (isHeld(id)) setError(error);
      throw error;
    }
    // Out of the cache, so the fetch effect doesn't show the deleted space
    // again from it.
    for (const key of Object.keys(spaceCache.current)) {
      if (spaceCache.current[key].id === id) delete spaceCache.current[key];
    }
    if (isHeld(id)) {
      setError(null);
      // Nor load it again.
      goneKey.current = `${spaceId ?? ""}-${shortId ?? ""}-${slug ?? ""}`;
    }
    setSpace((current) => (current && current.id === id ? undefined : current));
  }, [space, requireSignedIn, deleteSpaceHook, isHeld, spaceId, shortId, slug]);

  // Load the space again after a membership change, the way the hook loads it
  // by id: the viewer's standing and powers from the server (never guessed
  // from the membership), the member count and the hierarchy, all as they
  // are now. A load: it never rejects. A failure sets `error` (while the
  // hook still holds that space) and keeps the space as it was.
  const refreshSpace = useCallback(
    async (id: string): Promise<void> => {
      try {
        const fresh = await fetchSpace({ spaceId: id, include: stableInclude });
        applySpace(id, () => fresh);
      } catch (err) {
        // A space the viewer can no longer see (a private space just left)
        // answers exactly like one that doesn't exist: drop it.
        if (errorCode(err) === "space/not-found") {
          for (const key of Object.keys(spaceCache.current)) {
            if (spaceCache.current[key].id === id) delete spaceCache.current[key];
          }
          if (isHeld(id)) {
            goneKey.current = `${spaceId ?? ""}-${shortId ?? ""}-${slug ?? ""}`;
          }
          setSpace((current) => (current && current.id === id ? null : current));
          return;
        }
        handleError(err, "Failed to refresh space");
        if (isHeld(id)) setError(toSublayError(err));
      }
    },
    [fetchSpace, stableInclude, applySpace, isHeld, spaceId, shortId, slug]
  );

  // Handle join space
  const handleJoinSpace = useCallback(async (): Promise<SpaceMember> => {
    requireSignedIn("joinSpace");
    if (!space) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] joinSpace: no space is loaded yet."
      );
    }
    const id = space.id;
    let membership: SpaceMember;
    try {
      // A repeat join (an earlier one landed but its reload failed) answers
      // 200 with the existing membership, so it reloads the space like a
      // fresh join and the flags catch up.
      membership = await joinSpaceHook({ spaceId: id });
    } catch (err) {
      const error = toSublayError(err);
      if (isHeld(id)) setError(error);
      throw error;
    }
    if (isHeld(id)) setError(null);
    await refreshSpace(id);
    return membership;
  }, [space, requireSignedIn, joinSpaceHook, refreshSpace, isHeld]);

  // Handle leave space
  const handleLeaveSpace = useCallback(async (): Promise<void> => {
    requireSignedIn("leaveSpace");
    if (!space) {
      throw sdkError(
        SDK_ERROR_CODES.notLoaded,
        "[Sublay] leaveSpace: no space is loaded yet."
      );
    }
    const id = space.id;
    try {
      await leaveSpaceHook({ spaceId: id });
    } catch (err) {
      // Shown as an active member but no longer one (an earlier leave landed
      // but its reload failed): load the space so the flags catch up. A
      // pending, banned or rejected member gets the same code as a real
      // refusal, so it stays an error. A private space answers that same
      // leave with `space/not-found` (the viewer can no longer see it), as
      // does a space that was deleted: load it so it drops. Both count as
      // done: the leave resolves.
      if (
        !(
          (errorCode(err) === "space/membership-required" &&
            space.userStatus === "active") ||
          errorCode(err) === "space/not-found"
        )
      ) {
        const error = toSublayError(err);
        if (isHeld(id)) setError(error);
        throw error;
      }
    }
    if (isHeld(id)) setError(null);
    await refreshSpace(id);
  }, [space, requireSignedIn, leaveSpaceHook, refreshSpace, isHeld]);

  // Fetch space effect
  useEffect(() => {
    const handleFetchSpace = async () => {
      if (!spaceId && !shortId && !slug) return;

      // If space is already loaded with matching ID, skip fetch
      if (space && spaceId && space.id === spaceId) return;
      if (space && shortId && space.shortId === shortId) return;
      if (space && slug && space.slug === slug) return;

      const uniqueKey = `${spaceId ?? ""}-${shortId ?? ""}-${slug ?? ""}`;

      // A space dropped after the viewer lost access stays dropped until the
      // hook is pointed at another space.
      if (goneKey.current === uniqueKey) return;
      goneKey.current = null;

      // If we have a cached space, update the state and exit
      if (spaceCache.current[uniqueKey]) {
        setSpace(spaceCache.current[uniqueKey]);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        let fetchedSpace: SpaceDetailed | null = null;

        if (spaceId) {
          fetchedSpace = await fetchSpace({ spaceId, include: stableInclude });
        } else if (shortId) {
          fetchedSpace = await fetchSpaceByShortId({ shortId, include: stableInclude });
        } else if (slug) {
          fetchedSpace = await fetchSpaceBySlug({ slug, include: stableInclude });
        }

        if (fetchedSpace) {
          // Store the fetched space in cache
          spaceCache.current[uniqueKey] = fetchedSpace;
          setSpace(fetchedSpace);
        } else {
          setSpace(null);
        }
      } catch (err) {
        handleError(err, "Failed to fetch space");
        setError(toSublayError(err));
        setSpace(null);
      } finally {
        setLoading(false);
      }
    };

    handleFetchSpace();
  }, [
    fetchSpace,
    fetchSpaceByShortId,
    fetchSpaceBySlug,
    spaceId,
    shortId,
    slug,
    space,
    stableInclude,
  ]);

  // Fetch breadcrumb effect
  useEffect(() => {
    const handleFetchBreadcrumb = async () => {
      if (!space?.id) {
        setBreadcrumb([]);
        return;
      }

      try {
        const { data: breadcrumbEntries } = await fetchSpaceBreadcrumb({
          spaceId: space.id,
          include: breadcrumbInclude,
        });
        setBreadcrumb(breadcrumbEntries);
      } catch (err) {
        // Breadcrumb is not critical, just log the error
        handleError(err, "Failed to fetch space breadcrumb");
        setBreadcrumb([]);
      }
    };

    handleFetchBreadcrumb();
  }, [space?.id, fetchSpaceBreadcrumb, breadcrumbInclude]);

  // Update space when prop changes
  // Stable while its content is the same, so an object created again on every
  // render (an inline `space={{ ... }}`) isn't a change.
  const stableSpaceProp = useStableObject(spaceProp);
  useEffect(() => {
    if (stableSpaceProp) setSpace(stableSpaceProp);
  }, [stableSpaceProp]);

  return {
    space,
    setSpace,

    // Permissions
    isMember: permissions.isMember,
    isAdmin: permissions.isAdmin,
    isModerator: permissions.isModerator,
    canPost: permissions.canPost,
    canModerate: permissions.canModerate,
    canRead: permissions.canRead,
    membershipStatus: space?.userStatus ?? null,
    isPending: permissions.isPending,
    isBanned: permissions.isBanned,

    // Hierarchy
    breadcrumb,
    parentSpace: space?.parentSpace || null,
    childSpaces: space?.childSpaces || [],

    // Operations
    updateSpace: handleUpdateSpace,
    deleteSpace: handleDeleteSpace,
    joinSpace: handleJoinSpace,
    leaveSpace: handleLeaveSpace,

    // State
    loading,
    error,
  };
}

export default useSpaceData;
