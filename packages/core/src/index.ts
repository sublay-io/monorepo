// Helpers & Utilities
export {
  handleError,
  setSublayLogLevel,
  getSublayLogLevel,
  type SublayLogLevel,
} from "./utils/handleError";
export { SublayError, toSublayError, isSublayError } from "./errors/SublayError";
export { SDK_ERROR_CODES, type SdkErrorCode } from "./errors/sdkErrorCodes";
export {
  SuspendedError,
  isSuspendedError,
  SUSPENDED_ERROR_CODE,
} from "./errors/SuspendedError";
export type { SignedTokenSource } from "./config/signedTokenSource";
export { keywordHelpers } from "./utils/keywordHelpers";
export { safeMergeStyleProps } from "./helpers/safeMergeStyleProps";
export { getUserName } from "./helpers/getUserName";
// `hot` / `controversial` rank one way only: build `{ sortBy, sortDir }` for a
// request from separate sort state without sending a refused sortDir.
export { oneWaySortFields, isOneWaySort } from "./helpers/oneWaySorts";
export type { OneWaySort, WithOneWaySortDir } from "./interfaces/OneWaySortParams";
export { isDevelopment, isProduction } from "./utils/env";
export {
  buildSpaceReputationParams,
  type BuildSpaceReputationParamsInput,
  type SpaceReputationFlatParams,
} from "./utils/spaceReputationParams";

// Constants
export { reportReasons } from "./constants/reportReasons";
export type { ReportReasonKey } from "./constants/reportReasons";

// Context providers (Redux-powered by default)
export {
  SublayProvider,
  SublayIntegrationProvider,
  EntityProvider,
  EventProvider,
  CommentSectionProvider,
  SpaceProvider,
  ChatProvider,
  ConversationProvider,
  MessageThreadProvider,
  useChatContext,
  useConversationContext,
  useMessageThreadContext,
  type ChatContextValue,
  type ChatProviderProps,
  type ConversationContextValue,
  type ConversationProviderProps,
  type MessageThreadContextValue,
  type MessageThreadProviderProps,
  type CommentSectionProviderProps,
  type CommentSectionContextValues,
} from "./context";

// Integration mode exports (for users with their own Redux store)
export {
  sublayReducers,
  sublayApiReducer,
  sublayMiddleware,
  sublayApi,
  type SublayState,
} from "./store/integration";

// -- projects
export { useProject, useProjectData } from "./hooks/projects";

// -- crypto
export { useSignTestingJwt, type SignTestingJwtProps } from "./hooks/crypto";

// -- authentication
export {
  useAuth,
  useRequestPasswordReset,
  useSendVerificationEmail,
  useVerifyEmail,
  useRequestAccountDeletion,
  useConfirmAccountDeletion,
  type UseAuthValues,
  type SignUpWithEmailAndPasswordProps,
  type SignInWithEmailAndPasswordProps,
  type ChangePasswordProps,
  type SetPasswordProps,
  type RequestPasswordResetProps,
  type SendVerificationEmailProps,
  type VerifyEmailProps,
  type ConfirmAccountDeletionProps,
} from "./hooks/auth";
export type {
  EmailVerificationOptions,
  EmailVerificationRequiredResult,
  AuthRejection,
  SublayAuthError,
} from "./interfaces/EmailVerification";

// -- authentication (accounts)
export {
  useAccountSync,
  useAccounts,
  useSwitchAccount,
  useAddAccount,
  useRemoveAccount,
  useSignOutAll,
  type UseAccountsValues,
  type StoredAccount,
  type UseSwitchAccountValues,
  type UseAddAccountValues,
  type UseRemoveAccountValues,
  type UseSignOutAllValues,
} from "./hooks/auth";

// -- authentication (OAuth)
export {
  useOAuthIdentities,
  type OAuthIdentity,
  type UseOAuthIdentitiesValues,
} from "./hooks/auth";

// -- authentication (OAuth shared helpers — consumed by platform hooks)
export {
  OAUTH_BASE_URL,
  requestOAuthAuthorizationUrl,
  parseOAuthRedirectUrl,
  handleOAuthRedirect,
  type OAuthRedirectParams,
  type HandleOAuthRedirectResult,
  type OAuthProvider,
} from "./hooks/auth/oauthCore";

// -- store internals (for platform-specific hooks in react-js / react-native)
export { useSublayDispatch, useSublaySelector } from "./store/hooks";
export {
  setTokens,
  setInitialized,
  selectAccessToken,
} from "./store/slices/authSlice";
export { requestNewAccessTokenThunk } from "./store/slices/authThunks";

