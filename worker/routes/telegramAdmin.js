/**
 * Taffarus Prompt 2 — Optional Solo-Founder Telegram Alert & 1-Tap Moderation Webhook
 *
 * Activated only when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ADMIN_CHAT_ID` are set on the Worker.
 */

import { UUID_RE, supabaseServiceFetch } from '../authMiddleware.js';
import { enqueueOpsJob, timingSafeEqualStr, writeOpsAuditLog } from '../opsPolicy.js';

export async function sendTelegramModerationAlert(env, track, latestReason) {
  const botToken = String(env?.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(env?.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  if (!botToken || !chatId || !track?.id) return;

  const text = [
    'Taffarus Auto-Hide Alert (3+ Reports)',
    `Title: ${String(track.title || 'Untitled').slice(0, 140)}`,
    `Category: ${track.category_slug || 'unknown'}`,
    `Latest Reason: ${latestReason || 'community_report'}`,
    `Track ID: ${track.id}`,
  ].join('\n');

  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Restore Live', callback_data: `restore:${track.id}` },
            { text: 'Takedown & Blacklist', callback_data: `blacklist:${track.id}` },
          ],
          [{ text: 'Suspend Uploader', callback_data: `ban:${track.id}` }],
        ],
      },
    }),
  });
}

/**
 * POST /api/webhooks/telegram — Fail-closed secret-verified Telegram callback handler.
 */
export async function handleTelegramWebhook(request, env) {
  const botToken = String(env?.TELEGRAM_BOT_TOKEN || '').trim();
  const adminChatId = String(env?.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  const expectedSecret = String(env?.TELEGRAM_WEBHOOK_SECRET || '').trim();

  // Fail closed unless bot token, admin chat ID, AND webhook secret are all configured
  if (!botToken || !adminChatId || !expectedSecret) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Telegram moderation webhook is not securely configured' }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const provided = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
  if (!timingSafeEqualStr(provided, expectedSecret)) {
    return new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: false }), { status: 400 });
  }

  const cb = update?.callback_query;
  if (!cb) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const msgChatId = String(cb.message?.chat?.id || '');
  if (!timingSafeEqualStr(msgChatId, adminChatId)) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized chat' }), { status: 403 });
  }

  const [action, trackId] = String(cb.data || '').split(':');
  if (!UUID_RE.test(trackId || '')) {
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }

  const trackRes = await supabaseServiceFetch(
    env,
    `tracks?id=eq.${encodeURIComponent(trackId)}&select=id,uploaded_by,media_sha256,audio_fingerprint,r2_hot_key,moderation_status,deleted_at&limit=1`
  );
  const rows = trackRes.ok ? await trackRes.json() : [];
  const track = Array.isArray(rows) ? rows[0] : null;
  let answerText = 'Done';
  const telegramActor = {
    id: `telegram:${String(cb.from?.id || 'admin')}`,
    email: cb.from?.username ? `@${cb.from.username}` : null,
    role: 'admin',
    stepUpVerified: true,
    authMethod: 'telegram_webhook_secret',
  };

  if (track) {
    const nowIso = new Date().toISOString();
    if (action === 'restore') {
      await supabaseServiceFetch(env, `tracks?id=eq.${encodeURIComponent(trackId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          moderation_status: 'published',
          moderation_reason: null,
          is_verified_sunni: true,
          deleted_at: null,
        }),
      });
      await writeOpsAuditLog(env, {
        actor: telegramActor,
        capability: 'content.restore',
        action: 'telegram.track.restore',
        targetType: 'track',
        targetId: trackId,
        beforeState: { moderation_status: track.moderation_status, deleted_at: track.deleted_at },
        afterState: { moderation_status: 'published', deleted_at: null },
        reason: 'Restored live via verified Telegram moderation callback',
      });
      answerText = 'Restored live';
    } else if (action === 'blacklist') {
      if (track.media_sha256) {
        await supabaseServiceFetch(env, 'blocked_media_hashes', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates' },
          body: JSON.stringify({
            sha256: track.media_sha256,
            audio_fingerprint: track.audio_fingerprint || null,
            reason: 'Blacklisted via Telegram admin action',
          }),
        });
      }
      // Soft-delete track & enqueue durable asset purge (no irreversible orphan-leaving DELETE)
      await supabaseServiceFetch(env, `tracks?id=eq.${encodeURIComponent(trackId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          moderation_status: 'rejected',
          moderation_reason: 'Blacklisted via Telegram admin action',
          deleted_at: nowIso,
          deleted_by: telegramActor.id,
          delete_reason: 'Blacklisted via Telegram admin action',
        }),
      });
      await enqueueOpsJob(env, {
        jobType: 'asset_cleanup',
        payload: { target_type: 'track', target_id: trackId, r2_hot_key: track.r2_hot_key || null },
        priority: 80,
        idempotencyKey: `cleanup:track:${trackId}:${nowIso.slice(0, 10)}`,
        createdBy: telegramActor.id,
      }).catch(() => {});
      await writeOpsAuditLog(env, {
        actor: telegramActor,
        capability: 'content.takedown',
        action: 'telegram.track.blacklist',
        targetType: 'track',
        targetId: trackId,
        beforeState: { moderation_status: track.moderation_status, deleted_at: track.deleted_at },
        afterState: { moderation_status: 'rejected', deleted_at: nowIso },
        reason: 'Blacklisted and soft-deleted via verified Telegram moderation callback',
      });
      answerText = 'Taken down & blacklisted';
    } else if (action === 'ban' && track.uploaded_by) {
      await Promise.all([
        supabaseServiceFetch(env, `user_profiles?id=eq.${encodeURIComponent(track.uploaded_by)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            account_status: 'suspended',
            is_banned: true,
            can_upload: false,
            ban_reason: 'Suspended by Taffarus admin moderation',
            banned_at: nowIso,
            session_revoked_at: nowIso,
          }),
        }),
        supabaseServiceFetch(env, `creator_profiles?id=eq.${encodeURIComponent(track.uploaded_by)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            account_status: 'suspended',
            is_banned: true,
            can_upload: false,
            ban_reason: 'Suspended by Taffarus admin moderation',
            banned_at: nowIso,
            session_revoked_at: nowIso,
          }),
        }),
        supabaseServiceFetch(env, `tracks?id=eq.${encodeURIComponent(trackId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            moderation_status: 'rejected',
            moderation_reason: 'Removed due to uploader suspension',
            deleted_at: nowIso,
            deleted_by: telegramActor.id,
            delete_reason: 'Removed due to uploader suspension',
          }),
        }),
      ]);
      await enqueueOpsJob(env, {
        jobType: 'revoke_user_sessions',
        payload: { user_id: track.uploaded_by, reason: 'Suspended via Telegram moderation' },
        priority: 95,
        idempotencyKey: `revoke:${track.uploaded_by}:${nowIso.slice(0, 16)}`,
        createdBy: telegramActor.id,
      }).catch(() => {});
      await writeOpsAuditLog(env, {
        actor: telegramActor,
        capability: 'users.ban',
        action: 'telegram.user.suspend',
        targetType: 'user',
        targetId: track.uploaded_by,
        beforeState: { is_banned: false, account_status: 'active' },
        afterState: { is_banned: true, account_status: 'suspended', session_revoked_at: nowIso },
        reason: `Suspended uploader of track ${trackId} via verified Telegram moderation callback`,
      });
      answerText = 'Uploader suspended';
    }
  }

  await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      callback_query_id: cb.id,
      text: answerText,
    }),
  }).catch(() => {});

  return new Response(JSON.stringify({ ok: true, action, trackId }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
