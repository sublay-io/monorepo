import { SublayHttpClient } from "../../core/client";
import { AuthUser } from "../../interfaces/User";
import {
  appendFields,
  appendImageSlot,
  nullsAsBlank,
  type ImageSlotUpload,
} from "../../core/formData";

export interface UpdateUserProps {
  userId: string;
  /**
   * The user this request acts as. Must be the same user as `userId`: a
   * service key updates a user by acting as that user, and the request then
   * behaves exactly as that user's own access token would.
   */
  actingUserId: string;
  /** `null` (or an empty string) clears it. */
  name?: string | null;
  /**
   * An empty value (`null` or an empty string) clears it, and another user can
   * then take it; leave the field out if you don't mean to change it.
   */
  username?: string | null;
  /** `null` (or an empty string) clears it. */
  bio?: string | null;
  /**
   * The avatar as an image URL; `null` clears it.
   * To upload an image, use `avatarFile`.
   */
  avatar?: string | null;
  metadata?: Record<string, any>;
  secureMetadata?: Record<string, any>;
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
  /**
   * A new avatar image, replacing the current one. When present (or
   * `bannerFile` is), the request is sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
  /** A new banner image; same contract as {@link UpdateUserProps.avatarFile}. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
  /**
   * Files to remove: the user's `avatarFileId` and/or `bannerFileId` (no other
   * id is accepted). Removing one clears that image. Works with or without
   * uploads in the same request.
   */
  removeFileIds?: string[];
}

export async function updateUser(
  client: SublayHttpClient,
  data: UpdateUserProps
): Promise<AuthUser> {
  const { userId, avatarFile, bannerFile, ...body } = data;
  const path = `/users/${userId}`;

  if (avatarFile || bannerFile) {
    const formData = new FormData();
    // A `null` field goes as `""`, which the server reads as "no value".
    appendFields(formData, nullsAsBlank(body));
    if (avatarFile) appendImageSlot(formData, "avatarFile", avatarFile, "avatar");
    if (bannerFile) appendImageSlot(formData, "bannerFile", bannerFile, "banner");
    const response = await client.projectInstance.patch<AuthUser>(path, formData);
    return response.data;
  }

  const response = await client.projectInstance.patch<AuthUser>(path, body);
  return response.data;
}