// -- the account cap
//
// The message `signUpWithEmailAndPassword`, `signInWithEmailAndPassword` and
// `verifyExternalUser` reject with once this device already holds
// `MAX_ACCOUNTS` accounts. Exported so an app can recognise the cap without
// string-matching a message it does not own. The two OAuth paths cannot reject
// their caller (their entry point is synchronous and shared by both platforms)
// and raise `accountLimitReached` instead — see `useAccounts`/`useAddAccount`.
export { ACCOUNT_LIMIT_MESSAGE } from "./store/slices/authThunks";
// The predicate behind that refusal, exported so an app can ask the same
// question the SDK asks — "would admitting THIS id be a sixth account?" — over a
// raw accounts map, without re-deriving the rule or its one exception. Pure and
// read-only, with none of the corruption risk that keeps `upsertAccount`
// unexported.
//
// It answers `false` for an id already in the map: re-authenticating an account
// this device already stores is not an admission, and must work at the cap.
// That is what makes it different from `useAddAccount().canAddAccount`, which
// knows no id and can only ask whether there is a free slot at all.
export { wouldExceedAccountLimit } from "./store/slices/accountsSlice";

// -- account storage
export type { AccountStorage } from "./interfaces/AccountStorage";

// -- persisted-account validation (for the storage adapters in expo /
//    react-js / react-native), alongside the store internals above
//
// Not part of the app-facing surface. It is exported only because the three
// adapters live in separately published packages and consume core through its
// single entry point, so a module they can all import is the only way this
// logic exists once. An app has no persisted map to validate — core is the
// only writer — and these names carry no compatibility promise.
export {
  readStoredAccountEntry,
  readStoredDeviceIdentifier,
  readStoredMapFields,
  readStoredAccountMap,
  type StoredMapFields,
} from "./config/storedAccountMap";
export {
  MAX_ACCOUNTS,
  // `isAccountPushEnabled` is what a per-account push switch renders as
  // `checked`, and the same rule the SDK uses to decide whether to create a
  // binding: `true` only for an account that explicitly turned push on, so the
  // SDK binds only accounts whose switch shows on.
  isAccountPushEnabled,
  accountNeedsReauth,
  accountNeedsPushRebind,
  selectAccounts,
  selectActiveAccountId,
  selectSignedOut,
  selectAccountLimitReached,
  selectDeviceIdentifier,
  type AccountSummary,
  type AccountEntry,
  type AccountMap,
} from "./store/slices/accountsSlice";

// -- account-transition primitives (R8)
//
// Composable pieces for integrators who drive their own account UI, WITHOUT
// re-exposing the footguns underneath. Deliberately absent:
//
//   - `setActiveAccount` — an unguarded assignment, so publishing it would make
//     "`activeAccountId` names a key that is not in `accounts`" a supported
//     public operation. That corrupt shape is precisely what this surface
//     exists to prevent.
//   - `upsertAccount` — the reducer that enforces the account cap.
//   - `removeAccount` — the bare reducer only mutates local state; dispatching
//     it drops an account without signing it out server-side or unbinding its
//     push. `useRemoveAccount` performs the whole flow and is the public
//     surface.
//
// `activateStoredAccount` is the validated equivalent of the first: it proves
// the stored account's credential out of band, and only then tears the current
// session down and selects the new one. There is no selection rollback, because
// a failure never changes the selection — it rejects with everything exactly as
// it was. It takes `getState` alongside `dispatch`: reading the target's stored
// entry and persisting the successor the exchange rotates into are both part of
// the sequence, and neither is reachable from `dispatch` alone.
export {
  activateStoredAccount,
  AccountTransitionError,
  ACCOUNT_TRANSITION_FAILED_MESSAGE,
  type ActivateStoredAccountArgs,
} from "./hooks/auth/accountTransition";
export { resetAccountScopedState } from "./store/actions";
export { resetAuth } from "./store/slices/authSlice";
export { clearUser } from "./store/slices/userSlice";
// `setSignedOut` completes that set. The other three clear the SESSION; none of
// them touches `accountsSlice`, so a hand-rolled teardown left `signedOut:
// false` with an account still selected — and the next launch read that as "the
// user has never picked an account", re-activated it and restored its refresh
// token. The app signed itself back in. Dispatch `setSignedOut(true)` to record
// that ending the session was deliberate; `setActiveAccount` clears it again on
// the next activation, so nothing has to unset it by hand.
//
// A plain boolean, with none of the corruption risk that keeps
// `setActiveAccount` unexported.
export { setSignedOut } from "./store/slices/accountsSlice";

// -- (current) user
export {
  useUser,
  useUserActions,
  type UseUserProps,
  type UseUserValues,
  type UpdateUserParams,
  type UpdateUserActionProps,
} from "./hooks/user";

// -- app notifications
export {
  useAppNotifications,
  useAppNotificationsActions,
  type UseAppNotificationsProps,
  type UseAppNotificationsValues,
} from "./hooks/app-notifications";

