import { baseApi } from './baseApi';
import type { AuthUser } from '../../interfaces/models/User';
import {
  appendImageSlot,
  nullsAsBlank,
  type ImageSlotUpload,
} from '../../utils/uploads';

// Types for user API
export interface UpdateUserParams {
  /** `null` (or an empty string) clears it. */
  name?: string | null;
  /**
   * An empty value (`null` or an empty string) clears it, and another user can
   * then take it; leave the field out if you don't mean to change it.
   */
  username?: string | null;
  /**
   * The avatar as an image URL. To upload an image, use `avatarFile`. `null`
   * clears it.
   */
  avatar?: string | null;
  /** `null` (or an empty string) clears it. */
  bio?: string | null;
  /**
   * A `Date`, an ISO date such as `"1990-05-17"` (stored as midnight UTC),
   * or a UTC timestamp string such as `"1990-05-17T00:00:00.000Z"`.
   * `null` (or an empty string) clears it.
   */
  birthdate?: string | Date | null;
  /** `null` clears it. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  metadata?: Record<string, any>;
  secureMetadata?: Record<string, any>;
  /** A new avatar image, replacing the current one. */
  avatarFile?: ImageSlotUpload;
  /** A new banner image, replacing the current one. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder uploaded files go in, under the project's base folder for
   * this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * Files to remove: the id of the user's `avatarFile` and/or `bannerFile`.
   * Removing one clears that image.
   */
  removeFileIds?: string[];
}

export interface UpdateUserRequest {
  projectId: string;
  userId: string;
  update: UpdateUserParams;
}

/** Whether the update carries a file, so it has to go as multipart form data. */
export function userUpdateHasFiles(update: UpdateUserParams): boolean {
  return !!(update.avatarFile || update.bannerFile);
}

/**
 * The multipart body of a user update that carries files. Every non-file
 * field goes as a string (objects and arrays as JSON). A field set to `null`
 * goes as `""`, which the server reads as "no value", the same as `null`.
 *
 * Multipart requests go through `axiosPrivate` (see `useUserActions`), not the
 * RTK Query endpoint below: RTK's base query sets `Content-Type:
 * application/json` on every request, which a FormData body can't travel
 * under.
 */
export function buildUserUpdateFormData(update: UpdateUserParams): FormData {
  const { avatarFile, bannerFile, ...fields } = update;
  const formData = new FormData();

  for (const [key, value] of Object.entries(nullsAsBlank(fields))) {
    if (value === undefined) continue;
    if (value instanceof Date) {
      formData.append(key, value.toISOString());
    } else if (typeof value === "object") {
      formData.append(key, JSON.stringify(value));
    } else {
      formData.append(key, String(value));
    }
  }
  if (avatarFile) appendImageSlot(formData, "avatarFile", avatarFile);
  if (bannerFile) appendImageSlot(formData, "bannerFile", bannerFile);

  return formData;
}

// Inject user-specific endpoints into the base API
export const userApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Update current user, JSON only. An update with files goes as multipart
    // through `axiosPrivate` instead (`useUserActions`), since RTK's base
    // query forces a JSON content type.
    updateUser: builder.mutation<AuthUser, UpdateUserRequest>({
      query: ({ projectId, userId, update }) => ({
        url: `/${projectId}/users/${userId}`,
        method: 'PATCH',
        body: update,
      }),
      // No complex optimistic updates needed - let useUserActions handle state updates
      invalidatesTags: () => [
        { type: 'User' as const, id: 'CURRENT' },
      ],
    }),

    // Removed other-user queries - these should use the existing legacy hooks:
    // - useFetchUser
    // - useFetchUserByForeignId
    // - useFetchUserFollowersCount
    // - useFetchUserFollowingCount
    // - useCheckUsernameAvailability
    // - useFetchUserSuggestions
  }),
});

// Export generated hooks (current user management only)
export const {
  useUpdateUserMutation,
} = userApi;