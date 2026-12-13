import { useCallback } from "react";
import { useViewerKey } from "../list/useViewerKey";
import useProject from "../projects/useProject";
import { useSublaySelector } from "../../store/hooks";
import { selectUser } from "../../store/slices/authSlice";
import {
  DeletedEntityInclude,
  DeletedEntityIncludeParam,
  Entity,
} from "../../interfaces/models/Entity";
import useFetchDeletedEntities from "./useFetchDeletedEntities";
import useRestoreEntity, { RestoreEntityProps } from "./useRestoreEntity";
import { useListEngine } from "../list/useListEngine";
import { pageNumberPaging } from "../list/paging";
import type { SublayError } from "../../errors/SublayError";

export interface UseFetchDeletedEntitiesWrapperProps {
  limit?: number;
  include?: DeletedEntityIncludeParam;
}

export interface UseFetchDeletedEntitiesWrapperValues {
  entities: Entity[];
  loading: boolean;
  /** The last load failure. Cleared when the next load starts; `loadMore()` retries it. */
  error: SublayError | null;
  /** Whether `loadMore()` has anything to fetch: a next page, or a load that failed. */
  hasMore: boolean;
  /**
   * Load the next page, or retry the load that failed (a failed first page
   * included). Does nothing while loading or when there is nothing more.
   * Never rejects.
   */
  loadMore: () => Promise<void>;
  /** Reload from page 1. Never rejects. */
  refetch: () => Promise<void>;
  /**
   * Restore one of the listed entities and take it out of the list (when
   * more pages remain, the list reloads from page 1 instead, so no entity is
   * skipped). Resolves with the restored entity; rejects (leaving the list as
   * it was) when the restore fails.
   */
  restoreEntity: (props: RestoreEntityProps) => Promise<Entity>;
}

/**
 * Stateful, paginated list of the signed-in user's soft-deleted entities,
 * newest deletion first. Idle while nobody is signed in.
 */
function useFetchDeletedEntitiesWrapper(
  props: UseFetchDeletedEntitiesWrapperProps = {}
): UseFetchDeletedEntitiesWrapperValues {
  const { limit = 10, include } = props;

  // `include` is flattened to the string the wire carries. An inline array is
  // a fresh reference every render; only the string goes into the reset key.
  const includeKey = Array.isArray(include) ? include.join(",") : include;

  const fetchDeletedEntities = useFetchDeletedEntities();
  const restore = useRestoreEntity();

  // A different project is a different list, and so is a different viewer.
  const { projectId } = useProject();
  const viewerId = useViewerKey();
  const signedIn = Boolean(useSublaySelector(selectUser));

  // The one request builder for every page.
  const buildParams = (page: number) => ({
    page,
    limit,
    include: includeKey
      ? (includeKey.split(",") as DeletedEntityInclude[])
      : undefined,
  });

  const list = useListEngine<Entity, number>({
    enabled: signedIn,
    resetKey: JSON.stringify([projectId, viewerId, buildParams(1)]),
    fetchPage: pageNumberPaging((page) => fetchDeletedEntities(buildParams(page))),
    errorLabel: "Failed to fetch deleted entities:",
  });

  const { setItems, refetch, hasMore } = list;
  const restoreEntity = useCallback(
    async (restoreProps: RestoreEntityProps) => {
      const restored = await restore(restoreProps);
      if (hasMore) {
        // Pages are server offsets: dropping a row locally would shift the
        // next page by one and skip an entity. Reload instead.
        void refetch();
      } else {
        // The whole list is loaded: no page left to shift.
        setItems((prev) => prev.filter((e) => e.id !== restoreProps.entityId));
      }
      return restored;
    },
    [restore, setItems, refetch, hasMore]
  );

  return {
    entities: list.items,
    loading: list.loading,
    error: list.error,
    hasMore: list.hasMore,
    loadMore: list.loadMore,
    refetch: list.refetch,
    restoreEntity,
  };
}

export default useFetchDeletedEntitiesWrapper;
