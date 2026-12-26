import { SDK_ERROR_CODES, sdkError } from "../errors/sdkErrorCodes";

/**
 * The update hooks take the changes next to the record's id, not inside an
 * `update` object. A call that still wraps them (JavaScript, or an object
 * TypeScript doesn't check field by field) would otherwise send none of the
 * changes, so it throws before anything is sent, with code
 * `"sdk/invalid-input"`.
 *
 * `fn` names the call in the message; `placement` says where the changes go
 * instead (e.g. "next to entityId", "as the argument itself").
 */
export function refuseUpdateWrapper(
  fn: string,
  input: unknown,
  placement: string,
): void {
  if (
    typeof input === "object" &&
    input !== null &&
    Object.prototype.hasOwnProperty.call(input, "update")
  ) {
    throw sdkError(
      SDK_ERROR_CODES.invalidInput,
      `[Sublay] ${fn}: pass the changes ${placement}, not inside an \`update\` object.`,
    );
  }
}
