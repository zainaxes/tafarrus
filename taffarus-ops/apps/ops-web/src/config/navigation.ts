import {
  ArchiveIcon,
  BookOpenTextIcon,
  ChartBarIcon,
  CompassIcon,
  FilmStripIcon,
  FlagIcon,
  HardDrivesIcon,
  HouseIcon,
  IdentificationBadgeIcon,
  ScalesIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  type Icon,
} from "@phosphor-icons/react";

export interface NavItem {
  path: string;
  label: string;
  group: "Overview" | "Governance" | "Ecosystem" | "Storage";
  icon: Icon;
  keywords: string[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    path: "/",
    label: "Home",
    group: "Overview",
    icon: HouseIcon,
    keywords: ["overview", "dashboard", "health", "daily"],
  },
  {
    path: "/analytics",
    label: "Analytics",
    group: "Overview",
    icon: ChartBarIcon,
    keywords: ["countries", "traffic", "retention", "content", "metrics"],
  },
  {
    path: "/users",
    label: "Users & Profiles",
    group: "Governance",
    icon: UsersIcon,
    keywords: ["avatar", "bio", "rename", "ban", "locks", "nuke"],
  },
  {
    path: "/reports",
    label: "Reports",
    group: "Governance",
    icon: FlagIcon,
    keywords: ["triage", "flags", "bugs", "abuse", "moderation"],
  },
  {
    path: "/appeals",
    label: "Appeals",
    group: "Governance",
    icon: ScalesIcon,
    keywords: ["reverse", "restore", "ban appeal", "review"],
  },
  {
    path: "/content",
    label: "Content & Radio",
    group: "Ecosystem",
    icon: FilmStripIcon,
    keywords: ["audio", "clips", "video", "books", "live radio", "takedown"],
  },
  {
    path: "/tadabbur",
    label: "Tadabbur",
    group: "Ecosystem",
    icon: BookOpenTextIcon,
    keywords: ["quran", "hadith", "sync", "translations", "names", "transcripts"],
  },
  {
    path: "/creators",
    label: "Creator Studio",
    group: "Ecosystem",
    icon: IdentificationBadgeIcon,
    keywords: ["badges", "verification", "quotas", "strikes", "channels"],
  },
  {
    path: "/discovery",
    label: "Discovery & Feed",
    group: "Ecosystem",
    icon: CompassIcon,
    keywords: ["shelves", "clips feed", "search", "synonyms", "pin"],
  },
  {
    path: "/system",
    label: "System & Switches",
    group: "Ecosystem",
    icon: SlidersHorizontalIcon,
    keywords: [
      "remote config",
      "kill switch",
      "versions",
      "seo",
      "indexnow",
      "broadcast",
    ],
  },
  {
    path: "/storage/r2",
    label: "Cloudflare R2",
    group: "Storage",
    icon: HardDrivesIcon,
    keywords: ["r2", "bucket", "cdn", "cache", "orphans", "upload"],
  },
  {
    path: "/storage/ia",
    label: "Internet Archive",
    group: "Storage",
    icon: ArchiveIcon,
    keywords: ["ia", "archive.org", "ias3", "mirror", "sync"],
  },
];

export const NAV_GROUPS: NavItem["group"][] = [
  "Overview",
  "Governance",
  "Ecosystem",
  "Storage",
];
