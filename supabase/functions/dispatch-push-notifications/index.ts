import { createClient } from 'npm:@supabase/supabase-js@2.117.1'

type PushJob = {
  id: number
  recipient_id: string
  title: string
  body: string
  data: Record<string, unknown>
  attempts: number
}
type PushToken = { id: string; expo_push_token: string }
type ExpoResult = {
  status: 'ok' | 'error'
  id?: string
  message?: string
  details?: { error?: string }
}

const headers = { 'Content-Type': 'application/json' }
const expoHeaders = { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', ...headers }
const expoPushUrl = 'https://exp.host/--/api/v2/push/send'
const expoReceiptsUrl = 'https://exp.host/--/api/v2/push/getReceipts'

function chunks<T>(items: T[], size = 100) {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size))
  return result
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 })
  const secret = Deno.env.get('PUSH_DISPATCH_SECRET')
  if (!secret || request.headers.get('x-push-secret') !== secret) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return Response.json({ error: 'Function is not configured.' }, { status: 500 })
  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const summary = { reminders: 0, claimed: 0, sent: 0, skipped: 0, failed: 0, receipts: 0, tokensRemoved: 0 }

  const reminderResult = await supabase.rpc('enqueue_due_schedule_reminders')
  if (!reminderResult.error) summary.reminders = reminderResult.data || 0

  const dueReceipts = await supabase.from('push_notification_receipts')
    .select('receipt_id,token_id,attempts').is('checked_at', null).lte('available_at', new Date().toISOString()).limit(300)
  if (!dueReceipts.error) {
    for (const batch of chunks(dueReceipts.data || [])) {
      try {
        const response = await fetch(expoReceiptsUrl, {
          method: 'POST', headers: expoHeaders, body: JSON.stringify({ ids: batch.map((item) => item.receipt_id) }),
        })
        if (!response.ok) throw new Error(`Expo receipts returned ${response.status}`)
        const payload = await response.json() as { data?: Record<string, ExpoResult> }
        for (const receipt of batch) {
          const result = payload.data?.[receipt.receipt_id]
          if (!result) continue
          const error = result.status === 'error' ? result.message || result.details?.error || 'Delivery failed.' : null
          if (result.details?.error === 'DeviceNotRegistered') {
            const removed = await supabase.from('push_tokens').delete().eq('id', receipt.token_id).select('id')
            summary.tokensRemoved += removed.data?.length || 0
          }
          await supabase.from('push_notification_receipts').update({ checked_at: new Date().toISOString(), last_error: error })
            .eq('receipt_id', receipt.receipt_id)
          summary.receipts++
        }
      } catch (cause) {
        for (const receipt of batch) {
          const attempts = receipt.attempts + 1
          await supabase.from('push_notification_receipts').update({
            attempts,
            available_at: new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000).toISOString(),
            last_error: cause instanceof Error ? cause.message : 'Receipt request failed.',
          }).eq('receipt_id', receipt.receipt_id)
        }
      }
    }
  }

  const claimed = await supabase.rpc('claim_push_jobs', { p_limit: 100 })
  if (claimed.error) return Response.json({ error: claimed.error.message, ...summary }, { status: 500 })
  const jobs = (claimed.data || []) as PushJob[]
  summary.claimed = jobs.length
  for (const job of jobs) {
    // A queued event must not reach an account disabled or reassigned since enqueueing.
    const [profileResult, rolesResult] = await Promise.all([
      supabase.from('profiles').select('status').eq('id', job.recipient_id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', job.recipient_id),
    ])
    if (profileResult.error || rolesResult.error) {
      await retryJob(supabase, job, profileResult.error?.message || rolesResult.error?.message || 'Recipient verification failed.')
      summary.failed++
      continue
    }
    const roles = rolesResult.data || []
    if (!profileResult.data || profileResult.data.status === 'Disabled' || roles.length !== 1 ||
      !['resident', 'collector'].includes(roles[0].role)) {
      await supabase.from('push_notification_jobs').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: 'Recipient no longer eligible.' }).eq('id', job.id)
      summary.skipped++
      continue
    }
    const tokensResult = await supabase.from('push_tokens').select('id,expo_push_token').eq('user_id', job.recipient_id)
    if (tokensResult.error) {
      await retryJob(supabase, job, tokensResult.error.message)
      summary.failed++
      continue
    }
    const tokens = (tokensResult.data || []) as PushToken[]
    if (!tokens.length) {
      await supabase.from('push_notification_jobs').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: 'No registered devices.' }).eq('id', job.id)
      summary.skipped++
      continue
    }
    try {
      for (const batch of chunks(tokens)) {
        const response = await fetch(expoPushUrl, {
          method: 'POST', headers: expoHeaders,
          body: JSON.stringify(batch.map((token) => ({
            to: token.expo_push_token,
            title: job.title,
            body: job.body,
            data: job.data,
            // These are visible updates; normal Android delivery can be delayed in Doze.
            priority: 'high',
            sound: 'default',
            channelId: 'ecobarangay-updates',
          }))),
        })
        if (!response.ok) throw new Error(`Expo push service returned ${response.status}`)
        const payload = await response.json() as { data?: ExpoResult[]; errors?: { message?: string }[] }
        if (!payload.data) throw new Error(payload.errors?.[0]?.message || 'Expo returned no push tickets.')
        for (let index = 0; index < batch.length; index++) {
          const ticket = payload.data[index]
          const token = batch[index]
          if (ticket?.status === 'ok' && ticket.id) {
            await supabase.from('push_notification_receipts').insert({ receipt_id: ticket.id, token_id: token.id, job_id: job.id })
          } else if (ticket?.details?.error === 'DeviceNotRegistered') {
            await supabase.from('push_tokens').delete().eq('id', token.id)
            summary.tokensRemoved++
          } else {
            throw new Error(ticket?.message || ticket?.details?.error || 'Expo returned a missing or invalid push ticket.')
          }
        }
      }
      await supabase.from('push_notification_jobs').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null }).eq('id', job.id)
      summary.sent++
    } catch (cause) {
      await retryJob(supabase, job, cause instanceof Error ? cause.message : 'Push request failed.')
      summary.failed++
    }
  }
  return Response.json({ ok: true, ...summary })
})

async function retryJob(
  supabase: ReturnType<typeof createClient>,
  job: PushJob,
  message: string,
) {
  const failed = job.attempts >= 5
  await supabase.from('push_notification_jobs').update({
    status: failed ? 'failed' : 'pending',
    processing_at: null,
    available_at: new Date(Date.now() + Math.min(60, 2 ** job.attempts) * 60_000).toISOString(),
    last_error: message.slice(0, 1000),
  }).eq('id', job.id)
}
