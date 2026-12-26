import { useCallback } from "react";
import { useSublayDispatch } from "../../store/hooks";
import type { AuthUser } from "../../interfaces/models/User";
import {
  setUser,
  clearUser,
  setUpdating,
  setError,
  clearError,
  updateUserOptimistic,
} from "../../store/slices/userSlice";
import {
  useUpdateUserMutation,
  buildUserUpdateFormData,
  userUpdateHasFiles,
  type UpdateUserParams,
} from "../../store/api/userApi";
import { baseApi } from "../../store/api/baseApi";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { toSublayErrorRecord, rethrowAsSublayError, toSublayError } from "../../errors/SublayError";
import { SublayError } from "../../errors/SublayError";
import { SDK_ERROR_CODES, sdkError } from "../../errors/sdkErrorCodes";
import { refuseUpdateWrapper } from "../../utils/refuseUpdateWrapper";
import useProject from "../projects/useProject";

/**
 * The user's id and, next to it, the changes. The project is the one
 * `SublayProvider` names.
 */
export type UpdateUserActionProps = UpdateUserParams & {
  userId: string;
  /** The user as shown now, restored if the update fails. */
  currentUser?: AuthUser | null;
};

/**
 * Redux-powered hook that provides current user management actions
 * Focused on current user operations only
 */
export function useUserActions() {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  
  // RTK Query mutations for current user
  const [updateUserMutation] = useUpdateUserMutation();
  // Multipart updates (avatar/banner uploads) go through axios: RTK's base
  // query forces a JSON content type.
  const axios = useAxiosPrivate();

  // User data management actions
  const handleSetUser = useCallback((user: AuthUser | null) => {
    // IMPORTANT: Validate that user has required data before setting
    // This prevents empty or partial user objects from being set to state
    if (user && !user.id) {
      console.warn('Attempted to set user without id - ignoring invalid user data');
      return;
    }
    dispatch(setUser(user));
    dispatch(clearError());
  }, [dispatch]);

  const handleClearUser = useCallback(() => {
    dispatch(clearUser());
    dispatch(clearError());
  }, [dispatch]);

  // Update user with optimistic updates for instant UI feedback
  const updateUser = useCallback(
    async (props: UpdateUserActionProps) => {
      // The id goes in the path and `currentUser` stays here; the body is the
      // changes alone.
      const { userId, currentUser, ...rest } = props;
      const { projectId: _projectId, ...update } = rest as UpdateUserParams & {
        projectId?: unknown;
      };
      // Refused before sending: no project (code-less), no userId, then
      // changes wrapped in an `update` object.
      if (!projectId) {
        throw new SublayError("Project ID and User ID are required");
      }
      if (!userId) {
        throw sdkError(SDK_ERROR_CODES.invalidInput, "[Sublay] updateUser: no userId.");
      }
      refuseUpdateWrapper("useUserActions().updateUser", props, "next to userId");

      // An update with files goes as multipart form data, built before
      // anything changes; a `null` field in it goes as `""` (no value).
      const formData = userUpdateHasFiles(update)
        ? buildUserUpdateFormData(update)
        : null;

      dispatch(setUpdating(true));
      dispatch(clearError());

      // Store original user state for potential reversion
      const originalUser = currentUser;

      // Build optimistic update excluding fields that require server transformation:
      // - File uploads (avatarFile/bannerFile) and removals - we don't know the
      //   final file fields
      // - Location - server transforms { latitude, longitude } to GeoJSON format
      // - Birthdate - not part of the signed-in user (`AuthUser`)
      // A blank text field ("" or whitespace) is "no value" on the server, stored
      // as `null`, so the optimistic copy shows `null` too. What's sent is
      // unchanged.
      const blankAsNull = (value: string | null) =>
        value !== null && value.trim() === "" ? null : value;
      const optimisticUpdate: Partial<AuthUser> = {};
      if (update.name !== undefined) optimisticUpdate.name = blankAsNull(update.name);
      if (update.username !== undefined) optimisticUpdate.username = blankAsNull(update.username);
      if (update.bio !== undefined) optimisticUpdate.bio = blankAsNull(update.bio);
      if (update.metadata !== undefined) optimisticUpdate.metadata = update.metadata;
      if (update.avatar !== undefined) optimisticUpdate.avatar = blankAsNull(update.avatar);

      // OPTIMISTIC UPDATE: Apply changes immediately for instant UI feedback
      if (Object.keys(optimisticUpdate).length > 0) {
        dispatch(updateUserOptimistic(optimisticUpdate));
      }

      try {
        let result: AuthUser;
        if (formData) {
          const response = await axios.patch(
            `/${projectId}/users/${userId}`,
            formData,
            { headers: { "Content-Type": "multipart/form-data" } }
          );
          result = response.data as AuthUser;
          // Same cache effect as the JSON mutation.
          dispatch(baseApi.util.invalidateTags([{ type: "User", id: "CURRENT" }]));
        } else {
          result = await updateUserMutation({ projectId, userId, update }).unwrap().catch(rethrowAsSublayError);
        }

        // Replace optimistic update with real server data
        dispatch(setUser(result));
        return result;
      } catch (error) {
        // REVERT OPTIMISTIC UPDATE: Restore original user state on API failure
        if (originalUser) {
          dispatch(setUser(originalUser));
        }
        
        dispatch(setError(toSublayErrorRecord(error)));
        throw toSublayError(error);
      } finally {
        dispatch(setUpdating(false));
      }
    },
    [updateUserMutation, axios, dispatch, projectId]
  );

  // Removed other-user methods - use existing legacy hooks instead:
  // - useFetchUser
  // - useFetchUserByForeignId
  // - useCheckUsernameAvailability  
  // - useFetchUserSuggestions

  // Error handling actions
  const clearUserError = useCallback(() => {
    dispatch(clearError());
  }, [dispatch]);

  return {
    // Current user data management
    setUser: handleSetUser,
    clearUser: handleClearUser,
    
    // Current user operations
    updateUser,
    
    // Error handling
    clearError: clearUserError,
  };
}

export default useUserActions;