// -- push notifications
export {
  usePushRegistration,
  useNotificationPreferences,
  useAccountPushToggle,
  type UsePushRegistrationValues,
  type UseNotificationPreferencesValues,
  type UseAccountPushToggleValues,
  type SetAccountPushEnabledParams,
} from "./hooks/push";
export type {
  PushTokenAdapter,
  PushDeviceContext,
  PushDeviceIdentifier,
  PushDevicePlatform,
  PushWebSubscriptionPayload,
} from "./interfaces/PushTokenAdapter";
export type { PushDevice } from "./interfaces/models/PushDevice";
export { PUSH_EVENT_TYPES, type PushEventType } from "./interfaces/PushEventType";
export { MUTE_DURATIONS, type MuteDuration } from "./interfaces/MuteDuration";
export type {
  NotificationPreferencesResponse,
  MuteConversationResponse,
} from "./store/api/notificationPreferencesApi";

// -- collections
export {
  useCollections,
  useCollectionsActions,
  useFetchCollectionEntitiesWrapper,
  type UseCollectionsProps,
  type UseCollectionsValues,
  type CreateCollectionProps,
  type UpdateCollectionProps,
  type DeleteCollectionProps,
  type AddToCollectionProps,
  type RemoveFromCollectionProps,
  type UseFetchCollectionEntitiesWrapperProps,
  type UseFetchCollectionEntitiesWrapperValues,
} from "./hooks/collections";

// -- entities
export {
  useEntity,
  useEntityData,
  useCreateEntity,
  useDeleteEntity,
  useFetchEntity,
  useFetchEntityByForeignId,
  useFetchOrCreateEntityByForeignId,
  useFetchEntityByShortId,
  useFetchManyEntities,
  useFetchManyEntitiesWrapper,
  useUpdateEntity,
  useFetchDrafts,
  usePublishDraft,
  useRestoreEntity,
  useFetchDeletedEntities,
  useFetchDeletedEntitiesWrapper,
  type CreateEntityProps,
  type DeleteEntityProps,
  type FetchEntityProps,
  type FetchEntityByForeignIdProps,
  type FetchOrCreateEntityByForeignIdProps,
  type FetchOrCreateEntityByForeignIdResult,
  type FetchEntityByShortIdProps,
  type PublishDraftProps,
  type RestoreEntityProps,
  type FetchDeletedEntitiesProps,
  type UseFetchDeletedEntitiesWrapperProps,
  type UseFetchDeletedEntitiesWrapperValues,
  type UpdateEntityProps,
  type UseFetchManyEntitiesWrapperProps,
  type UseFetchManyEntitiesWrapperValues,
  type UseEntityDataProps,
  type UseEntityDataValues,
} from "./hooks/entities";

// -- events
export {
  useEvent,
  useEventData,
  useCreateEvent,
  useFetchEvent,
  useFetchManyEvents,
  useFetchManyEventsWrapper,
  useUpdateEvent,
  useDeleteEvent,
  useCancelEvent,
  useSetRsvp,
  useWithdrawRsvp,
  useAddHost,
  useRemoveHost,
  useAddInvite,
  useRemoveInvite,
  useFetchInvitees,
  useFetchEventRsvps,
  type UseEventDataProps,
  type UseEventDataValues,
  type CreateEventProps,
  type FetchEventProps,
  type FetchManyEventsProps,
  type UseFetchManyEventsWrapperProps,
  type UseFetchManyEventsWrapperValues,
  type EventTitleFilters,
  type EventDescriptionFilters,
  type EventLocationFilters,
  type UpdateEventProps,
  type DeleteEventProps,
  type CancelEventProps,
  type SetRsvpProps,
  type WithdrawRsvpProps,
  type AddHostProps,
  type RemoveHostProps,
  type AddInviteProps,
  type RemoveInviteProps,
  type FetchInviteesProps,
  type FetchEventRsvpsProps,
} from "./hooks/events";

// -- reputation
export {
  useCreateReputationGrant,
  useFetchManyReputationGrants,
  useFetchManyReputationGrantsWrapper,
  type CreateReputationGrantProps,
  type FetchManyReputationGrantsProps,
  type FetchManyReputationGrantsResponse,
  type UseFetchManyReputationGrantsWrapperProps,
  type UseFetchManyReputationGrantsWrapperValues,
} from "./hooks/reputation";

// -- entity lists
export {
  useEntityList,
  useEntityListActions,
  useInfusedData,
  type UseInfusedDataProps,
  type UseEntityListProps,
  type UseEntityListValues,
  type EntityListFetchEntitiesProps,
  type EntityListCreateEntityProps,
  type EntityListDeleteEntityProps,
  type EntityListFilters,
  type EntityListSort,
  type EntityListConfig,
  type EntityListFetchOptions,
} from "./hooks/entity-lists";

// -- custom tables
export {
  useTable,
  useTableRow,
  type UseTableOptions,
  type UseTableValues,
  type UseTableRowValues,
} from "./hooks/tables";

