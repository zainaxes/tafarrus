export interface OpsEnv {
  OPS_KV: KVNamespace;
  MAIN_R2: R2Bucket;
  BOOKS_R2: R2Bucket;
  LAWAIH_R2: R2Bucket;
  OPS_QUEUE: Queue<OpsQueueMessage>;
  OPS_ANALYTICS: AnalyticsEngineDataset;
  NUKE_WORKFLOW: Workflow;
  MIRROR_WORKFLOW: Workflow;
  YUGABYTE_HD: Hyperdrive;

  // Public vars
  OPS_ENV: string;
  PUBLIC_APP_ORIGIN: string;
  CREATOR_ORIGIN: string;
  OPS_ORIGIN: string;
  EMAIL_FROM: string;
  R2_BUCKET_NAME: string;
  R2_PUBLIC_BASE_URL: string;
  IA_DEFAULT_COLLECTION: string;
  IA_UPLOADER_EMAIL?: string; // Optional default email for IA Library Sync

  // Secrets (set via `wrangler secret put`)
  CF_ACCESS_TEAM_DOMAIN: string; // e.g. https://taffarus.cloudflareaccess.com
  CF_ACCESS_AUD: string;
  APPEAL_SIGNING_SECRET: string; // 32+ byte random hex
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  CF_ZONE_ID: string;
  CF_PURGE_TOKEN: string;
  IA_ACCESS_KEY?: string;
  IA_SECRET_KEY?: string;
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_API_TOKEN?: string; // Token with Account Analytics: Read permission
  INDEXNOW_KEY?: string; // Static IndexNow key hosted at https://taffarus.com/{key}.txt
  SITEMAP_REBUILD_HOOK?: string; // Optional webhook URL on taffarus.com
  OPS_INTERNAL_SECRET?: string; // Shared secret for /v1/internal/* live sync calls
  OTP_RELAY_SECRET?: string; // Shared secret for /v1/internal/email/send OTP relay from main Worker
}

export type AdminRole =
  | "super_admin"
  | "content_qa"
  | "moderator"
  | "creator_ops"
  | "engineer"
  | "auditor";

export interface AdminIdentity {
  id: string;
  email: string;
  displayName: string;
  role: AdminRole;
  ip: string;
}

export type OpsQueueMessage =
  | {
      type: "dispatch_moderation_notice";
      actionId: string;
      noticeId: string;
      userEmail: string | null;
      subject: string;
      title: string;
      body: string;
      appealUrl: string | null;
    }
  | {
      type: "dispatch_report_update";
      noticeId: string;
      userEmail: string | null;
      subject: string;
      body: string;
      deepLink: string | null;
    }
  | {
      type: "purge_cdn_urls";
      urls: string[];
    };
