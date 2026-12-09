import { SublayHttpClient } from "../../core/client";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import {
  CollectionEntityIncludeParam,
  Entity,
  TopCommentsParams,
} from "../../interfaces/Entity";
import { PaginatedResponse } from "../../interfaces/IPaginatedResponse";
import { reactionForTopSort } from "../../core/filterParams";

export interface FetchCollectionEntitiesBaseProps extends TopCommentsParams {
  collectionId: string;
  actingUserId: string;
  page?: number;
  limit?: number;
  /**
   * The entity-list sorts (`metadata.<prop>` sorts by a metadata field), plus
   * `addedAt`: when each entity was added to the collection. Left out:
   * `"addedAt"` (most recently saved first).
   */
  sortBy?:
    | "createdAt"
    | "addedAt"
    | "top"
    | "hot"
    | "controversial"
    | `metadata.${string}`;
  /** How a `metadata.<prop>` sort compares values (server default: "auto"). */
  sortType?: "auto" | "numeric" | "text" | "boolean" | "timestamp";
  /** Which reaction `top` ranks by (server default: "upvote"). With `sortBy: "top"` only; not sent with any other sort. */
  sortByReaction?:
    | "upvote"
    | "downvote"
    | "like"
    | "love"
    | "wow"
    | "sad"
    | "angry"
    | "funny";
  sortDir?: "asc" | "desc";
  /** Associations to populate (no "saved": every item in a collection is saved). */
  include?: CollectionEntityIncludeParam;
}

/** `sortDir` is not accepted with `sortBy: "hot"` or `"controversial"`. */
export type FetchCollectionEntitiesProps = WithOneWaySortDir<FetchCollectionEntitiesBaseProps>;

export async function fetchCollectionEntities(
  client: SublayHttpClient,
  data: FetchCollectionEntitiesProps
): Promise<PaginatedResponse<Entity>> {
  const { collectionId, include, sortByReaction, ...rest } = data;
  const params = {
    ...rest,
    // Only with sortBy=top: the server refuses it with any other sort.
    sortByReaction: reactionForTopSort(rest.sortBy, sortByReaction),
    ...(include !== undefined
      ? { include: Array.isArray(include) ? include.join(",") : include }
      : {}),
  };
  const response = await client.projectInstance.get<PaginatedResponse<Entity>>(
    `/collections/${collectionId}/entities`,
    { params }
  );
  return response.data;
}