// -- spaces
export {
  useSpace,
  useSpaceData,
  useFetchSpace,
  useFetchSpaceByShortId,
  useFetchSpaceBySlug,
  useFetchSpaceBreadcrumb,
  useFetchManySpaces,
  useCheckSlugAvailability,
  useCreateSpace,
  useUpdateSpace,
  useDeleteSpace,
  useJoinSpace,
  useLeaveSpace,
  useFetchSpaceMembers,
  useFetchSpaceTeam,
  useFetchMySpaces,
  useFetchMutualSpaces,
  useUpdateMemberRole,
  useApproveMember,
  useAddMember,
  useDeclineMember,
  useBanMember,
  useUnbanMember,
  useModerateSpaceEntity,
  useModerateSpaceComment,
  useSetSpaceEntityNsfw,
  useSpacePermissions,
  useSpaceMentions,
  useCheckMyMembership,
  // Rule hooks
  useCreateRule,
  useUpdateRule,
  useDeleteRule,
  useFetchRule,
  useFetchSpaceRules,
  useReorderRules,
  type UseSpaceDataProps,
  type UseSpaceDataValues,
  type FetchSpaceProps,
  type FetchSpaceByShortIdProps,
  type FetchSpaceBySlugProps,
  type FetchSpaceBreadcrumbProps,
  type FetchManySpacesProps,
  type CheckSlugAvailabilityProps,
  type CheckSlugAvailabilityResponse,
  type CreateSpaceProps,
  type UpdateSpaceProps,
  type DeleteSpaceProps,
  type JoinSpaceProps,
  type LeaveSpaceProps,
  type FetchSpaceMembersProps,
  type FetchSpaceTeamProps,
  type FetchMySpacesProps,
  type FetchMutualSpacesProps,
  type CheckMyMembershipProps,
  type UpdateMemberRoleProps,
  type ApproveMemberProps,
  type AddMemberProps,
  type DeclineMemberProps,
  type BanMemberProps,
  type UnbanMemberProps,
  type ModerateSpaceEntityProps,
  type ModerateSpaceCommentProps,
  type SetSpaceEntityNsfwProps,
  type UseSpacePermissionsProps,
  type UseSpacePermissionsValues,
  type UseSpaceMentionsProps,
  type UseSpaceMentionsValues,
  type CreateRuleProps,
  type UpdateRuleProps,
  type DeleteRuleProps,
  type FetchRuleProps,
  type FetchSpaceRulesProps,
  type ReorderRulesProps,
} from "./hooks/spaces";

// -- workspaces
export {
  useCreateWorkspace,
  useFetchWorkspace,
  useFetchManyWorkspaces,
  useFetchMutualWorkspaces,
  useUpdateWorkspace,
  useUpdateWorkspaceInheritFlag,
  useDeleteWorkspace,
  useTransferWorkspaceOwnership,
  useFetchWorkspaceMembers,
  useFetchWorkspaceMemberStanding,
  useFetchMyWorkspaceMembership,
  useUpdateMyWorkspaceMembership,
  useUpdateWorkspaceMember,
  useRemoveWorkspaceMember,
  useLeaveWorkspace,
  useRemoveWorkspaceMemberFromSubtree,
  useCreateWorkspaceInvite,
  useFetchWorkspaceInvites,
  useRevokeWorkspaceInvite,
  useResendWorkspaceInvite,
  useFetchMyWorkspaceInvites,
  useAcceptWorkspaceInvite,
  useDeclineWorkspaceInvite,
  useFetchWorkspaceAuthority,
  type CreateWorkspaceProps,
  type FetchWorkspaceProps,
  type FetchManyWorkspacesParams,
  type FetchMutualWorkspacesProps,
  type UpdateWorkspaceProps,
  type UpdateWorkspaceInheritFlagProps,
  type DeleteWorkspaceProps,
  type TransferWorkspaceOwnershipProps,
  type FetchWorkspaceMembersProps,
  type FetchWorkspaceMembers,
  type FetchWorkspaceMemberStandingProps,
  type FetchMyWorkspaceMembershipProps,
  type UpdateWorkspaceMemberProps,
  type UpdateMyWorkspaceMembershipProps,
  type RemoveWorkspaceMemberProps,
  type LeaveWorkspaceProps,
  type RemoveWorkspaceMemberFromSubtreeProps,
  type RemoveWorkspaceMemberFromSubtreeResponse,
  type SkippedWorkspace,
  type CreateWorkspaceInviteProps,
  type FetchWorkspaceInvitesProps,
  type RevokeWorkspaceInviteProps,
  type ResendWorkspaceInviteProps,
  type AcceptWorkspaceInviteProps,
  type FetchMyWorkspaceInvitesProps,
  type DeclineWorkspaceInviteProps,
  type FetchWorkspaceAuthorityProps,
} from "./hooks/workspaces";

