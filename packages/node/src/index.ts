import { SublayHttpClient, ClientConfig } from "./core/client";
import * as AppNotifications from "./modules/app-notifications";
import * as Auth from "./modules/auth";
import * as Chat from "./modules/chat";
import * as Collections from "./modules/collections";
import * as Comments from "./modules/comments";
import * as Connections from "./modules/connections";
import * as Entities from "./modules/entities";
import * as Events from "./modules/events";
import * as Follows from "./modules/follows";
import * as HostedApps from "./modules/hosted-apps";
import * as Push from "./modules/push";
import * as Reports from "./modules/reports";
import * as Reputation from "./modules/reputation";
import * as Search from "./modules/search";
import * as Ai from "./modules/ai";
import * as Spaces from "./modules/spaces";
import * as Storage from "./modules/storage";
import * as TablesManagement from "./modules/tables-management";
import * as Users from "./modules/users";
import * as Workspaces from "./modules/workspaces";
import { createTableAccessor } from "./modules/tables";
import { TableAccessor, TableRow } from "./interfaces/Table";

type BoundModule<
  T extends Record<string, (client: SublayHttpClient, ...args: any[]) => any>
> = {
  [K in keyof T]: (
    ...args: Parameters<T[K]> extends [any, ...infer R] ? R : never
  ) => ReturnType<T[K]>;
};

export class SublayClient {
  private http: SublayHttpClient;

  public appNotifications: BoundModule<typeof AppNotifications>;
  public auth: BoundModule<typeof Auth>;
  public chat: BoundModule<typeof Chat>;
  public collections: BoundModule<typeof Collections>;
  public comments: BoundModule<typeof Comments>;
  public connections: BoundModule<typeof Connections>;
  public entities: BoundModule<typeof Entities>;
  public events: BoundModule<typeof Events>;
  public follows: BoundModule<typeof Follows>;
  public hostedApps: BoundModule<typeof HostedApps>;
  public push: BoundModule<typeof Push>;
  public reports: BoundModule<typeof Reports>;
  public reputation: BoundModule<typeof Reputation>;
  public search: BoundModule<typeof Search>;
  /** The acting user's AI usage against the project's per-user AI limits. */
  public ai: BoundModule<typeof Ai>;
  public spaces: BoundModule<typeof Spaces>;
  public storage: BoundModule<typeof Storage>;
  public users: BoundModule<typeof Users>;
  public workspaces: BoundModule<typeof Workspaces>;
  /** Table-management (DDL) — service-key only. */
  public tables: BoundModule<typeof TablesManagement>;

  private constructor(http: SublayHttpClient) {
    this.http = http;
    this.appNotifications = bindModule(AppNotifications, this.http);
    this.auth = bindModule(Auth, this.http);
    this.chat = bindModule(Chat, this.http);
    this.collections = bindModule(Collections, this.http);
    this.comments = bindModule(Comments, this.http);
    this.connections = bindModule(Connections, this.http);
    this.entities = bindModule(Entities, this.http);
    this.events = bindModule(Events, this.http);
    this.follows = bindModule(Follows, this.http);
    this.hostedApps = bindModule(HostedApps, this.http);
    this.push = bindModule(Push, this.http);
    this.reports = bindModule(Reports, this.http);
    this.reputation = bindModule(Reputation, this.http);
    this.search = bindModule(Search, this.http);
    this.ai = bindModule(Ai, this.http);
    this.spaces = bindModule(Spaces, this.http);
    this.storage = bindModule(Storage, this.http);
    this.users = bindModule(Users, this.http);
    this.workspaces = bindModule(Workspaces, this.http);
    this.tables = bindModule(TablesManagement, this.http);
  }

  /**
   * Callable row-operations accessor for a custom table:
   * `client.table<EventRow>("Events").find(...)`. A net-new pattern — the flat
   * `bindModule` namespace can't capture a per-call table name.
   */
  table<T = TableRow>(name: string): TableAccessor<T> {
    return createTableAccessor<T>(this.http, name);
  }

  static async init(config: ClientConfig): Promise<SublayClient> {
    const http = new SublayHttpClient(config);
    await verifyClient(http);
    return new SublayClient(http);
  }
}

function bindModule<
  T extends Record<string, (client: SublayHttpClient, ...args: any[]) => any>
>(module: T, client: SublayHttpClient): BoundModule<T> {
  const bound: any = {};
  for (const key in module) {
    bound[key] = (...args: any[]) => module[key](client, ...args);
  }
  return bound;
}

async function verifyClient(client: SublayHttpClient): Promise<void> {
  try {
    await client.internalInstance.get("/service/verify");
  } catch (err: any) {
    throw new Error("[Sublay] Invalid API key or project ID.");
  }
}

