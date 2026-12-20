import { SublayHttpClient } from "../../core/client";
import { AuthUser } from "../../interfaces/User";
import {
  appendFields,
  appendImageSlot,
  withoutNulls,
  type ImageSlotUpload,
} from "../../core/formData";
import type {
  EmailVerificationOptions,
  EmailVerificationRequiredResponse,
} from "../../interfaces/EmailVerification";

export interface SignUpProps {
  email: string;
  password: string;
  /** `null` (or an empty string) for none. */
  name?: string | null;
  /** `null` (or an empty string) for none. */
  username?: string | null;
  /** An image URL, or `null` for none. */
  avatar?: string | null;
  /** `null` (or an empty string) for none. */
  bio?: string | null;
  /** `null` for none. */
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  /**
   * A `Date`, an ISO date such as `"1990-05-17"` (stored as midnight UTC),
   * or a UTC timestamp string such as `"1990-05-17T00:00:00.000Z"`.
   * `null` (or an empty string) for none.
   */
  birthdate?: string | Date | null;
  metadata?: Record<string, any>;
  secureMetadata?: Record<string, any>;
  /**
   * How the confirmation email is sent when the project requires email
   * verification before sign-in. Ignored when the setting is off.
   */
  emailVerification?: EmailVerificationOptions;
  /**
   * The user's avatar image. When present (or `bannerFile` is), the request is
   * sent as `multipart/form-data`.
   */
  avatarFile?: ImageSlotUpload;
  /** The user's banner image; same contract as {@link SignUpProps.avatarFile}. */
  bannerFile?: ImageSlotUpload;
  /**
   * The sub-folder the uploaded files go in, under the project's base folder
   * for this kind of upload (sent as the top-level `pathParts` field). Refused
   * when the project's settings turn client sub-folders off for this kind.
   * Not used when the request uploads nothing, but still checked against the
   * folder rules.
   */
  pathParts?: string[];
}

export interface SignUpResponse {
  success: true;
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

/**
 * Creates an account. When the project requires email verification before
 * sign-in, the server answers `202` with `{ emailVerificationRequired: true }`
 * instead of a session.
 */
export async function signUp(
  client: SublayHttpClient,
  data: SignUpProps
): Promise<SignUpResponse | EmailVerificationRequiredResponse> {
  const { avatarFile, bannerFile, ...fields } = data;
  // On a create a `null` field means the same as leaving it out.
  const body = withoutNulls(fields);
  let payload: FormData | typeof body = body;
  if (avatarFile || bannerFile) {
    const formData = new FormData();
    appendFields(formData, body);
    if (avatarFile) appendImageSlot(formData, "avatarFile", avatarFile, "avatar");
    if (bannerFile) appendImageSlot(formData, "bannerFile", bannerFile, "banner");
    payload = formData;
  }
  const response = await client.projectInstance.post<
    SignUpResponse | EmailVerificationRequiredResponse
  >("/auth/sign-up", payload);
  return response.data;
}
