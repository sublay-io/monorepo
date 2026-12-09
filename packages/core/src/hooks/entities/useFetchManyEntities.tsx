import { useCallback } from "react";
import type { WithOneWaySortDir } from "../../interfaces/OneWaySortParams";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import { sendableTopCommentsParams } from "../../utils/topCommentsParams";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import {
  Entity,
  EntityIncludeParam,
  TopCommentsParams,
} from "../../interfaces/models/Entity";
import { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import { EntityListSortByOptions, SortByReaction, SortDirection, SortType } from "../../interfaces/EntityListSortByOptions";
import { TimeFrame } from "../../interfaces/TimeFrame";
import { KeywordsFilters } from "../../interfaces/entity-filters/KeywordsFilters";
import { TitleFilters } from "../../interfaces/entity-filters/TitleFilters";
import { ContentFilters } from "../../interfaces/entity-filters/ContentFilters";
import { AttachmentsFilters } from "../../interfaces/entity-filters/AttachmentsFilters";
import { LocationFilters } from "../../interfaces/entity-filters/LocationFilters";
import { MetadataFilters } from "../../interfaces/entity-filters/MetadataFilters";
import { NsfwFilter } from "../../interfaces/NsfwFilter";
import { BlockedFilter } from "../../interfaces/BlockedFilter";
import { SpaceReputationContextParams } from "../../interfaces/SpaceReputation";
import { buildSpaceReputationParams } from "../../utils/spaceReputationParams";
import { SublayError } from "../../errors/SublayError";
import { serializeBracketParams } from "../../utils/bracketParams";

/**
 * Every optional field also takes `null`, meaning "not set": it is left out of
 * the request, the same as leaving it out.
 */
interface FetchManyEntitiesBaseParams
  extends SpaceReputationContextParams,
    TopCommentsParams {
  page?: number | null;
  limit?: number | null;
  sortBy?: EntityListSortByOptions | null;
  /** With `sortBy: "top"` only; dropped with any other sort. */
  sortByReaction?: SortByReaction | null;
  sortDir?: SortDirection | null;
  sortType?: SortType | null;
  timeFrame?: TimeFrame | null;
  /** Only entities from this source, or `"none"` for entities with no source. Left out: any source. */
  sourceId?: string | "none" | null;
  /** Only entities in this space, or `"none"` for entities in no space. Left out: any space, or none. */
  spaceId?: string | "none" | null;
  userId?: string | null;
  followedOnly?: boolean | null;
  keywordsFilters?: KeywordsFilters | null;
  titleFilters?: TitleFilters | null;
  contentFilters?: ContentFilters | null;
  attachmentsFilters?: AttachmentsFilters | null;
  locationFilters?: LocationFilters | null;
  metadataFilters?: MetadataFilters | null;
  nsfwFilter?: NsfwFilter | null;
  blockedFilter?: BlockedFilter | null;
  include?: EntityIncludeParam | null;
}

/** `sortDir` is not accepted with `sortBy: "hot"` or `"controversial"`. */
type FetchManyEntitiesParams = WithOneWaySortDir<FetchManyEntitiesBaseParams>;

function useFetchManyEntities(): (params?: FetchManyEntitiesParams) => Promise<PaginatedResponse<Entity>> {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const fetchManyEntities = useCallback(
    async (params?: FetchManyEntitiesParams) => {
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      const queryParams: Record<string, any> = {};

      if (params?.page != null) queryParams.page = params.page;
      if (params?.limit != null) queryParams.limit = params.limit;
      if (params?.sortBy) queryParams.sortBy = params.sortBy;
      // The server only accepts sortByReaction with sortBy=top (400 otherwise).
      if (params?.sortByReaction && params.sortBy === "top") {
        queryParams.sortByReaction = params.sortByReaction;
      }
      const sortDir = sendableSortDir(params?.sortBy, params?.sortDir);
      if (sortDir) queryParams.sortDir = sortDir;
      if (params?.sortType) queryParams.sortType = params.sortType;
      if (params?.timeFrame) queryParams.timeFrame = params.timeFrame;
      if (params?.sourceId) queryParams.sourceId = params.sourceId;
      if (params?.spaceId) queryParams.spaceId = params.spaceId;
      if (params?.userId) queryParams.userId = params.userId;
      if (params?.followedOnly != null) queryParams.followedOnly = params.followedOnly;
      if (params?.nsfwFilter) queryParams.nsfwFilter = params.nsfwFilter;
      if (params?.blockedFilter) queryParams.blockedFilter = params.blockedFilter;
      Object.assign(
        queryParams,
        buildSpaceReputationParams({ spaceReputation: params?.spaceReputation })
      );

      if (params?.include) {
        queryParams.include = Array.isArray(params.include)
          ? params.include.join(',')
          : params.include;
      }
      // Only with include=topComments (the server 400s them otherwise).
      Object.assign(
        queryParams,
        sendableTopCommentsParams(
          params?.include,
          params?.topCommentsLimit,
          params?.topCommentsSortByReaction
        )
      );

      // Serialize complex filter objects into bracket notation
      if (params?.keywordsFilters) {
        Object.assign(queryParams, serializeBracketParams(params.keywordsFilters, 'keywordsFilters'));
      }
      if (params?.titleFilters) {
        Object.assign(queryParams, serializeBracketParams(params.titleFilters, 'titleFilters'));
      }
      if (params?.contentFilters) {
        Object.assign(queryParams, serializeBracketParams(params.contentFilters, 'contentFilters'));
      }
      if (params?.attachmentsFilters) {
        Object.assign(queryParams, serializeBracketParams(params.attachmentsFilters, 'attachmentsFilters'));
      }
      if (params?.locationFilters) {
        Object.assign(queryParams, serializeBracketParams(params.locationFilters, 'locationFilters'));
      }
      if (params?.metadataFilters) {
        Object.assign(queryParams, serializeBracketParams(params.metadataFilters, 'metadataFilters'));
      }

      const response = await axios.get<PaginatedResponse<Entity>>(
        `/${projectId}/entities`,
        {
          params: queryParams,
        }
      );

      return response.data;
    },
    [projectId, axios]
  );

  return fetchManyEntities;
}

export default useFetchManyEntities;