// -- space lists
export {
  useSpaceList,
  useSpaceListActions,
  type UseSpaceListProps,
  type UseSpaceListValues,
  type SpaceListFetchSpacesProps,
  type SpaceListCreateSpaceProps,
  type SpaceListDeleteSpaceProps,
  type FetchSpacesOptions,
  type CreateSpaceOptions,
  type DeleteSpaceOptions,
} from "./hooks/space-lists";

// -- workspace lists
export {
  useWorkspaceList,
  useWorkspaceListActions,
  type UseWorkspaceListProps,
  type UseWorkspaceListValues,
  type WorkspaceListFetchWorkspacesProps,
  type WorkspaceListCreateWorkspaceProps,
  type WorkspaceListDeleteWorkspaceProps,
  type FetchWorkspacesOptions,
  type CreateWorkspaceOptions,
  type DeleteWorkspaceOptions,
} from "./hooks/workspace-lists";

// -- comments
export {
  useCommentSection,
  useCommentSectionData,
  useCreateComment,
  useFetchManyComments,
  useFetchComment,
  useFetchCommentByForeignId,
  useReplies,
  useUpdateComment,
  useDeleteComment,
  useEntityComments,
  useFetchManyCommentsWrapper,
  useFetchCommentsByUserId,
  useFetchCommentsByUserIdWrapper,
  type CommentSectionCreateCommentProps,
  type CommentCreateError,
  type UseCommentSectionDataProps,
  type UseCommentSectionDataValues,
  type CommentSectionUpdateCommentProps,
  type CommentSectionDeleteCommentProps,
  type CreateCommentProps,
  type FetchManyCommentsProps,
  type FetchCommentProps,
  type FetchCommentByForeignIdProps,
  type UseRepliesProps,
  type UseRepliesValues,
  type LoadMoreRepliesOptions,
  type UseEntityCommentsProps,
  type UseEntityCommentsValues,
  type FetchCommentsByUserIdProps,
  type UseFetchCommentsByUserIdWrapperProps,
  type UseFetchCommentsByUserIdWrapperValues,
  type UpdateCommentProps,
  type DeleteCommentProps,
  type UseFetchManyCommentsWrapperProps,
  type UseFetchManyCommentsWrapperValues,
  type MentionTriggers,
} from "./hooks/comments";

// -- reactions
export {
  useFetchEntityReactions,
  useFetchCommentReactions,
  useFetchEntityReactionsWrapper,
  useFetchCommentReactionsWrapper,
  useAddReaction,
  useRemoveReaction,
  useReactionToggle,
  type UseFetchEntityReactionsWrapperProps,
  type UseFetchEntityReactionsWrapperValues,
  type UseFetchCommentReactionsWrapperProps,
  type UseFetchCommentReactionsWrapperValues,
  type UseReactionToggleProps,
  type UseReactionToggleValues,
  type ToggleReactionProps,
  type AddReactionProps,
  type RemoveReactionProps,
  type FetchEntityReactionsProps,
  type FetchCommentReactionsProps,
} from "./hooks/reactions";

// -- users
export {
  useFetchUser,
  useFetchUserByForeignId,
  useFetchUserByUsername,
  useCheckUsernameAvailability,
  useFetchUserSuggestions,
  useUserMentions,
  type FetchUserProps,
  type FetchUserByForeignIdProps,
  type FetchUserByUsernameProps,
  type CheckUsernameAvailabilityProps,
  type CheckUsernameAvailabilityResponse,
  type FetchUserSuggestionsProps,
  type UseUserMentionsProps,
  type UseUserMentionsValues,
} from "./hooks/users";

// -- follows
export {
  useFetchFollowStatus,
  useFetchFollowers,
  useFetchFollowersByUserId,
  useFetchFollowersCount,
  useFetchFollowersCountByUserId,
  useFetchFollowing,
  useFetchFollowingByUserId,
  useFetchFollowingCount,
  useFetchFollowingCountByUserId,
  useFollowManager,
  useFollowUser,
  useUnfollowByFollowId,
  useUnfollowUserByUserId,
  type FollowUserProps,
  type UnfollowByFollowIdProps,
  type UnfollowUserByUserIdProps,
  type FetchFollowStatusProps,
  type FetchFollowersParams,
  type FetchFollowersByUserIdParams,
  type FetchFollowersCountByUserIdProps,
  type FetchFollowingParams,
  type FetchFollowingByUserIdParams,
  type FetchFollowingCountByUserIdProps,
  type UseFollowManagerProps,
} from "./hooks/relationships/follows";

