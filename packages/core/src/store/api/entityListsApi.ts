import { baseApi } from "./baseApi";
import { withoutNulls } from "../../utils/uploads";
import { sendableSortDir } from "../../helpers/oneWaySorts";
import { sendableTopCommentsParams } from "../../utils/topCommentsParams";
import type { PaginatedResponse } from "../../interfaces/PaginatedResponse";
import type { Entity, EntityIncludeParam } from "../../interfaces/models/Entity";
import type { ReactionType } from "../../interfaces/models/Reaction";
import type { EntityListSortByOptions, SortByReaction, SortDirection, SortType } from "../../interfaces/EntityListSortByOptions";
import { validateSortBy } from "../../interfaces/EntityListSortByOptions";
import type { TimeFrame } from "../../interfaces/TimeFrame";
import type { LocationFilters } from "../../interfaces/entity-filters/LocationFilters";
import type { MetadataFilters } from "../../interfaces/entity-filters/MetadataFilters";
import type { TitleFilters } from "../../interfaces/entity-filters/TitleFilters";
import type { ContentFilters } from "../../interfaces/entity-filters/ContentFilters";
import type { AttachmentsFilters } from "../../interfaces/entity-filters/AttachmentsFilters";
import type { KeywordsFilters } from "../../interfaces/entity-filters/KeywordsFilters";
import type { NsfwFilter } from "../../interfaces/NsfwFilter";
import { SublayError } from "../../errors/SublayError";

// Helper function to serialize objects using bracket notation (like Axios does)
const serializeObject = (obj: any, prefix = ''): Record<string, any> => {
  const params: Record<string, any> = {};

  for (const key in obj) {
    if (obj.hasOwnProperty(key)) {
      const value = obj[key];
      const paramKey = prefix ? `${prefix}[${key}]` : key;

      if (value === null || value === undefined) {
        continue;
      } else if (Array.isArray(value)) {
        value.forEach((item, index) => {
          if (item !== null && item !== undefined) {
            if (typeof item === 'object') {
              Object.assign(params, serializeObject(item, `${paramKey}[${index}]`));
            } else {
              params[`${paramKey}[${index}]`] = item;
            }
          }
        });
      } else if (typeof value === 'object') {
        Object.assign(params, serializeObject(value, paramKey));
      } else {
        params[paramKey] = value;
      }
    }
  }

  return params;
};

// Helper function to build clean query parameters
const buildQueryParams = (params: Record<string, any>): Record<string, any> => {
  const cleanParams: Record<string, any> = {};

  Object.entries(params).forEach(([key, value]) => {
    // `null` and `undefined` mean "not set": the param is left out. "Has
    // none" is the caller's explicit `"none"` (`sourceId` / `spaceId`).
    if (value === undefined || value === null) {
      return;
    }

    // Skip default values that don't need to be sent
    if (key === 'followedOnly' && value === false) {
      return;
    }

    // Serialize filter objects using bracket notation (like Axios)
    if (key.endsWith('Filters') && typeof value === 'object' && value !== null) {
      Object.assign(cleanParams, serializeObject(value, key));
    } else {
      // Include all other meaningful values as-is
      cleanParams[key] = value;
    }
  });

  return cleanParams;
};

// API parameters types
interface FetchEntitiesParams {
  projectId: string;
  page: number;
  limit: number;

  // Sort parameters
  sortBy: EntityListSortByOptions | null;
  sortByReaction?: SortByReaction;
  sortDir?: SortDirection | null;
  sortType?: SortType | null;

  // Filter parameters
  timeFrame?: TimeFrame | null;
  userId?: string | null;
  followedOnly?: boolean;
  keywordsFilters?: KeywordsFilters | null;
  locationFilters?: LocationFilters | null;
  metadataFilters?: MetadataFilters | null;
  titleFilters?: TitleFilters | null;
  contentFilters?: ContentFilters | null;
  attachmentsFilters?: AttachmentsFilters | null;
  nsfwFilter?: NsfwFilter | null;

  // Configuration parameters
  /** A source id, or `"none"` for entities with no source. `null` / left out: any source. */
  sourceId?: string | "none" | null;
  /** A space id, or `"none"` for entities in no space. `null` / left out: any space, or none. */
  spaceId?: string | "none" | null;
  include?: EntityIncludeParam | null;
  topCommentsLimit?: number | null;
  topCommentsSortByReaction?: ReactionType | null;
  spaceReputationId?: string | null;
  spaceReputationDescendants?: boolean | null;
}

interface CreateEntityParams {
  projectId: string;
  /** `null` (or an empty string) is the same as leaving it out. */
  foreignId?: string | null;
  /** `null` (or an empty string) for none. */
  title?: string | null;
  /** `null` (or an empty string) for none. */
  content?: string | null;
  attachments?: Record<string, any>[];
  keywords?: string[];
  /** `null` for none. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  sourceId?: string | null;
  /**
   * Set at creation only. Leave it out or pass `null` for none; an empty
   * string is refused.
   */
  spaceId?: string | null;
}

