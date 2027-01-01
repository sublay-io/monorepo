import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
  FetchBaseQueryMeta,
} from "@reduxjs/toolkit/query/react";
import { isSublayError } from "../../errors/SublayError";
import { BASE_URL } from "../../config/axios";
import { getAuthorizedToken } from "../../config/authGate";
import { serializeQueryParams } from "../../utils/queryParams";

// Type for state that includes sublay namespace
// Used by prepareHeaders to access auth token from namespaced state
interface StateWithSublay {
  sublay: {
    auth: {
      accessToken: string | null;
    };
  };
}

// Base query that uses the current project context and auth
const createBaseQuery = (): BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  {},
  FetchBaseQueryMeta
> => {
  const baseQuery = createFetchBaseQuery();
  // `prepareHeaders` rejects when the access token has expired and couldn't be
  // renewed, or the server refused the session (the user is then signed out):
  // the request isn't sent. Report that as the query's error, in the shape of
  // the refresh's own response, rather than letting RTK treat it as a crash.
  return async (args, api, extraOptions) => {
    try {
      return await baseQuery(args, api, extraOptions);
    } catch (error) {
      if (!isSublayError(error)) throw error;
      const { status, body, code, message } = error as {
        status?: number;
        body?: unknown;
        code?: string;
        message: string;
      };
      if (typeof status === "number") {
        return {
          error: { status, data: body ?? { error: message, ...(code ? { code } : {}) } },
        };
      }
      // No HTTP status (the SDK raised it, e.g. `sdk/session-user-changed`):
      // the code travels in `data`, where `toSublayError` reads it.
      return {
        error: {
          status: "CUSTOM_ERROR",
          error: message,
          ...(code ? { data: { code } } : {}),
        },
      };
    }
  };
};

const createFetchBaseQuery = () => {
  return fetchBaseQuery({
    baseUrl: BASE_URL,
    // `null` and `undefined` params are left out (the default would send
    // `null` as the string "null", which the API refuses on its filters).
    paramsSerializer: serializeQueryParams,
    prepareHeaders: async (headers, { getState }) => {
      // Add Content-Type header
      headers.set('Content-Type', 'application/json');

      // Get access token from namespaced Redux state
      const state = getState() as StateWithSublay;
      const stateToken = state.sublay?.auth?.accessToken ?? null;

      // Wait for the auth bootstrap before deciding whether there is a token,
      // and rotate one that is about to expire. Without this, a query firing on
      // mount is cached under an args-only key with whatever the server returns
      // to a stranger — and RTK Query has no reason to refetch when the token
      // lands, since the args never changed. Resolves immediately once auth is
      // ready, and instantly when no provider armed the gate (unit tests,
      // direct `baseApi` dispatches).
      const accessToken = await getAuthorizedToken(stateToken);

      // Add Authorization header if we have a token
      if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
      }

      return headers;
    },
  });
};

// Create the base API slice
export const baseApi = createApi({
  reducerPath: 'sublayApi',
  baseQuery: createBaseQuery(),
  tagTypes: [
    'AppNotification',
    'Collection',
    'CollectionEntities',
    'User',
    'Entity',
    'Space',
    'TableRow',
    'NotificationPreferences',
    // Future tag types:
    // 'Comment',
  ],
  endpoints: () => ({}), // Endpoints will be injected by feature APIs
});

// Export hooks for use in components (will be populated by injected endpoints)
export const {} = baseApi;

// Exports for integration mode (users who have their own Redux store)
export const sublayApiReducer = baseApi.reducer;
export const sublayApiMiddleware = baseApi.middleware;