// Export pagination types
export type {
  PaginatedResponse,
  PaginationMetadata,
  CursorPaginatedResponse,
  CursorPagination,
} from "./interfaces/IPaginatedResponse";

// Export custom-table types
export type {
  TableAccessor,
  TableRow,
  TableQuery,
  DbFilter,
  DbFilterOperator,
  CustomColumnType,
  CustomColumnDefinition,
  CreateTableProps,
  CreateTableResult,
  ReadAccess,
  InsertAccess,
  ModifyAccess,
  AdoptExistingColumn,
  TableAccessSettings,
  TableColumnDescription,
  TableDescription,
  FetchTableProps,
  UpdateTableAccessProps,
  UpdateTableAccessResult,
  BulkDeleteProps,
  BulkDeleteResult,
  BulkCreateResult,
} from "./interfaces/Table";
export type { AddColumnProps } from "./modules/tables-management/addColumn";
export type {
  FetchOrCreateUserByForeignIdProps,
  FetchOrCreateUserByForeignIdResult,
} from "./modules/users/fetchOrCreateUserByForeignId";
export type {
  FetchOrCreateEntityByForeignIdProps,
  FetchOrCreateEntityByForeignIdResult,
} from "./modules/entities/fetchOrCreateEntityByForeignId";
export type {
  CreateDirectConversationProps,
  CreateDirectConversationResult,
} from "./modules/chat/createDirectConversation";

