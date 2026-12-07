import { createClient } from 'npm:@supabase/supabase-js@2.110.8'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const respond = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return respond({ ok: true })
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405)
  const authHeader = request.headers.get('Authorization') || ''
  if (!authHeader.startsWith('Bearer ')) return respond({ error: 'Sign in as an admin first.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !publicKey || !serviceKey) return respond({ error: 'Function is not configured.' }, 500)

  const caller = createClient(url, publicKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: identity, error: identityError } = await caller.auth.getUser(authHeader.slice(7))
  if (identityError || !identity.user) return respond({ error: 'Invalid session.' }, 401)

  const trusted = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const [adminRoleResult, adminProfileResult] = await Promise.all([
    trusted.from('user_roles').select('role').eq('user_id', identity.user.id).eq('role', 'admin').maybeSingle(),
    trusted.from('profiles').select('status').eq('id', identity.user.id).maybeSingle(),
  ])
  if (adminRoleResult.error || adminProfileResult.error) return respond({ error: 'Could not verify admin access.' }, 500)
  if (!adminRoleResult.data || adminProfileResult.data?.status === 'Disabled') {
    return respond({ error: 'Admin access required.' }, 403)
  }

  let payload: { user_id?: unknown; disabled?: unknown }
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body')
    payload = parsed
  }
  catch { return respond({ error: 'Invalid request.' }, 400) }
  const userId = typeof payload.user_id === 'string' ? payload.user_id : ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
    || typeof payload.disabled !== 'boolean') {
    return respond({ error: 'Choose an account and a valid action.' }, 400)
  }
  if (userId === identity.user.id) return respond({ error: 'You cannot disable your own admin account.' }, 400)

  const [targetProfileResult, targetRolesResult] = await Promise.all([
    trusted.from('profiles').select('id,status,full_name,email').eq('id', userId).maybeSingle(),
    trusted.from('user_roles').select('role').eq('user_id', userId),
  ])
  if (targetProfileResult.error || targetRolesResult.error) return respond({ error: 'Could not load this account.' }, 500)
  const profile = targetProfileResult.data
  if (!profile) return respond({ error: 'Account not found.' }, 404)
  if (targetRolesResult.data?.some((entry) => entry.role === 'admin')) {
    return respond({ error: 'Admin accounts must be managed separately.' }, 403)
  }
  if ((profile.status === 'Disabled') === payload.disabled) {
    return respond({ ok: true, message: payload.disabled ? 'Account is already disabled.' : 'Account is already enabled.' })
  }

  if (payload.disabled) {
    // Deny app data immediately through RLS, then prevent future Auth sign-ins.
    const { data: updated, error: statusError } = await trusted.from('profiles')
      .update({ status: 'Disabled' }).eq('id', userId).select('id').single()
    if (statusError || !updated) return respond({ error: statusError?.message || 'Could not disable the account.' }, 500)
    const { error: banError } = await trusted.auth.admin.updateUserById(userId, { ban_duration: '876000h' })
    if (banError) {
      await trusted.from('profiles').update({ status: profile.status }).eq('id', userId)
      return respond({ error: `Could not disable sign-in: ${banError.message}` }, 500)
    }
  } else {
    const { error: unbanError } = await trusted.auth.admin.updateUserById(userId, { ban_duration: 'none' })
    if (unbanError) return respond({ error: `Could not re-enable sign-in: ${unbanError.message}` }, 500)
    const { data: updated, error: statusError } = await trusted.from('profiles')
      .update({ status: 'Active' }).eq('id', userId).select('id').single()
    if (statusError || !updated) {
      await trusted.auth.admin.updateUserById(userId, { ban_duration: '876000h' })
      return respond({ error: statusError?.message || 'Could not enable the account.' }, 500)
    }
  }

  await trusted.from('system_logs').insert({
    actor_id: identity.user.id,
    level: 'INFO',
    category: 'User',
    action: payload.disabled ? 'Account disabled' : 'Account enabled',
    details: { target_user_id: userId },
  })
  return respond({ ok: true, message: payload.disabled ? 'Account disabled.' : 'Account enabled.' })
})
