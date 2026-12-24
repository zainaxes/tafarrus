import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { OpsEnv } from "../env";
import {
  purgeMediaUrls,
  syncContentOverridesToKv,
} from "../lib/contentBridge";
import { syncCreatorQuotaToKv } from "../lib/creatorBridge";
import { dbExec, dbQuery } from "../lib/db";
import { syncUserLockToKv } from "../lib/kvSync";

export interface NukePayload {
  userId: string;
  actionId: string;
  actorId: string;
  reason: string;
  ipAddress?: string | null;
  deviceHash?: string | null;
}

export class AccountNukeWorkflow extends WorkflowEntrypoint<
  OpsEnv,
  NukePayload
> {
  async run(event: WorkflowEvent<NukePayload>, step: WorkflowStep) {
    const { userId, actorId, actionId, reason, ipAddress, deviceHash } =
      event.payload;

    await step.do("lock-edge-and-revoke-sessions", async () => {
      const now = Date.now();
      await dbExec(
        this.env,
        `INSERT INTO ops.user_locks (
          user_id, is_banned, banned_until, is_shadow_muted,
          locked_permissions_json, force_logout_before, updated_at
        ) VALUES ($1, TRUE, NULL, TRUE, '{}'::jsonb, $2, $2)
        ON CONFLICT (user_id) DO UPDATE SET
          is_banned = TRUE,
          banned_until = NULL,
          is_shadow_muted = TRUE,
          force_logout_before = $2,
          updated_at = $2`,
        [userId, now]
      );
      await dbExec(
        this.env,
        `UPDATE ops.creator_profiles_ops
         SET uploads_paused = TRUE, clips_paused = TRUE, updated_at = $1
         WHERE creator_id = $2`,
        [now, userId]
      );
      await Promise.all([
        syncUserLockToKv(this.env, userId),
        syncCreatorQuotaToKv(this.env, userId),
      ]);
    });

    await step.do("purge-owned-content-and-r2", async () => {
      const now = Date.now();
      const items = await dbQuery<{
        id: string;
        r2_object_key: string | null;
        active_url: string;
        primary_url: string;
        mirror_url: string | null;
      }>(
        this.env,
        `SELECT id, r2_object_key, active_url, primary_url, mirror_url
         FROM ops.content_catalog_index
         WHERE creator_id = $1 AND visibility != 'hard_deleted'`,
        [userId]
      );

      const urlsToPurge: Array<string | null> = [];
      for (const item of items) {
        if (item.r2_object_key) {
          await this.env.MAIN_R2.delete(item.r2_object_key).catch(
            () => undefined
          );
          await dbExec(
            this.env,
            `DELETE FROM ops.storage_registry WHERE provider = 'r2' AND object_key = $1`,
            [item.r2_object_key]
          );
        }
        urlsToPurge.push(item.active_url, item.primary_url, item.mirror_url);
      }

      if (items.length > 0) {
        await dbExec(
          this.env,
          `UPDATE ops.content_catalog_index
           SET visibility = 'hard_deleted', soft_delete_purge_at = NULL, updated_at = $1
           WHERE creator_id = $2`,
          [now, userId]
        );
        await Promise.all([
          syncContentOverridesToKv(this.env),
          purgeMediaUrls(this.env, urlsToPurge),
        ]);
      }

      return { purgedItems: items.length };
    });

    await step.do("ban-supabase-auth", async () => {
      const baseUrl = this.env.SUPABASE_URL.replace(/\/+$/, "");
      const res = await fetch(
        `${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "PUT",
          headers: {
            apikey: this.env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${this.env.SUPABASE_SERVICE_ROLE_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ban_duration: "876000h" }),
        }
      );
      if (!res.ok) {
        throw new Error(`Supabase ban failed with HTTP ${res.status}`);
      }
    });

    if (ipAddress || deviceHash) {
      await step.do("block-identities", async () => {
        const now = Date.now();
        if (ipAddress) {
          await dbExec(
            this.env,
            `INSERT INTO ops.blocked_identities (id, kind, value, reason, expires_at, added_by, created_at)
             VALUES ($1, 'ip', $2, $3, NULL, $4, $5)
             ON CONFLICT (value) DO NOTHING`,
            [`blk_ip_${actionId}`, ipAddress, reason, actorId, now]
          );
        }
        if (deviceHash) {
          await dbExec(
            this.env,
            `INSERT INTO ops.blocked_identities (id, kind, value, reason, expires_at, added_by, created_at)
             VALUES ($1, 'device_hash', $2, $3, NULL, $4, $5)
             ON CONFLICT (value) DO NOTHING`,
            [`blk_dv_${actionId}`, deviceHash, reason, actorId, now]
          );
        }
        const rows = await dbQuery<{
          kind: string;
          value: string;
          expires_at: number | null;
        }>(
          this.env,
          `SELECT kind, value, expires_at FROM ops.blocked_identities
           WHERE expires_at IS NULL OR expires_at > $1`,
          [now]
        );
        await this.env.OPS_KV.put("control:blocked_ids", JSON.stringify(rows));
      });
    }

    await step.do("log-workflow-complete", async () => {
      await dbExec(
        this.env,
        `UPDATE ops.moderation_actions
         SET internal_note = COALESCE(internal_note, '') || ' [nuke_completed]'
         WHERE id = $1`,
        [actionId]
      );
      return { nuked: userId, by: actorId };
    });
  }
}
