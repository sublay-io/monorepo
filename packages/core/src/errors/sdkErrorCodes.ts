import { SublayError } from "./SublayError";

/**
 * The `code` of a {@link SublayError} the SDK raises itself, when it refuses an
 * action before sending anything to the server. Compare against these instead
 * of typing the strings:
 *
 * ```ts
 * if (err.code === SDK_ERROR_CODES.notSignedIn) openSignIn();
 * ```
 *
 * - `notSignedIn` (`"sdk/not-signed-in"`): the action needs a signed-in user
 *   and there is none.
 * - `invalidState` (`"sdk/invalid-state"`): the action doesn't apply to the
 *   current state (for example, posting a comment with no username set when
 *   the app requires one).
 * - `notLoaded` (`"sdk/not-loaded"`): the hook's record (entity, space, event,
 *   collection, conversation) hasn't loaded yet.
 * - `invalidInput` (`"sdk/invalid-input"`): the SDK refused the input before
 *   sending it (a comment that's too short, an id that isn't a UUID, a missing
 *   argument, changes wrapped in an `update` object).
 * - `inProgress` (`"sdk/in-progress"`): the same action is already running on
 *   this hook (or, for Expo OAuth, another sign-in session is already open).
 * - `canceled` (`"sdk/canceled"`): the user canceled (Expo OAuth: the browser
 *   was closed or dismissed).
 * - `sessionUserChanged` (`"sdk/session-user-changed"`): the session ended and
 *   the provider's `getSignedToken` signed in a different user, so a request
 *   made as the previous user wasn't sent.
 */
export const SDK_ERROR_CODES = {
  notSignedIn: "sdk/not-signed-in",
  invalidState: "sdk/invalid-state",
  notLoaded: "sdk/not-loaded",
  invalidInput: "sdk/invalid-input",
  inProgress: "sdk/in-progress",
  canceled: "sdk/canceled",
  sessionUserChanged: "sdk/session-user-changed",
} as const;

/** One of the {@link SDK_ERROR_CODES} values. */
export type SdkErrorCode = (typeof SDK_ERROR_CODES)[keyof typeof SDK_ERROR_CODES];

/** A `SublayError` with one of the SDK's own codes. Internal. */
export function sdkError(code: SdkErrorCode, message: string): SublayError {
  return new SublayError(message, { code });
}