// -- connections
export {
  useRequestConnection,
  useAcceptConnection,
  useDeclineConnection,
  useRemoveConnection,
  useFetchConnections,
  useFetchConnectionStatus,
  useRemoveConnectionByUserId,
  useFetchConnectionsCount,
  useFetchSentPendingConnections,
  useFetchReceivedPendingConnections,
  useFetchConnectionsByUserId,
  useFetchConnectionsCountByUserId,
  useConnectionManager,
  type AcceptConnectionProps,
  type DeclineConnectionProps,
  type RemoveConnectionProps,
  type RemoveConnectionByUserIdProps,
  type FetchConnectionStatusProps,
  type FetchConnectionsParams,
  type FetchConnectionsByUserIdParams,
  type FetchConnectionsCountByUserIdParams,
  type FetchSentPendingConnectionsParams,
  type FetchReceivedPendingConnectionsParams,
  type UseConnectionManagerProps,
  type UseConnectionManagerValues,
  type ConnectionState,
} from "./hooks/relationships/connections";

// -- blocks
export {
  useBlockUser,
  useUnblockUser,
  useFetchBlockStatus,
  useFetchBlockedUsers,
  useBlockManager,
  type BlockUserProps,
  type UnblockUserProps,
  type FetchBlockStatusProps,
  type FetchBlockedUsersParams,
  type UseBlockManagerProps,
  type UseBlockManagerValues,
} from "./hooks/relationships/blocks";

// -- reports
export {
  useCreateReport,
  useFetchModeratedReports,
  useHandleSpaceReport,
  type UseCreateReportProps,
  type CreateReportProps,
  type CreateCommentReportProps,
  type CreateEntityReportProps,
  type CreateMessageReportProps,
  type CreateReportResponse,
  type ReportTargetType,
  type FetchModeratedReportsParams,
  type Report,
  type UserReport,
  type ReportReason,
  type ReportStatus,
  type ReportEntityTarget,
  type ReportCommentTarget,
  type ReportMessageTarget,
  type ReportSpace,
  type HandleSpaceReportProps,
  type SpaceReportAction,
} from "./hooks/reports";

// -- general
export { useFetchUrlMetadata, type FetchUrlMetadataProps } from "./hooks/utils";
export type {
  UrlMetadata,
  UrlMetadataImage,
  UrlMetadataVideo,
  UrlMetadataAudio,
  UrlMetadataTwitter,
  UrlMetadataArticle,
  UrlMetadataAppLinks,
} from "./interfaces/UrlMetadata";

// -- search
export {
  useSearchContent,
  useSearchUsers,
  useSearchSpaces,
  useAskContent,
  useMatchUsers,
  type UseSearchContentProps,
  type UseSearchContentValues,
  type ContentSearchResult,
  type ContentSearchChatMessage,
  type UseSearchUsersProps,
  type UseSearchUsersValues,
  type UserSearchResult,
  type UseSearchSpacesProps,
  type UseSearchSpacesValues,
  type SpaceSearchResult,
  type UseAskContentProps,
  type UseAskContentValues,
  type UseMatchUsersProps,
  type UseMatchUsersCommonProps,
  type UseMatchUsersValues,
  type UserMatchResult,
  type MatchedFacet,
  type MatchFacetRef,
  type SampleContent,
} from "./hooks/search";

// -- AI usage (the acting user's per-user AI limits)
export { useFetchAiUsage } from "./hooks/ai";
export type {
  AiUsage,
  AiUsageEntry,
  AiUsagePeriod,
  AskFinishReason,
} from "./interfaces/AiUsage";

// -- storage
export {
  useUploadFile,
  useUploadImage,
  type RNFile,
  type UploadFileProps,
  type UseUploadFileValues,
  type UseUploadImageOptions,
  type UploadImageProps,
  type UseUploadImageValues,
} from "./hooks/storage";

// -- file links (S#144)
export { useFileLinks, useReportFileLoadError, type FileLinkCarrier } from "./hooks/files";
export {
  fileIdFromLink,
  fileLinksExpireAt,
  linkExpiresAt,
  linksNeedRefresh,
} from "./utils/fileLinks";