interface UpdateEntityParams {
  projectId: string;
  entityId: string;
  update: {
    /** `null` (or an empty string) clears it. */
    title?: string | null;
    /** `null` (or an empty string) clears it. */
    content?: string | null;
    attachments?: Record<string, any>[];
    keywords?: string[];
    /** `null` clears it. */
    location?: {
      latitude: number;
      longitude: number;
    } | null;
    metadata?: Record<string, any>;
  };
}

interface DeleteEntityParams {
  projectId: string;
  entityId: string;
}

// A list's cache tag names the source and space filters it was fetched with:
// a value, `none` (has none), or `any` (filter not set).
const listTagId = (
  projectId: string,
  sourceId: string | null | undefined,
  spaceId: string | null | undefined,
) => `${projectId}-source:${sourceId ?? "any"}-space:${spaceId ?? "any"}-LIST`;

// Extended API with entity lists endpoints
export const entityListsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Fetch paginated entities with filters
    fetchEntities: builder.query<PaginatedResponse<Entity>, FetchEntitiesParams>({
      query: ({
        projectId,
        page,
        limit,
        sortBy,
        sortByReaction,
        sortDir,
        sortType,
        timeFrame,
        sourceId,
        spaceId,
        userId,
        followedOnly,
        keywordsFilters,
        locationFilters,
        metadataFilters,
        titleFilters,
        contentFilters,
        attachmentsFilters,
        nsfwFilter,
        include,
        topCommentsLimit,
        topCommentsSortByReaction,
        spaceReputationId,
        spaceReputationDescendants
      }) => {
        if (!sortBy) {
          throw new SublayError("sortBy is required for fetching entities");
        }

        // Validate sortBy (especially for metadata.* patterns)
        validateSortBy(sortBy);

        return {
          url: `/${projectId}/entities`,
          method: "GET",
          params: buildQueryParams({
            page,
            limit,
            followedOnly,
            userId,
            sourceId,
            spaceId,
            spaceReputationId,
            spaceReputationDescendants:
              spaceReputationDescendants === null ? undefined : spaceReputationDescendants,
            sortBy,
            // The server only accepts sortByReaction with sortBy=top (400 otherwise).
            sortByReaction: sortBy === "top" ? sortByReaction : undefined,
            // The server refuses sortDir with hot / controversial.
            sortDir: sendableSortDir(sortBy, sortDir),
            sortType,
            timeFrame,
            keywordsFilters,
            metadataFilters,
            titleFilters,
            contentFilters,
            attachmentsFilters,
            locationFilters,
            nsfwFilter,
            include: include
              ? Array.isArray(include) ? include.join(',') : include
              : undefined,
            // Only with include=topComments (the server 400s them otherwise).
            ...sendableTopCommentsParams(include, topCommentsLimit, topCommentsSortByReaction),
          }),
        };
      },
      providesTags: (result, error, { projectId, sourceId, spaceId }) => [
        { type: "Entity" as const, id: listTagId(projectId, sourceId, spaceId) },
        ...(result?.data?.map(({ id }) => ({
          type: "Entity" as const,
          id,
        })) ?? []),
      ],
    }),

    // Create entity
    createEntity: builder.mutation<Entity, CreateEntityParams>({
      query: ({ projectId, ...body }) => ({
        url: `/${projectId}/entities`,
        method: "POST",
        // On a create a `null` field means the same as leaving it out.
        body: withoutNulls(body),
      }),
      // The new entity belongs in every list whose source filter matches it
      // (its own source, or `none` when it has none, plus `any`) and whose
      // space filter matches it the same way.
      invalidatesTags: (result, error, { projectId, sourceId, spaceId }) => {
        const sources = [sourceId ?? "none", null];
        const spaces = [spaceId ?? "none", null];
        return sources.flatMap((source) =>
          spaces.map((space) => ({
            type: "Entity" as const,
            id: listTagId(projectId, source, space),
          })),
        );
      },
    }),

    // Update entity
    updateEntity: builder.mutation<Entity, UpdateEntityParams>({
      query: ({ projectId, entityId, update }) => ({
        url: `/${projectId}/entities/${entityId}`,
        method: "PATCH",
        body: update,
      }),
      // Every list holding the entity provides its id tag.
      invalidatesTags: (result, error, { entityId }) => [
        { type: "Entity", id: entityId },
      ],
    }),

    // Delete entity
    deleteEntity: builder.mutation<void, DeleteEntityParams>({
      query: ({ projectId, entityId }) => ({
        url: `/${projectId}/entities/${entityId}`,
        method: "DELETE",
      }),
      // Every list holding the entity provides its id tag.
      invalidatesTags: (result, error, { entityId }) => [
        { type: "Entity", id: entityId },
      ],
    }),
  }),
});

// Export hooks for use in components
export const {
  useFetchEntitiesQuery,
  useLazyFetchEntitiesQuery,
  useCreateEntityMutation,
  useUpdateEntityMutation,
  useDeleteEntityMutation,
} = entityListsApi;

// Export for manual cache management
export const {
  fetchEntities,
  createEntity,
  updateEntity,
  deleteEntity,
} = entityListsApi.endpoints;