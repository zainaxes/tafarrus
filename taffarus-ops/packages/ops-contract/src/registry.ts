export const PLATFORM_MODULES = [
  "tadabbur",
  "audio_library",
  "clips",
  "books",
  "live_radio",
  "creator_uploads",
  "signups",
  "profile_edits",
  "offline_downloads",
  "car_mode",
  "search",
  "reports",
  "supporter_prompts",
  "location_notifications",
] as const;

export type PlatformModule = (typeof PLATFORM_MODULES)[number];

export const USER_PERMISSIONS = [
  "can_upload",
  "can_post_clips",
  "can_edit_profile",
  "can_submit_reports",
  "can_share_lists",
] as const;

export type UserPermission = (typeof USER_PERMISSIONS)[number];

export const ENTITY_TYPES = [
  "profile",
  "audio",
  "clip",
  "book",
  "quran_ayah",
  "quran_word",
  "hadith",
  "name_entry",
  "live_radio",
  "transcript",
  "creator_channel",
  "app_bug",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export type ClientPlatform = "web" | "android" | "desktop" | "creator";

export interface GlobalControlState {
  version: number;
  updatedAt: number;
  modules: Record<PlatformModule, boolean>;
  versions: {
    android: { min: string; latest: string; force: boolean };
    desktop: { min: string; latest: string; force: boolean };
  };
  banner: {
    enabled: boolean;
    message: string;
    linkUrl: string | null;
    platforms: ClientPlatform[];
    countries: string[]; // empty = all countries
  };
  supporterPrompt: {
    enabled: boolean;
    cooldownHours: number;
    minSessions: number;
    regions: string[];
  };
  security: {
    strictTurnstile: boolean;
    scraperShieldMode: "normal" | "strict";
  };
  storageOverrides: Record<string, string>; // entityId -> active mirror CDN URL
}

export interface EdgeUserLock {
  banned: boolean;
  bannedUntil: number | null;
  shadowMuted: boolean;
  logoutBefore: number;
  locks: Partial<Record<UserPermission, number>>; // 0 = permanent, >0 = unix epoch ms
}

export const DEFAULT_GLOBAL_STATE: GlobalControlState = {
  version: 1,
  updatedAt: 0,
  modules: {
    tadabbur: true,
    audio_library: true,
    clips: true,
    books: true,
    live_radio: true,
    creator_uploads: true,
    signups: true,
    profile_edits: true,
    offline_downloads: true,
    car_mode: true,
    search: true,
    reports: true,
    supporter_prompts: true,
    location_notifications: true,
  },
  versions: {
    android: { min: "1.0.0", latest: "1.0.0", force: false },
    desktop: { min: "1.0.0", latest: "1.0.0", force: false },
  },
  banner: {
    enabled: false,
    message: "",
    linkUrl: null,
    platforms: ["web", "android", "desktop"],
    countries: [],
  },
  supporterPrompt: {
    enabled: true,
    cooldownHours: 168,
    minSessions: 3,
    regions: [],
  },
  security: {
    strictTurnstile: false,
    scraperShieldMode: "normal",
  },
  storageOverrides: {},
};
