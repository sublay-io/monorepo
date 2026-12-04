import { baseApi } from "./baseApi";
import { withoutNulls } from "../../utils/uploads";
import { buildSearchParams } from "../../utils/searchParams";
import type { SpaceSearchFields } from "../../interfaces/SpaceSearch";
import type {
  Space,
  SpaceWithPermissions,
  ReadingPermission,
  PostingPermission,
  SpaceVisibility,
} from "../../interfaces/models/Space";
import type { SpaceListSortByOptions } from "../../interfaces/SpaceListSortByOptions";
import type { PaginatedResponse } from "../../interfaces/PaginatedResponse";

// This module exists solely to back the space-list feature (`useSpaceList` /
// `useSpaceListActions`). Every other spaces operation is served by the public
// axios hooks in `hooks/spaces/` — do not add endpoints here to mirror them.

// ===== API Parameter Types =====

interface CreateSpaceParams {
  projectId: string;
  /** Required: 3–100 characters after trimming. Every space has a name. */
  name: string;
  /** `null` (or an empty string) for none. */
  slug?: string | null;
  description?: string | null;
  // No avatar/banner here: the server dropped URL-string image fields in
  // favour of multipart `avatarFile`/`bannerFile` uploads, which this RTK
  // Query layer cannot send (baseApi pins Content-Type to application/json).
  // Use `useCreateSpace` / `useUpdateSpace` to set space images.
  readingPermission?: ReadingPermission;
  postingPermission?: PostingPermission;
  visibility?: SpaceVisibility;
  requireJoinApproval?: boolean;
  metadata?: Record<string, any>;
  nsfw?: boolean;
  /**
   * Set at creation only. Leave it out or pass `null` for none (a top-level
   * space); an empty string is refused.
   */
  parentSpaceId?: string | null;
}

interface FetchSpacesParams {
  projectId: string;
  page?: number;
  limit?: number;
  sortBy?: SpaceListSortByOptions;
  sortDir?: "asc" | "desc";
  query?: string | null;
  searchFields?: SpaceSearchFields | null;
  // The directory lists public spaces only. A user's own spaces (any
  // visibility) come from `/spaces/mine` (`useFetchMySpaces`).
  /**
   * A space id (its direct sub-spaces), `"none"` for top-level spaces only,
   * or `"any"` for spaces at every level. `null` or left out: `"none"`.
   */
  parentSpaceId?: string | "none" | "any" | null;
}

interface DeleteSpaceParams {
  projectId: string;
  spaceId: string;
}

// ===== API Endpoints =====

export const spacesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Create a new space
    createSpace: builder.mutation<SpaceWithPermissions, CreateSpaceParams>({
      query: ({ projectId, ...body }) => ({
        url: `/${projectId}/spaces`,
        method: "POST",
        // On a create a `null` field means the same as leaving it out.
        body: withoutNulls(body),
      }),
      invalidatesTags: () => [{ type: "Space", id: "LIST" }],
    }),

    // Fetch many spaces (list with filters)
    fetchSpaces: builder.query<PaginatedResponse<Space>, FetchSpacesParams>({
      query: ({ projectId, ...params }) => {
        const queryParams = new URLSearchParams();

        if (params.page !== undefined) queryParams.append("page", params.page.toString());
        if (params.limit !== undefined) queryParams.append("limit", params.limit.toString());
        if (params.sortBy) queryParams.append("sortBy", params.sortBy);
        if (params.sortDir) queryParams.append("sortDir", params.sortDir);
        const search = buildSearchParams(params.query, params.searchFields);
        if (search.query) queryParams.append("query", search.query);
        if (search.searchFields) queryParams.append("searchFields", search.searchFields);
        // Top-level spaces unless a parent is named; sent on every page.
        queryParams.append("parentSpaceId", params.parentSpaceId ?? "none");

        return {
          url: `/${projectId}/spaces?${queryParams.toString()}`,
          method: "GET",
        };
      },
      providesTags: (result) => [
        { type: "Space", id: "LIST" },
        ...(result?.data?.map(({ id }) => ({ type: "Space" as const, id })) ?? []),
      ],
    }),

    // Delete space
    deleteSpace: builder.mutation<void, DeleteSpaceParams>({
      query: ({ projectId, spaceId }) => ({
        url: `/${projectId}/spaces/${spaceId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, { spaceId }) => [
        { type: "Space", id: spaceId },
        { type: "Space", id: "LIST" },
      ],
    }),
  }),
});

// Export hooks for use in components
export const {
  useCreateSpaceMutation,
  useFetchSpacesQuery,
  useLazyFetchSpacesQuery,
  useDeleteSpaceMutation,
} = spacesApi;

// Export for manual cache management
export const { createSpace, fetchSpaces, deleteSpace } = spacesApi.endpoints;
