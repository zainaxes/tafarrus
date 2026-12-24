import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { OpsEnv } from "../env";
import { purgeMediaUrls, syncContentOverridesToKv } from "../lib/contentBridge";
import { dbExec, dbTx, toJsonbParam } from "../lib/db";
import {
  fetchIaItemMetadata,
  getIaDownloadUrl,
  getR2PublicUrl,
  isPrivateR2Key,
  putIaObject,
} from "../lib/storageAdapter";

export interface MirrorJobPayload {
  jobId: string;
  direction: "ia_to_r2" | "r2_to_ia";
  sourceBucketOrId: string;
  sourceKey: string;
  targetBucketOrId: string;
  targetKey: string;
  contentItemId: string | null;
  flipActiveUrl: boolean;
  deleteSourceAfter: boolean;
  title?: string;
  mediatype?: string;
  collection?: string;
}

export class StorageMirrorWorkflow extends WorkflowEntrypoint<
  OpsEnv,
  MirrorJobPayload
> {
  async run(event: WorkflowEvent<MirrorJobPayload>, step: WorkflowStep) {
    const p = event.payload;

    try {
      await step.do("mark-running", async () => {
        await dbExec(
          this.env,
          `UPDATE ops.storage_mirror_jobs SET status = 'running', updated_at = $1 WHERE id = $2`,
          [Date.now(), p.jobId]
        );
      });

      if (p.direction === "ia_to_r2") {
        const result = await step.do("stream-ia-to-r2", async () => {
          const sourceUrl = getIaDownloadUrl(p.sourceBucketOrId, p.sourceKey);
          const res = await fetch(sourceUrl);
          if (!res.ok || !res.body) {
            throw new Error(`IA download failed: HTTP ${res.status}`);
          }
          const contentType =
            res.headers.get("Content-Type") || "application/octet-stream";
          const uploaded = await this.env.MAIN_R2.put(p.targetKey, res.body, {
            httpMetadata: { contentType },
          });
          return {
            size:
              uploaded?.size ?? Number(res.headers.get("Content-Length") ?? 0),
            contentType,
          };
        });

        await step.do("update-registry-and-catalog", async () => {
          const now = Date.now();
          const r2RegId = `reg_r2_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
          const r2PublicUrl = getR2PublicUrl(this.env, p.targetKey);
          const iaUrl = getIaDownloadUrl(p.sourceBucketOrId, p.sourceKey);

          await dbTx(this.env, async (tx) => {
            await tx.exec(
              `INSERT INTO ops.storage_registry (
                id, provider, bucket_or_identifier, object_key, content_type,
                size_bytes, mirror_status, is_public, last_synced_at, created_at
              ) VALUES ($1, 'r2', $2, $3, $4, $5, 'mirrored', $6, $7, $7)
              ON CONFLICT (provider, bucket_or_identifier, object_key) DO UPDATE SET
                size_bytes = EXCLUDED.size_bytes,
                content_type = EXCLUDED.content_type,
                mirror_status = 'mirrored',
                last_synced_at = EXCLUDED.last_synced_at`,
              [
                r2RegId,
                this.env.R2_BUCKET_NAME,
                p.targetKey,
                result.contentType,
                result.size,
                !isPrivateR2Key(p.targetKey),
                now,
              ]
            );
            await tx.exec(
              `UPDATE ops.storage_registry
               SET mirror_status = 'mirrored', mirror_ref_id = $1, last_synced_at = $2
               WHERE provider = 'ia' AND bucket_or_identifier = $3 AND object_key = $4`,
              [r2RegId, now, p.sourceBucketOrId, p.sourceKey]
            );

            if (p.contentItemId && p.flipActiveUrl) {
              await tx.exec(
                `UPDATE ops.content_catalog_index
                 SET storage_provider = 'r2',
                     r2_object_key = $1,
                     mirror_url = $2,
                     active_url = $3,
                     updated_at = $4
                 WHERE id = $5`,
                [p.targetKey, iaUrl, r2PublicUrl, now, p.contentItemId]
              );
            }

            await tx.exec(
              `UPDATE ops.storage_mirror_jobs
               SET status = 'completed', bytes_transferred = $1, error_message = NULL, updated_at = $2
               WHERE id = $3`,
              [result.size, now, p.jobId]
            );
          });

          if (p.contentItemId && p.flipActiveUrl) {
            await Promise.all([
              syncContentOverridesToKv(this.env),
              purgeMediaUrls(this.env, [iaUrl, r2PublicUrl]),
            ]);
          }
        });

        return { ok: true, direction: p.direction, bytes: result.size };
      }

      const offloadResult = await step.do("stream-r2-to-ia", async () => {
        if (isPrivateR2Key(p.sourceKey)) {
          throw new Error(
            "Blocked: private R2 objects cannot be mirrored to Internet Archive."
          );
        }
        const obj = await this.env.MAIN_R2.get(p.sourceKey);
        if (!obj) {
          throw new Error(`R2 source object not found: ${p.sourceKey}`);
        }
        const contentType =
          obj.httpMetadata?.contentType || "application/octet-stream";
        const putRes = await putIaObject(this.env, {
          identifier: p.targetBucketOrId,
          filename: p.targetKey,
          body: obj.body,
          contentType,
          contentLength: obj.size,
          autoMakeBucket: true,
          skipDerive: true,
          metadata: {
            title: p.title || p.targetBucketOrId,
            mediatype: p.mediatype || "audio",
            collection:
              p.collection ||
              this.env.IA_DEFAULT_COLLECTION ||
              "opensource_audio",
          },
        });
        if (!putRes.ok) {
          throw new Error(putRes.error || `IA upload failed (${putRes.status})`);
        }
        return { size: obj.size, contentType };
      });

      await step.do("record-ia-mirror", async () => {
        const now = Date.now();
        const iaRegId = `reg_ia_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
        const iaUrl = getIaDownloadUrl(p.targetBucketOrId, p.targetKey);
        const r2Url = getR2PublicUrl(this.env, p.sourceKey);
        const meta = await fetchIaItemMetadata(p.targetBucketOrId);

        await dbTx(this.env, async (tx) => {
          await tx.exec(
            `INSERT INTO ops.ia_items_index (
              identifier, title, mediatype, collection, task_status, public_url,
              metadata_json, last_synced_at, created_at
            ) VALUES ($1, $2, $3, $4, 'queued', $5, $6::jsonb, $7, $7)
            ON CONFLICT (identifier) DO UPDATE SET
              task_status = 'queued',
              metadata_json = COALESCE(EXCLUDED.metadata_json, ops.ia_items_index.metadata_json),
              last_synced_at = EXCLUDED.last_synced_at`,
            [
              p.targetBucketOrId,
              p.title || p.targetBucketOrId,
              p.mediatype || "audio",
              p.collection ||
                this.env.IA_DEFAULT_COLLECTION ||
                "opensource_audio",
              `https://archive.org/details/${encodeURIComponent(p.targetBucketOrId)}`,
              meta ? toJsonbParam(meta.metadata ?? {}) : null,
              now,
            ]
          );
          await tx.exec(
            `INSERT INTO ops.storage_registry (
              id, provider, bucket_or_identifier, object_key, content_type,
              size_bytes, mirror_status, is_public, last_synced_at, created_at
            ) VALUES ($1, 'ia', $2, $3, $4, $5, 'queued', TRUE, $6, $6)
            ON CONFLICT (provider, bucket_or_identifier, object_key) DO UPDATE SET
              size_bytes = EXCLUDED.size_bytes,
              mirror_status = 'queued',
              last_synced_at = EXCLUDED.last_synced_at`,
            [
              iaRegId,
              p.targetBucketOrId,
              p.targetKey,
              offloadResult.contentType,
              offloadResult.size,
              now,
            ]
          );
          await tx.exec(
            `UPDATE ops.storage_registry
             SET mirror_status = 'mirrored', mirror_ref_id = $1, last_synced_at = $2
             WHERE provider = 'r2' AND bucket_or_identifier = $3 AND object_key = $4`,
            [iaRegId, now, this.env.R2_BUCKET_NAME, p.sourceKey]
          );

          if (p.contentItemId) {
            await tx.exec(
              `UPDATE ops.content_catalog_index
               SET mirror_url = $1,
                   active_url = CASE WHEN $2 THEN $1 ELSE active_url END,
                   storage_provider = CASE WHEN $2 THEN 'ia' ELSE storage_provider END,
                   updated_at = $3
               WHERE id = $4`,
              [iaUrl, p.flipActiveUrl, now, p.contentItemId]
            );
          }
        });

        if (p.contentItemId && p.flipActiveUrl) {
          await Promise.all([
            syncContentOverridesToKv(this.env),
            purgeMediaUrls(this.env, [r2Url]),
          ]);
        }

        if (p.deleteSourceAfter) {
          await this.env.MAIN_R2.delete(p.sourceKey);
          await dbExec(
            this.env,
            `DELETE FROM ops.storage_registry WHERE provider = 'r2' AND object_key = $1`,
            [p.sourceKey]
          );
          await purgeMediaUrls(this.env, [r2Url]);
        }

        await dbExec(
          this.env,
          `UPDATE ops.storage_mirror_jobs
           SET status = 'completed', bytes_transferred = $1, error_message = NULL, updated_at = $2
           WHERE id = $3`,
          [offloadResult.size, now, p.jobId]
        );
      });

      return { ok: true, direction: p.direction, bytes: offloadResult.size };
    } catch (err) {
      await step.do("mark-failed", async () => {
        await dbExec(
          this.env,
          `UPDATE ops.storage_mirror_jobs SET status = 'failed', error_message = $1, updated_at = $2 WHERE id = $3`,
          [
            err instanceof Error ? err.message : "Mirror workflow failed",
            Date.now(),
            p.jobId,
          ]
        );
      });
      throw err;
    }
  }
}
