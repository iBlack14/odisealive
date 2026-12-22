import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { webhookDeliveries, webhooks } from '../src/db/schema.ts';
import { signWebhookPayload, validateSafeWebhookUrl } from '../src/shared/rules.ts';

export async function dispatchOrgWebhooks(orgId: string, event: string, data: Record<string, unknown>) {
  let rows: Array<{ id: string; url: string; eventsJson: string; secret: string }> = [];
  try {
    rows = await db
      .select({
        id: webhooks.id,
        url: webhooks.url,
        eventsJson: webhooks.eventsJson,
        secret: webhooks.secret,
      })
      .from(webhooks)
      .where(and(eq(webhooks.orgId, orgId), eq(webhooks.active, 1)));
  } catch (error) {
    console.error('Webhook query failed:', error);
    return;
  }

  const payload = JSON.stringify({
    id: `evt_${crypto.randomUUID().slice(0, 12)}`,
    event,
    createdAt: new Date().toISOString(),
    data,
  });
  const ts = Math.floor(Date.now() / 1000);

  for (const wh of rows) {
    let subscribed: string[] = [];
    try {
      subscribed = JSON.parse(wh.eventsJson) as string[];
    } catch {
      subscribed = [];
    }
    if (!subscribed.includes(event) && !subscribed.includes('*')) continue;

    const urlCheck = validateSafeWebhookUrl(wh.url);
    let statusCode = 0;
    let success = 0;

    if (urlCheck.valid) {
      const signature = signWebhookPayload(payload, wh.secret, ts);
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(wh.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Odisea-Timestamp': String(ts),
            'X-Odisea-Signature': `t=${ts},v1=${signature}`,
          },
          body: payload,
          signal: controller.signal,
        });
        clearTimeout(timer);
        statusCode = resp.status;
        success = resp.ok ? 1 : 0;
      } catch {
        statusCode = 504;
        success = 0;
      }
    } else {
      statusCode = 400;
      success = 0;
    }

    try {
      await db.insert(webhookDeliveries).values({
        id: `whd_${crypto.randomUUID().slice(0, 12)}`,
        webhookId: wh.id,
        orgId,
        event,
        statusCode,
        success,
        payloadPreview: payload.slice(0, 280),
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Webhook delivery insert failed:', error);
    }
  }
}