// Export commonly used interfaces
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
} from "./interfaces/Entity";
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
} from "./interfaces/Event";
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
  CommentsSortBy,
  CommentReplySortBy,
} from "./interfaces/Comment";
export type {
  User,
  UserFull,
  AuthUser,
  UserSuspension,
  UserSummary,
  UserRole,
  UserInclude,
  UserIncludeArray,
  UserIncludeParam,
} from "./interfaces/User";
export type {
  SpaceReputationContextParams,
  SpaceReputationUserParams,
} from "./interfaces/SpaceReputation";
export type {
  EmailVerificationOptions,
  EmailVerificationRequiredResponse,
  EmailNotVerifiedErrorBody,
} from "./interfaces/EmailVerification";
export type { SignUpProps, SignUpResponse } from "./modules/auth/signUp";
export type { SignInProps, SignInResponse } from "./modules/auth/signIn";
export type { SignOutProps, SignOutPushUnbindSkipped } from "./modules/auth/signOut";
export type {
  RequestNewAccessTokenProps,
  RequestNewAccessTokenResponse,
} from "./modules/auth/requestNewAccessToken";
export type {
  VerifyAccessTokenProps,
  VerifyAccessTokenResponse,
  VerifyAccessTokenInactiveReason,
} from "./modules/auth/verifyAccessToken";
export { sublayAuth, SublayAuthError } from "./middleware/sublayAuth";
export type { SublayAuthRefusalReason } from "./middleware/sublayAuth";
export type {
  SearchContentProps,
  ContentSearchResult,
  ContentSearchChatMessage,
  SearchContentResponse,
} from "./modules/search/searchContent";
export type {
  SearchUsersProps,
  UserSearchResult,
  SearchUsersResponse,
} from "./modules/search/searchUsers";
export type { AskContentProps, AskContentEvent } from "./modules/search/askContent";
export type {
  AiUsage,
  AiUsageEntry,
  AiUsagePeriod,
  AskFinishReason,
} from "./interfaces/AiUsage";
export type { FetchAiUsageProps } from "./modules/ai/fetchAiUsage";
export type {
  SearchSpacesProps,
  SpaceSearchResult,
  SearchSpacesResponse,
} from "./modules/search/searchSpaces";
export type {
  MatchUsersProps,
  MatchUsersCommonProps,
  MatchUsersResponse,
  UserMatchResult,
} from "./modules/search/matchUsers";
export type { VerifyEmailProps } from "./modules/auth/verifyEmail";
export type { UserSearchParams } from "./interfaces/UserSearch";
export type { SpaceSearchParams, SpaceSearchFields } from "./interfaces/SpaceSearch";
export type { Collection, DeleteCollectionResponse } from "./interfaces/Collection";
export type {
  Space,
  SpaceDetailed,
  SpaceWithPermissions,
  SpaceSummary,
  SpaceBreadcrumb,
  SpaceBreadcrumbEntry,
  VisibleSpaceBreadcrumbEntry,
  HiddenSpaceBreadcrumbEntry,
  SpaceInclude,
  SpaceIncludeArray,
  SpaceIncludeParam,
} from "./interfaces/Space";
export type { SpaceMember, SpaceMemberWithUser } from "./interfaces/SpaceMember";
export type {
  Workspace,
  WorkspaceMember,
  WorkspaceOwnerProfile,
  WorkspaceInvitation,
  MyWorkspaceInvitation,
  WorkspaceInvitationInviter,
  WorkspaceCapability,
  WorkspaceInvitationStatus,
  WorkspaceAuthorityReason,
  WorkspaceAuthorityReasonDetail,
  WorkspaceRosterReason,
  WorkspaceRosterEntry,
  WorkspaceRosterResponse,
  WorkspaceRosterCountsResponse,
  WorkspaceStandingUser,
  WorkspaceMemberStanding,
  WorkspaceAuthority,
  RemoveWorkspaceMemberFromSubtreeResponse,
  SkippedWorkspace,
  WorkspaceInclude,
  WorkspaceIncludeArray,
  WorkspaceIncludeParam,
  WorkspaceMemberInclude,
  WorkspaceMemberIncludeArray,
  WorkspaceMemberIncludeParam,
  WorkspaceListRelation,
  WorkspaceListSortDir,
} from "./interfaces/Workspace";
export type { UpdateMyWorkspaceMembershipProps } from "./modules/workspaces/updateMyWorkspaceMembership";
export type {
  Rule,
  FetchSpaceRulesResponse,
  ReorderRulesResponse,
} from "./interfaces/Rule";
export type { FollowRow, FollowStatus } from "./interfaces/Follow";
export type { BlockRow, BlockStatus } from "./interfaces/Block";
export type {
  AcceptedConnectionRow,
  ConnectionRow,
  ConnectionRowStatus,
  ConnectionStatus,
} from "./interfaces/Connection";
export type {
  Conversation,
  ConversationPreview,
  ConversationPreviewLastMessage,
  ConversationType,
} from "./interfaces/Conversation";
export type {
  ConversationMember,
  ConversationMemberRole,
  CheckMyConversationMembershipResponse,
} from "./interfaces/ConversationMember";
export type { SpaceReportAction } from "./modules/spaces/handleSpaceReport";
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
} from "./interfaces/ChatMessage";
export type { SendMessageResponse } from "./modules/chat/sendMessage";
export type { MessageReaction, FetchMessageReactionsResponse } from "./modules/chat/fetchReactions";
export type { Reaction, ReactionType, ReactionCounts } from "./interfaces/Reaction";
export type { UnifiedAppNotification, PotentiallyPopulatedUnifiedAppNotification } from "./interfaces/AppNotification";
export type { PushDeviceResult, SendPushResult } from "./interfaces/Push";
export { PUSH_EVENT_TYPES, MUTE_DURATIONS } from "./interfaces/Push";
export type {
  PushEventType,
  MuteDuration,
  NotificationPreferences,
  PushDeviceIdentifier,
  WebPushSubscription,
} from "./interfaces/Push";
export type { UpdateNotificationPreferencesProps } from "./modules/push/updateNotificationPreferences";
export type {
  MuteConversationProps,
  MuteConversationResult,
} from "./modules/chat/muteConversation";
export type {
  Report,
  CreateReportResponse,
  UserReport,
  ReportTargetType,
  ReportReason,
  ReportStatus,
  ReportEntityTarget,
  ReportCommentTarget,
  ReportMessageTarget,
  ReportSpace,
} from "./interfaces/Report";
export type {
  ReputationGrant,
  ReputationGrantSourceType,
  ReputationGrantTargetType,
  ReputationGrantTargetFilter,
  NullableReputationGrantTargetFilter,
  GrantWriteCommonProps,
  GrantSummary,
  ReputationGrantInclude,
  ReputationGrantIncludeArray,
  ReputationGrantIncludeParam,
} from "./interfaces/ReputationGrant";
export type { CreateReputationGrantProps } from "./modules/reputation/createReputationGrant";
export type { MintReputationGrantProps } from "./modules/reputation/mintReputationGrant";
export type {
  FetchManyReputationGrantsProps,
  FetchManyReputationGrantsFilter,
  FetchManyReputationGrantsResponse,
} from "./modules/reputation/fetchManyReputationGrants";
export type {
  File,
  FileImage,
  FileImageVariant,
  FilesInclude,
  FilesIncludeArray,
  FilesIncludeParam,
} from "./interfaces/File";
export type {
  UploadFile,
  ImageSlotUpload,
  ImageListUpload,
  FileListUpload,
} from "./core/formData";
export type {
  CheckSlugAvailabilityProps,
  CheckSlugAvailabilityResponse,
} from "./modules/spaces/checkSlugAvailability";
export type {
  CheckUsernameAvailabilityProps,
  CheckUsernameAvailabilityResponse,
} from "./modules/users/checkUsernameAvailability";