// Interfaces
export type {
  PaginatedResponse,
  PaginationMetadata,
  CursorPaginatedResponse,
  CursorPagination,
} from "./interfaces/PaginatedResponse";
export type {
  UserFull,
  User,
  AuthUser,
  UserRole,
  UserSuspension,
  UserSummary,
  UserInclude,
  UserIncludeArray,
  UserIncludeParam,
} from "./interfaces/models/User";
export * as AppNotification from "./interfaces/models/AppNotification";
export type {
  Entity,
  EntityRecord,

  EntitySaved,
  EntityInclude,
  EntityIncludeArray,
  EntityIncludeParam,
  CollectionEntityInclude,
  CollectionEntityIncludeArray,
  CollectionEntityIncludeParam,
  DraftInclude,
  DraftIncludeArray,
  DraftIncludeParam,
  DeletedEntityInclude,
  DeletedEntityIncludeArray,
  DeletedEntityIncludeParam,
  EntityUpdateInclude,
  EntityUpdateIncludeArray,
  EntityUpdateIncludeParam,
  TopCommentsParams,
} from "./interfaces/models/Entity";
export type {
  Event,
  EventRsvp,
  EventInvite,
  CancelEventResponse,
  WithdrawRsvpResponse,
  RemoveHostResponse,
  EventType,
  EventVisibility,
  EventStatus,
  RsvpStatus,
  RsvpCounts,
  EventInclude,
  EventIncludeArray,
  EventIncludeParam,
  EventUpdateInclude,
  EventUpdateIncludeArray,
  EventUpdateIncludeParam,
} from "./interfaces/models/Event";
export type {
  Collection,
  DeleteCollectionResponse,
} from "./interfaces/models/Collection";
export type {
  ReputationGrant,
  ReputationGrantSourceType,
  ReputationGrantTargetType,
  ReputationGrantTargetFilter,
  NullableReputationGrantTargetFilter,
  GrantSummary,
  ReputationGrantInclude,
  ReputationGrantIncludeArray,
  ReputationGrantIncludeParam,
} from "./interfaces/models/ReputationGrant";
export type {
  TableRow,
  TableQuery,
  DbFilter,
  DbFilterOperator,
} from "./interfaces/models/Table";
export type {
  Comment,
  CommentEntity,
  GifData,
  CommentInclude,
  CommentIncludeArray,
  CommentIncludeParam,
  CommentThreadInclude,
  CommentThreadIncludeArray,
  CommentThreadIncludeParam,
} from "./interfaces/models/Comment";
export type {
  Reaction,
  ReactionType,
  ReactionCounts,
} from "./interfaces/models/Reaction";
export type {
  Mention,
  UserMention,
  SpaceMention,
} from "./interfaces/models/Mention";
export type {
  Space,
  SpaceDetailed,
  SpaceWithPermissions,
  SpaceSummary,
  SpaceMemberPermissions,
  ReadingPermission,
  PostingPermission,
  PaginationMeta,
  MySpaceItem,
  MySpacesResponse,
  SpaceInclude,
  SpaceIncludeArray,
  SpaceIncludeParam,
} from "./interfaces/models/Space";
export type {
  Workspace,
  WorkspaceInvitation,
  MyWorkspaceInvitation,
  WorkspaceInvitationInviter,
  WorkspaceCapability,
  WorkspaceInvitationStatus,
  WorkspaceAuthorityReason,
  WorkspaceAuthorityReasonDetail,
  WorkspaceInclude,
  WorkspaceIncludeArray,
  WorkspaceIncludeParam,
  WorkspaceMemberInclude,
  WorkspaceMemberIncludeArray,
  WorkspaceMemberIncludeParam,
  WorkspaceRosterReason,
  WorkspaceRosterEntry,
  WorkspaceRosterCountsResponse,
  WorkspaceMember,
  WorkspaceOwnerProfile,
  WorkspaceStandingUser,
  WorkspaceMemberStanding,
  WorkspaceAuthority,
  WorkspaceListRelation,
  WorkspaceListSortDir,
} from "./interfaces/models/Workspace";
export type {
  SpaceMember,
  SpaceMemberRole,
  SpaceMemberStatus,
  SpaceMemberWithUser,
  SpaceTeamResponse,
  SpaceMembersResponse,
} from "./interfaces/models/SpaceMember";
export type {
  SpaceListSortByOptions,
  MySpacesSortByOptions,
} from "./interfaces/SpaceListSortByOptions";
// `SpaceListFilters` is exported from the slice, which is the definition
// `useSpaceList` actually accepts. A second, unused declaration used to live in
// `interfaces/SpaceListSortByOptions.ts` and was the one exported here — its
// shape (`search`, `visibility`) matched no real filter.
export type { SpaceListFilters } from "./store/slices/spaceListsSlice";
export type {
  WorkspaceListFilters,
  WorkspaceListConfig,
  WorkspaceListFetchOptions,
} from "./store/slices/workspaceListsSlice";
export type {
  SpaceBreadcrumb,
  SpaceBreadcrumbEntry,
  VisibleSpaceBreadcrumbEntry,
  HiddenSpaceBreadcrumbEntry,
} from "./interfaces/SpaceBreadcrumb";
export type {
  SpaceReputationContextParams,
  SpaceReputationUserParams,
  SpaceReputationContextObject,
  SpaceReputationUserObject,
} from "./interfaces/SpaceReputation";
export type { UserSearchParams } from "./interfaces/UserSearch";
export type { SpaceSearchParams, SpaceSearchFields } from "./interfaces/SpaceSearch";
export type {
  Rule,
} from "./interfaces/models/Rule";
export type {
  CommentsSortByOptions,
  CommentReplySortByOptions,
} from "./interfaces/CommentsSortByOptions";
export type {
  EntityListSortByOptions,
  CollectionEntitiesSortByOptions,
  SortByReaction,
  SortDirection,
  SortType,
} from "./interfaces/EntityListSortByOptions";
export {
  validateSortBy,
  validateMetadataPropertyName,
  validateSortType,
} from "./interfaces/EntityListSortByOptions";
export type { TimeFrame } from "./interfaces/TimeFrame";
export type { NsfwFilter } from "./interfaces/NsfwFilter";
export type { BlockedFilter } from "./interfaces/BlockedFilter";
export type {
  ConnectionRow,
  AcceptedConnectionRow,
  ConnectionRowStatus,
  ConnectionStatus,
  ConnectionRequestParams,
} from "./interfaces/models/Connection";
export type { FollowRow, FollowStatus } from "./interfaces/models/Follow";
export type { BlockRow, BlockStatus } from "./interfaces/models/Block";
export type {
  ImageSlotUpload,
  ImageListUpload,
  FileListUpload,
  UploadFileInput,
  NativeUploadFile,
} from "./utils/uploads";
export type {
  File,
  FileImage,
  FileImageVariant,
  FilesInclude,
  FilesIncludeArray,
  FilesIncludeParam,
} from "./interfaces/models/File";

