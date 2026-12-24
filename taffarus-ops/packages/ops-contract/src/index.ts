export {
  PLATFORM_MODULES,
  USER_PERMISSIONS,
  ENTITY_TYPES,
  DEFAULT_GLOBAL_STATE,
  type PlatformModule,
  type UserPermission,
  type EntityType,
  type ClientPlatform,
  type GlobalControlState,
  type EdgeUserLock,
} from "./registry";

export {
  KV_GLOBAL_STATE_KEY,
  KV_RESERVED_TERMS_KEY,
  KV_BLOCKED_IDS_KEY,
  KV_CONTENT_OVERRIDES_KEY,
  KV_BANNED_HASHES_KEY,
  KV_SEO_RULES_KEY,
  kvUserLockKey,
  kvCreatorQuotaKey,
  getGlobalControlState,
  resetGlobalControlStateCache,
  enforcePlatformControl,
  checkBlockedIdentity,
  checkReservedOrBlockedTerm,
  checkBannedFileHash,
  checkCreatorUploadQuota,
  getContentOverride,
  getSeoEdgeRule,
  type KvJsonReader,
  type GuardResult,
} from "./edge-guard";

export {
  recordTelemetry,
  type AnalyticsDatasetWriter,
  type TelemetryEvent,
} from "./telemetry";