// -- chat hooks
export {
  useConversations,
  useConversation,
  useFetchConversation,
  useFetchConversationPreview,
  useUpdateConversation,
  useDeleteConversation,
  useCreateDirectConversation,
  useSpaceConversation,
  useConversationMembers,
  useMuteConversation,
  useCheckMyConversationMembership,
  useLiveChatMessages,
  useFetchConversationMessages,
  useFetchConversationMessagesWrapper,
  useSendMessage,
  useEditMessage,
  useDeleteMessage,
  useToggleReaction,
  useMessageThread,
  useTotalUnreadCount,
  useUnreadConversationCount,
  useMarkConversationAsRead,
  useConversationData,
  useTypingIndicator,
  useChatSocket,
} from "./hooks/chat";
export type {
  UseConversationsProps,
  UseConversationsValues,
  UseConversationProps,
  UseConversationValues,
  UpdateConversationParams,
  FetchConversationProps,
  FetchConversationPreviewProps,
  DeleteConversationProps,
  CreateDirectConversationProps,
  CreateDirectConversationResult,
  UseSpaceConversationProps,
  UseSpaceConversationValues,
  UseConversationMembersProps,
  UseConversationMembersValues,
  MuteConversationProps,
  UseMuteConversationValues,
  CheckMyConversationMembershipProps,
  UseLiveChatMessagesProps,
  UseLiveChatMessagesValues,
  FetchConversationMessagesProps,
  FetchConversationMessagesResponse,
  UseFetchConversationMessagesWrapperProps,
  UseFetchConversationMessagesWrapperValues,
  MessageFilters,
  SendMessageParams,
  UseSendMessageProps,
  EditMessageParams,
  DeleteMessageParams,
  ToggleReactionParams,
  ToggleReactionResult,
  UseMessageThreadProps,
  UseMessageThreadValues,
  UseMarkConversationAsReadProps,
  UseConversationDataProps,
  UseConversationDataValues,
  UseTypingIndicatorProps,
  UseTypingIndicatorValues,
  UseChatSocketValues,
  CreateGroupParams,
  SendMessageResult,
} from "./hooks/chat";

// -- chat interfaces
export type {
  Conversation,
  ConversationPreview,
  ConversationPreviewLastMessage,
  ConversationType,
} from "./interfaces/models/Conversation";
export type {
  ConversationMember,
  ConversationMemberRole,
  CheckMyConversationMembershipResponse,
} from "./interfaces/models/ConversationMember";
export type {
  ChatMessage,
  QuotedChatMessage,
  SentChatMessage,
  ChatMessageListInclude,
  ChatMessageListIncludeArray,
  ChatMessageListIncludeParam,
  ChatMessageInclude,
  ChatMessageIncludeArray,
  ChatMessageIncludeParam,
} from "./interfaces/models/ChatMessage";
export type {
  SocketChatMessage,
  SocketConversationMember,
  SocketConversationPatch,
} from "./types/socket";

// -- chat slice
export {
  setConversation,
  setConversationLoading,
  setConversationList,
  setConversationListLoading,
  setConversationListHasMore,
  setConversationListCursor,
  upsertConversationPreview,
  insertConversationPreview,
  removeConversationPreview,
  incrementUnread,
  clearUnread,
  setMessagesLoading,
  setMessagesHasMore,
  upsertMessage,
  addOptimisticMessage,
  failOptimisticMessage,
  removeMessage,
  updateReactions,
  setThreadReplies,
  setThreadLoading,
  setTypingUsers,
  setSocketConnected,
  selectConversation,
  selectConversationLoading,
  selectConversationList,
  selectConversationListLoading,
  selectConversationListHasMore,
  selectConversationListCursor,
  selectMessages,
  selectMessagesLoading,
  selectMessagesHasMore,
  selectOldestMessageId,
  selectNewestMessageId,
  selectThreadReplies,
  selectThreadLoading,
  selectThreadHasMore,
  selectTypingUsers,
  selectSocketConnected,
  type ChatState,
} from "./store/slices/chatSlice";
