// db.js â€” Supabase sync layer for the Official EcoBarangay HTML prototypes.
// Loaded as a plain script by signin.html, admin.html, official.html.
// Application data lives in Supabase. An in-memory shim intercepts the
// legacy `eb_*` localStorage keys the prototype code was written against
// so nothing user- or content-related is persisted to the browser â€” only
// the Supabase auth session (`sb-eb-auth`) and UI prefs (`eb_settings`)
// remain on disk.

// ---------- in-memory shim for legacy eb_* keys ----------
(function installEbStorageShim() {
  const mem = new Map();
  const PASSTHROUGH = new Set(['eb_settings']); // UI prefs stay on disk
  const isEb = (k) => typeof k === 'string' && k.startsWith('eb_') && !PASSTHROUGH.has(k);

  // Purge any pre-existing eb_* data written by earlier builds so nothing
  // survives on the user's device.
  try {
    Object.keys(localStorage).forEach((k) => { if (isEb(k)) localStorage.removeItem(k); });
  } catch (_) {}

  const proto = Object.getPrototypeOf(localStorage);
  const nativeGet = proto.getItem.bind(localStorage);
  const nativeSet = proto.setItem.bind(localStorage);
  const nativeRemove = proto.removeItem.bind(localStorage);

  localStorage.getItem = function (k) {
    if (isEb(k)) return mem.has(k) ? mem.get(k) : null;
    return nativeGet(k);
  };
  localStorage.setItem = function (k, v) {
    if (isEb(k)) { mem.set(k, String(v)); return; }
    return nativeSet(k, v);
  };
  localStorage.removeItem = function (k) {
    if (isEb(k)) { mem.delete(k); return; }
    return nativeRemove(k);
  };
})();


const { createClient } = window.supabase; // from supabase-js UMD
const openedRecoveryLink = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';

const SUPABASE_URL = 'https://cbyrpmknmcgujiioaoxs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Yd32r53kuJu3gmbgDo9plA_f4c26HyC';
const STANDARD_ZONES = ['Zone 1','Zone 2','Zone 3','Zone 4','Zone 5','Zone 6'];
function canonicalZone(value) {
  const raw = String(value || '').trim();
  const suffix = /^(?:Zone\s*|Z\s*)?([A-F]|[1-6])$/i.exec(raw)?.[1];
  if (!suffix) return raw;
  const number = /^[1-6]$/.test(suffix) ? Number(suffix) : suffix.toUpperCase().charCodeAt(0) - 64;
  return `Zone ${number}`;
}
function canonicalServiceAreas(rows) {
  const areas = new Map();
  for (const row of rows || []) {
    const zone = canonicalZone(row.zone);
    if (!STANDARD_ZONES.includes(zone)) continue;
    const current = areas.get(zone);
    areas.set(zone, {zone, active: current?.active || row.active !== false});
  }
  return [...areas.values()].sort((a,b) => STANDARD_ZONES.indexOf(a.zone)-STANDARD_ZONES.indexOf(b.zone));
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: window.localStorage,
    storageKey: 'sb-eb-auth',
  },
});
window.supabase = sb;

const state = { session: null, profile: null, role: null, permissions: [], ready: false, passwordRecovery: openedRecoveryLink };
sb.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    state.passwordRecovery = true;
    document.dispatchEvent(new Event('eb:password-recovery'));
  }
});
function needsResidentProfile() {
  if (state.role !== 'resident' || !state.session) return false;
  const profile = state.profile;
  const name = (profile?.full_name || '').trim();
  return !name || name.toLowerCase() === (state.session.user.email || '').toLowerCase()
    || !(profile?.phone || '').trim() || !(profile?.zone || '').trim();
}
function needsInvitedSetup() {
  return !!state.session?.user?.invited_at
    && (state.role === 'official' || state.role === 'collector')
    && !state.profile?.invitation_setup_completed_at;
}

// ---------- helpers ----------
function fmtDate(d) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}
function shortDate(d) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function safeSet(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: localStorage.getItem(k) }));
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- session / auth ----------
async function loadSession() {
  const { data: { session } } = await sb.auth.getSession();
  state.session = session;
  if (!session) { state.profile = null; state.role = null; state.permissions = []; localStorage.removeItem('eb_auth'); return; }
  const [{ data: p }, { data: r }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
    sb.from('user_roles').select('role').eq('user_id', session.user.id),
  ]);
  state.profile = p || null;
  state.role = p?.status === 'Disabled' ? 'disabled' : (r?.[0]?.role || 'resident');
  await loadOfficialPermissions();
  const roleUi = state.role === 'resident' ? 'Resident' : state.role === 'collector' ? 'Collector' : state.role === 'admin' ? 'Admin' : state.role === 'disabled' ? 'Disabled' : 'Official';
  const zoneRaw = canonicalZone(p?.zone);
  const zoneNumber = /^Zone\s+([1-6])$/i.exec(zoneRaw)?.[1];
  const zoneMobile = zoneNumber ? `Z${zoneNumber}` : 'Z1';
  safeSet('eb_auth', {
    userId: session.user.id,
    role: roleUi,
    dbRole: state.role,
    email: p?.email || session.user.email || '',
    name: p?.full_name || '',
    phone: p?.phone || '',
    zone: zoneMobile,
    zoneRaw,
    position: p?.position || '',
    points: p?.points || 0,
    tier: p?.tier || 'Bronze',
    status: p?.status || 'Active',
    at: Date.now(),
  });
}
async function loadOfficialPermissions() {
  if (state.role !== 'official' || !state.session) { state.permissions = []; return; }
  const { data, error } = await sb.from('official_permissions').select('permission').eq('user_id', state.session.user.id);
  if (error) { state.permissions = []; console.error('[EB] Could not load official permissions', error); return; }
  state.permissions = (data || []).map(row => row.permission);
  document.dispatchEvent(new Event('eb:permissions'));
}
function hasOfficialPermission(permission) {
  return state.role === 'admin' || (state.role === 'official' && state.permissions.includes(permission));
}

async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await loadSession();
  return state;
}
async function signUp({ email, password, full_name, phone, zone }) {
  const meta = { full_name, phone, zone: canonicalZone(zone) };
  const { error } = await sb.auth.signUp({
    email, password,
    options: { data: meta, emailRedirectTo: window.location.origin + '/signin.html' },
  });
  if (error) throw error;
  // If email confirmation is on, no session yet; otherwise attempt sign-in.
  const { data: sess } = await sb.auth.getSession();
  if (!sess.session) {
    try { await sb.auth.signInWithPassword({ email, password }); } catch (_) {}
  }
  await loadSession();
  return state;
}
async function signInWithGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + '/signin.html' },
  });
  if (error) throw error;
}
async function signOut() {
  await stopRealtime();
  // Use local scope so we always clear the browser session, even if the
  // global sign-out call to the auth server fails (offline, stale token,
  // 403 session_not_found). Without this, a failed network call leaves
  // the Supabase session in localStorage and the next page load
  // "auto-logs-in" the user.
  try { await sb.auth.signOut({ scope: 'local' }); } catch (_) {}
  // Belt-and-braces: hard-remove any lingering Supabase auth token and
  // our mirrored app state before we navigate.
  try {
    Object.keys(localStorage).forEach(k => {
      if (k === 'sb-eb-auth' || k.startsWith('sb-') && k.endsWith('-auth-token')) {
        localStorage.removeItem(k);
      }
    });
  } catch (_) {}
  ['eb_auth', 'eb_reports', 'eb_forms', 'eb_official_waste', 'eb_legacy_waste', 'eb_announcements', 'eb_users', 'eb_collectors', 'eb_export_residents', 'eb_schedules', 'eb_logs', 'eb_ann_full', 'eb_areas']
    .forEach(k => localStorage.removeItem(k));
  state.session = null; state.profile = null; state.role = null;
  location.replace('/signin.html');
}

// ---------- hydration ----------
async function readExportRecords(table) {
  const actor=state.session?.user?.id;
  const rows=[];
  let expected;
  do {
    const page=await sb.from(table).select('*',{count:'exact'}).order('id').range(rows.length,rows.length+999);
    if(page.error || !Array.isArray(page.data) || !Number.isInteger(page.count) || state.session?.user?.id!==actor || (expected!==undefined && expected!==page.count)) throw new Error('Could not load a complete set of records. Refresh and retry.');
    expected=page.count;
    if(rows.length<expected && !page.data.length) throw new Error('Records changed while loading. Refresh and retry.');
    rows.push(...page.data);
  } while(rows.length<expected);
  if(rows.length!==expected || new Set(rows.map(row=>row.id)).size!==rows.length) throw new Error('Records changed while loading. Refresh and retry.');
  rows.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
  return {data:rows,error:null};
}
async function hydrateAll({ target, exportAll = false } = {}) {
  const actor = state.session?.user?.id;
  if (!actor) return;
  try {
    await loadPortalSnapshot({ target, exportAll });
    if (!target && !exportAll && state.session?.user?.id === actor) {
      state.lastPortalRefresh = new Date();
      state.portalRefreshFailed = false;
      document.dispatchEvent(new CustomEvent('eb:refresh-status'));
    }
  } catch (error) {
    if (!target && !exportAll && state.session?.user?.id === actor) {
      state.portalRefreshFailed = true;
      document.dispatchEvent(new CustomEvent('eb:refresh-status'));
    }
    throw error;
  }
}

async function loadPortalSnapshot({ target, exportAll }) {
  if (!state.session) return;
  const uid = state.session.user.id;
  const isAdmin = state.role !== 'resident';
  const selectNewest = async table => {
    if (exportAll) return readExportRecords(table);
    const result = await sb.from(table).select('*', { count: 'exact' }).order('created_at', { ascending: false });
    return !result.error && result.count > (result.data?.length ?? 0) ? readExportRecords(table) : result;
  };
  const results = await Promise.all([
    selectNewest('reports'),
    selectNewest('announcements'),
    selectNewest('compliance_forms'),
    selectNewest('schedules'),
    sb.from('service_areas').select('id,zone,active').order('zone'),
    sb.from('waste_entries')
      .select('id,user_id,compliance_form_id,measurement_date,total_weight,notes,created_at,items:waste_entry_items(category_id,subcategory_id,weight_kg,custom_subcategory)')
      .order('created_at', { ascending: false }),
    isAdmin ? sb.from('system_logs').select('*').order('created_at', { ascending: false }).limit(200) : { data: [] },
  ]);
  const [reports, ann, forms, sched, serviceAreas, measuredWaste, logs] = results.map(result => {
    if (result.error) throw result.error;
    return result.data || [];
  });
  // Admin audit deep links may reference a row outside the normal cache window.
  // Reuse the same mappings below, with a fresh RLS-protected target read.
  if (target) {
    if (state.role !== 'admin' || !['reports','compliance_forms','schedules','announcements'].includes(target.table)
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.id || ''))
      throw new Error('Admin record access required.');
    const result = await sb.from(target.table).select('*').eq('id',target.id).maybeSingle();
    if (result.error) throw new Error('Could not verify this record. Retry.');
    if (!result.data) throw new Error('This record is no longer available.');
    const rows = {reports,compliance_forms:forms,schedules:sched,announcements:ann}[target.table];
    if (!rows) throw new Error('Could not load this module. Retry.');
    const index = rows.findIndex(row => row.id === target.id);
    if (index >= 0) rows[index] = result.data;
    else rows.unshift(result.data);
  }
  // Profiles + roles (admin) â€” RLS lets admins/officials read all
  let profiles = [], roleRows = [], audienceResidents = null, collectors = null;
  if (isAdmin) {
    const [pR, rR] = await Promise.all([
      exportAll ? readExportRecords('profiles').then(r=>({...r,count:r.data.length})) : sb.from('profiles').select('*', { count: 'exact' }).order('id'),
      exportAll ? readExportRecords('user_roles').then(r=>({...r,count:r.data.length})) : sb.from('user_roles').select('user_id, role', { count: 'exact' }).order('id'),
    ]);
    if (pR.error || rR.error) throw pR.error || rR.error;
    profiles = pR.data || []; roleRows = rR.data || [];
    collectors = await authorizedRoleProfiles(pR, rR, uid, 'collector');
    if (ann?.length || exportAll) audienceResidents = await announcementAudienceResidents(pR, rR, uid);
  }
  if (state.session?.user?.id !== uid) throw new Error('Your account changed. Reload the portal.');
  safeSet('eb_areas', canonicalServiceAreas(serviceAreas));
  if (isAdmin) {
    safeSet('eb_collectors', collectors?.map(p => ({ id:p.id, name:p.full_name || p.email || '(unknown)', email:p.email || '', zone:canonicalZone(p.zone) || 'Office', role:'Collector', status:p.status })) ?? null);
    if (exportAll) safeSet('eb_export_residents', audienceResidents?.map(p=>({id:p.id,zone:canonicalZone(p.zone)})) ?? null);
  }
  const profileById = new Map((profiles || []).map(p => [p.id, p]));
  if (state.profile) profileById.set(state.profile.id, state.profile);

  const currentEmail = state.profile?.email || state.session.user.email || '';

  // eb_reports (legacy report shape used by the portal normalizer)
  const residentReports = (reports || []).map(r => ({
    id: r.id,
    waste: (r.title && ['Bio','Recyc','Resid','Spec'].includes(r.title)) ? r.title : 'Bio',
    severity: r.severity === 'Med' ? 'Medium' : r.severity, // resident uses Medium
    location: r.location || '',
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    description: r.description || '',
    status: r.status,
    rejectionReason: r.rejection_reason || '',
    officialNotes: r.official_notes || '',
    hasHazardousHistory: r.has_hazardous_history || false,
    version: r.updated_at,
    createdAt: new Date(r.created_at).getTime(),
    updatedAt: r.reviewed_at || r.updated_at || r.created_at,
    reviewedAt: r.reviewed_at || null,
    when: r.created_at,
    reporter: currentEmail, // let existing myReports() filter match
    reporterId: r.reporter_id,
    zone: canonicalZone(profileById.get(r.reporter_id)?.zone),
    reporterName: profileById.get(r.reporter_id)?.full_name || r.reporter_name || '',
    reporterEmail: profileById.get(r.reporter_id)?.email || (r.reporter_id === uid ? currentEmail : ''),
    photoPath: r.photo_url || '',
    points: 10,
    _dbId: r.id,
  }));
  safeSet('eb_reports', residentReports);

  // eb_forms â€” same shape both sides use
  const residentForms = (forms || []).map(f => ({
    id: f.id,
    name: f.household_name || profileById.get(f.resident_id)?.full_name || 'Household',
    reporter: currentEmail,
    reporterId: f.resident_id,
    zone: canonicalZone(profileById.get(f.resident_id)?.zone),
    address: f.household_address || '',
    date: f.collection_date || '',
    legacyMissedDate: f.missed_date || null,
    readyForPickup: f.ready_for_pickup === true,
    scheduleId: f.schedule_id || null,
    waste: f.waste_types || [],
    remarks: window.EBWasteDeclarations?.declarationText(f.remarks) ?? (f.remarks || ''),
    reviewComment: f.review_comment || '',
    status: f.status === 'Under Review' ? 'Pending' : f.status,
    createdAt: new Date(f.created_at).getTime(),
    updatedAt: f.reviewed_at || f.updated_at || f.created_at,
    _dbId: f.id,
  }));
  safeSet('eb_forms', residentForms);

  // Officials enter measured waste after reviewing a household's declaration.
  // RLS returns only the resident's own measurements to a resident.
  safeSet('eb_official_waste', (measuredWaste || []).filter(row => row.compliance_form_id));
  safeSet('eb_legacy_waste', (measuredWaste || []).filter(row => !row.compliance_form_id && row.user_id === uid));

  // eb_announcements (published only â€” used by resident Eco screen)
  const residentZone = (state.profile?.zone || '').trim().toLowerCase();
  const zoneNumber = residentZone.match(/\d+/)?.[0];
  const residentZoneNames = new Set([residentZone]);
  if (zoneNumber) {
    residentZoneNames.add(`zone ${zoneNumber}`);
    residentZoneNames.add(`zone ${String.fromCharCode(96 + Number(zoneNumber))}`);
  }
  const pubAnn = (ann || []).filter(a => a.status === 'Published' && (
    !String(a.audience || '').startsWith('Zone:') ||
    residentZoneNames.has(String(a.audience).slice(5).trim().toLowerCase())
  )).map(a => ({
    id: a.id,
    title: a.title,
    type: a.audience || 'âœ… Notice',
    msg: a.body || '',
    date: shortDate(a.published_at || a.created_at),
    publishedAt: a.published_at || a.created_at,
    waste: a.waste_types || [],
  }));
  safeSet('eb_announcements', pubAnn);

  // eb_ann_full (admin needs Draft/Scheduled too)
  const fullAnn = (ann || []).map(a => ({
    id: a.id,
    title: a.title,
    type: a.audience || 'âœ… Notice',
    msg: a.body || '',
    date: new Date((a.status === 'Scheduled' ? a.scheduled_at : a.published_at) || a.created_at).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }),
    waste: a.waste_types || [],
    reach: announcementResidentReach(a.audience, audienceResidents),
    status: a.status,
    scheduled_at: a.scheduled_at,
  }));
  safeSet('eb_ann_full', fullAnn);

  // eb_schedules
  safeSet('eb_schedules', sched || []);

  // eb_users (admin only)
  if (isAdmin) {
    const roleMap = new Map(roleRows.map(r => [r.user_id, r.role]));
    const users = (profiles || []).map(p => {
      const dbRole = roleMap.get(p.id) || 'resident';
      const uiRole = dbRole === 'resident' ? 'Resident'
        : dbRole === 'collector' ? 'Collector'
        : dbRole === 'official' ? 'Official'
        : 'Admin';
      return {
        id: p.id,
        name: p.full_name || p.email || '(unknown)',
        email: p.email || '',
        phone: p.phone || '',
        role: uiRole,
        zone: canonicalZone(p.zone) || (dbRole === 'resident' ? '' : 'Office'),
        joined: fmtDate(p.created_at),
        last: 'Not recorded yet',
        status: p.status || 'Active',
        _dbId: p.id,
        _dbRole: dbRole,
      };
    });
    safeSet('eb_users', users);

    // eb_logs
    const uiLogs = (logs || []).map(l => ({
      id: l.id,
      ts: new Date(l.created_at),
      level: (l.level || 'INFO').charAt(0) + (l.level || 'INFO').slice(1).toLowerCase(),
      cat: l.category || 'System',
      user: profileById.get(l.actor_id)?.full_name || profileById.get(l.actor_id)?.email || (l.actor_id ? l.actor_id.slice(0, 8) : 'system'),
      action: l.action,
      ip: (l.details && l.details.ip) || 'â€”',
    }));
    safeSet('eb_logs', uiLogs);
  }

  document.dispatchEvent(new CustomEvent('eb:data'));
}

// Current eligible audience, not delivery/read receipts. Reuse existing RLS
// reads and has_role; Officials cannot read other accounts' role rows directly.
async function announcementAudienceResidents(profileResult, roleResult, identity) {
  return authorizedRoleProfiles(profileResult, roleResult, identity, 'resident');
}
async function authorizedRoleProfiles(profileResult, roleResult, identity, requiredRole) {
  try {
    const portalRole = state.role;
    if (!['admin', 'official'].includes(state.role) || state.profile?.status !== 'Active') return null;
    async function complete(result, table, columns) {
      if (result.error || !Array.isArray(result.data)) throw new Error('Audience unavailable');
      const rows = [...result.data];
      if (!Number.isInteger(result.count)) {
        if (rows.length >= 1000) throw new Error('Audience total unavailable');
        return rows;
      }
      while (rows.length < result.count) {
        const page = await sb.from(table).select(columns, { count: 'exact' }).order('id').range(rows.length, rows.length + 999);
        if (page.error || page.count !== result.count || !page.data?.length) throw new Error('Audience changed or unavailable');
        rows.push(...page.data);
      }
      if (rows.length !== result.count) throw new Error('Audience changed');
      return rows;
    }
    const profiles = await complete(profileResult, 'profiles', '*');
    const active = [...new Map(profiles.filter(row => row.status === 'Active').map(row => [row.id, row])).values()];
    let residents;
    if (state.role === 'admin') {
      const roles = await complete(roleResult, 'user_roles', 'user_id, role');
      const ids = new Set(roles.filter(row => row.role === requiredRole && (requiredRole !== 'collector' || roles.filter(other => other.user_id === row.user_id).length === 1)).map(row => row.user_id));
      residents = active.filter(row => ids.has(row.id));
    } else {
      residents = [];
      for (let offset = 0; offset < active.length; offset += 10) {
        const chunk = active.slice(offset, offset + 10);
        const checks = await Promise.all(chunk.map(row => sb.rpc('has_role', { _user_id: row.id, _role: requiredRole })));
        checks.forEach((check, index) => {
          if (check.error || typeof check.data !== 'boolean') throw new Error('Resident role unavailable');
          if (check.data) residents.push(chunk[index]);
        });
      }
    }
    if (state.session?.user?.id !== identity || state.role !== portalRole || state.profile?.status !== 'Active') return null;
    return residents;
  } catch { return null; }
}
function announcementResidentReach(audience, residents) {
  if (!Array.isArray(residents)) return null;
  const target = String(audience || '').trim();
  if (!target.startsWith('Zone:')) return residents.length;
  const zone = canonicalZone(target.slice(5));
  if (!/^Zone [1-6]$/.test(zone)) return null;
  return residents.filter(row => canonicalZone(row.zone) === zone).length;
}

// ---------- realtime ----------
let liveChannel = null;
let focusRefreshInstalled = false;
let refreshRunning = false;
let refreshQueued = false;
function stopRealtime() {
  if (!liveChannel) return Promise.resolve();
  const channel = liveChannel;
  liveChannel = null;
  return sb.removeChannel(channel).catch(error => {
    console.warn('[EB] Realtime channel cleanup failed', error);
  });
}
async function refreshLiveData() {
  if (!state.session || state.role === 'disabled') return;
  if (refreshRunning) { refreshQueued = true; return; }
  refreshRunning = true;
  try {
    do {
      refreshQueued = false;
      await loadOfficialPermissions();
      if (state.role === 'admin' && /admin\.html$/.test(window.location?.pathname || '')) {
        // The Admin portal owns its paginated snapshot queries. Reuse the live
        // channel without fetching the Official portal's cache a second time.
        document.dispatchEvent(new CustomEvent('eb:data'));
      } else {
        await hydrateAll();
      }
    } while (refreshQueued);
  } catch (error) {
    console.error('[EB] live data refresh failed', error);
  } finally {
    refreshRunning = false;
  }
}
const scheduleLiveRefresh = debounce(() => { void refreshLiveData(); }, 300);
function subscribeRealtime() {
  if (liveChannel) return;
  liveChannel = sb.channel('eb-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'compliance_forms' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'waste_entries' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'schedules' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_roles' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'official_permissions' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'system_logs' }, scheduleLiveRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'service_areas' }, scheduleLiveRefresh)
    .subscribe((status, error) => {
      // A successful join (including a reconnect) closes the gap since the last event.
      if (status === 'SUBSCRIBED') scheduleLiveRefresh();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('[EB] Realtime channel status:', status, error || '');
        scheduleLiveRefresh();
      }
    });
}
function installLiveRefreshFallbacks() {
  if (focusRefreshInstalled) return;
  focusRefreshInstalled = true;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleLiveRefresh(); });
  window.addEventListener('focus', () => { if (!document.hidden) scheduleLiveRefresh(); });
}

// ---------- write API ----------
function announcementCalendarDate(value = new Date()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = type => parts.find(item => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function announcementScheduleTimestamp(date, original = null) {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) {
    throw new Error('Choose a valid schedule date from the calendar.');
  }
  if (date < announcementCalendarDate()) throw new Error('Choose today or a future schedule date (Philippine time).');
  // Preserve legacy times when only other announcement fields are edited.
  return original && announcementCalendarDate(original) === date ? original : `${date}T00:00:00+08:00`;
}
function announcementScheduledAt(a) {
  if (a.status !== 'Scheduled') return null;
  const date = announcementCalendarDate(a.scheduled_at);
  if (!a.scheduled_at || !date) throw new Error('Choose a schedule date.');
  return announcementScheduleTimestamp(date, a.scheduled_at);
}
async function getReportPhotoSignedUrl(path) {
  if (!path) return null;
  const { data, error } = await sb.storage.from('report-photos').createSignedUrl(path, 300);
  if (error) { console.error('signed url error', error); return null; }
  return data.signedUrl;
}
async function addAnnouncement(a) {
  const patch = {
    title: a.title, body: a.msg, waste_types: a.waste, audience: a.type,
    status: a.status,
    scheduled_at: announcementScheduledAt(a),
    published_at: a.status === 'Published' ? new Date().toISOString() : null,
    created_by: state.session?.user?.id,
  };
  const { data, error } = await sb.from('announcements').insert(patch).select().single();
  if (error) throw error;
  await hydrateAll();
  return data;
}
async function updateAnnouncement(id, a) {
  const patch = { title: a.title, body: a.msg, waste_types: a.waste, audience: a.type, status: a.status, scheduled_at: announcementScheduledAt(a) };
  if (a.status === 'Published') patch.published_at = new Date().toISOString();
  const { error } = await sb.from('announcements').update(patch).eq('id', id);
  if (error) throw error;
  await hydrateAll();
}
async function deleteAnnouncement(id) {
  const { error } = await sb.from('announcements').delete().eq('id', id);
  if (error) throw error;
  await hydrateAll();
}
async function publishAnnouncement(id) {
  const { error } = await sb.from('announcements').update({ status: 'Published', scheduled_at: null, published_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  await hydrateAll();
}
async function notifyAnnouncement(id, attemptId) {
  const actor = state.session?.user?.id;
  await loadSession();
  if (!actor || actor !== state.session?.user?.id || state.profile?.status !== 'Active' || !hasOfficialPermission('announcements.manage')) {
    throw new Error('Active announcement manager access required.');
  }
  const { data, error } = await sb.rpc('notify_published_announcement', { p_announcement_id: id, p_attempt_id: attemptId });
  if (error) throw error;
  return data;
}
async function setReportStatus(id, status, notes = '', expectedUpdatedAt) {
  const reason = notes.trim();
  if (!['Pending','For Action','Hazardous','Complied / Resolved'].includes(status)) throw new Error('Choose a report status.');
  if ((status !== 'Pending' && !reason) || reason.length > 2000) throw new Error('Additional Notes / Reason is required (up to 2000 characters).');
  const { error } = await sb.rpc('review_report', {
    p_report_id: id, p_status: status, p_notes: reason || null, p_expected_updated_at: expectedUpdatedAt,
  });
  if (error) throw error;
  await hydrateAll();
}
async function deleteReport(id) {
  const {error} = await sb.from('reports').delete().eq('id', id);
  if(error) throw error;
  await hydrateAll();
}
async function setCompStatus(id, status, comment = '') {
  const statusMap = { Verified: 'Verified', Rejected: 'Rejected', Pending: 'Under Review', 'Under Review': 'Under Review' };
  const dbStatus = statusMap[status];
  if (!dbStatus) throw new Error('Invalid compliance status.');
  const reviewComment = comment.trim();
  if (dbStatus === 'Rejected' && (!reviewComment || reviewComment.length > 1000)) {
    throw new Error('Please enter a disapproval comment (up to 1,000 characters).');
  }
  const update = { status: dbStatus, review_comment: dbStatus === 'Rejected' ? reviewComment : null };
  const table = sb.from('compliance_forms');
  const request = dbStatus === 'Under Review'
    ? table.update(update).eq('id', id)
    : table.update(update).eq('id', id).eq('status', 'Under Review');
  const { data, error } = await request.select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('This form was already reviewed or could not be updated. Refresh and try again.');
  await hydrateAll();
}
async function deleteComp(id) {
  const { error } = await sb.from('compliance_forms').delete().eq('id', id);
  if (error) throw error;
  await hydrateAll();
}

// User management
async function saveUserRow(id, changes) {
  if (state.role !== 'admin') throw new Error('Only an admin can manage user roles.');
  const patch = {};
  if ('name' in changes) patch.full_name = changes.name;
  if ('zone' in changes) patch.zone = changes.zone;
  if ('status' in changes) patch.status = changes.status;
  if ('phone' in changes) patch.phone = changes.phone;
  if (changes.dbRole) {
    const { error } = await sb.rpc('admin_set_user_role', { target_user: id, new_role: changes.dbRole });
    if (error) throw error;
  }
  if (Object.keys(patch).length) {
    const { error } = await sb.from('profiles').update(patch).eq('id', id);
    if (error) throw error;
  }
  if (!/admin\.html$/.test(location.pathname)) await hydrateAll();
}
async function deleteUserRow(id) {
  await sb.from('profiles').delete().eq('id', id);
  await hydrateAll();
}
async function updateSelfProfile({ name, phone, zone }) {
  const uid = state.session?.user?.id;
  if (!uid) throw new Error('Sign in before updating your profile.');
  const patch = {};
  if (name != null) patch.full_name = name;
  if (phone != null) patch.phone = phone;
  if (zone != null) patch.zone = canonicalZone(zone);
  patch.purok = null;
  const { error } = await sb.from('profiles').update(patch).eq('id', uid);
  if (error) throw error;
  await loadSession();
  await hydrateAll();
}
async function completeInvitedAccount({ name, phone, acceptTerms }) {
  if (!needsInvitedSetup()) throw new Error('This account does not need invitation setup.');
  const { error } = await sb.rpc('complete_invited_account', {
    p_name: name, p_phone: phone, p_accept_terms: acceptTerms,
  });
  if (error) throw error;
  await loadSession();
}

// Schedules: recurring weekday rows or one row for a specific calendar date.
async function scheduleRowsForGroup(zoneName, groupId) {
  const { data, error } = await sb.from('schedules').select('id,notes,status,day_of_week').eq('zone', zoneName);
  if (error) throw error;
  return (data || []).filter(row => {
    let meta = {}; try { meta = row.notes ? JSON.parse(row.notes) : {}; } catch (_) {}
    return (meta.orig_id || zoneName) === groupId;
  });
}
function scheduleCollectionKey(row) {
  let meta = {};
  try { meta = JSON.parse(row.notes || '{}') || {}; } catch (_) {}
  return JSON.stringify([
    row.zone.trim().toLowerCase(), meta.collection_date || null, row.day_of_week,
    (row.time_start || '').slice(0, 5), (row.time_end || '').slice(0, 5),
    (row.waste_type || '').split(',').map(value => value.trim()).sort(),
    row.collector_id || null,
  ]);
}
async function saveZone(zone) {
  if (zone.collector_id) {
    const [profile, role] = await Promise.all([
      sb.from('profiles').select('id,status').eq('id',zone.collector_id).maybeSingle(),
      sb.rpc('has_role', { _user_id:zone.collector_id, _role:'collector' }),
    ]);
    if (profile.error || role.error || profile.data?.status !== 'Active' || role.data !== true)
      throw new Error('Select an active Collector account. Refresh the schedule form and try again.');
  }
  const groupId = zone.id || zone.name;
  const existing = await scheduleRowsForGroup(zone.origName || zone.name, groupId);
  const date = zone.date || null;
  const dates = window.EBCollectionDates;
  const startDate = date || zone.start_date || dates.manilaDateKey();
  const originalDates = existing.map(row => { try { const meta = JSON.parse(row.notes || '{}'); return meta.collection_date || meta.start_date; } catch { return null; } });
  if (!dates.validCalendarDate(startDate) || (startDate < dates.manilaDateKey() && !originalDates.includes(startDate) && !existing.length)) {
    throw new Error('Choose today or a future date for a new schedule.');
  }
  if (zone.end_date && (!dates.validCalendarDate(zone.end_date) || zone.end_date < startDate)) throw new Error('The schedule end date must follow its start date.');
  const weekdays = date ? [new Date(date + 'T12:00:00').toLocaleDateString('en-US', {weekday:'short'})] : (zone.days || []);
  if (!weekdays.length || weekdays.some(day => !['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].includes(day))) {
    throw new Error('Choose a valid collection date or weekday.');
  }
  const rows = weekdays.map(d => ({
    zone: zone.name,
    waste_type: (zone.waste || []).join(','),
    collector_id: zone.collector_id || null,
    day_of_week: d,
    time_start: zone.start,
    time_end: zone.end,
    status: 'Scheduled',
    notes: JSON.stringify({ color: zone.color, waste: zone.waste, collector: zone.collector, orig_id: groupId, collection_date: date, start_date: date ? null : startDate, end_date:zone.end_date || null }),
  }));
  // Read through the current session/RLS. Never delete another release to deduplicate.
  const { data: released, error: readError } = await sb.from('schedules')
    .select('id,zone,waste_type,day_of_week,time_start,time_end,collector_id,status,notes')
    .eq('zone', zone.name).eq('status', 'Scheduled');
  if (readError) throw readError;
  const replacedIds = new Set(existing.map(row => row.id));
  const otherKeys = new Set((released || []).filter(row => !replacedIds.has(row.id)).map(scheduleCollectionKey));
  if (rows.some(row => otherKeys.has(scheduleCollectionKey(row)))) {
    throw new Error('An identical collection schedule already exists. Edit the existing schedule instead.');
  }
  if (!existing.length) {
    const { error } = await sb.from('schedules').insert(rows);
    if (error) throw error;
    await hydrateAll();
    return;
  }
  // Preserve IDs and all completed/missed history, including linked compliance forms.
  const active = existing.filter(row => row.status === 'Scheduled');
  const used = new Set();
  for (const row of rows) {
    const previous = active.find(item => !used.has(item.id) && item.day_of_week === row.day_of_week);
    if (previous) {
      used.add(previous.id);
      let oldMeta = {}; try { oldMeta = JSON.parse(previous.notes || '{}') || {}; } catch (_) {}
      const { error } = await sb.from('schedules').update({...row, notes:JSON.stringify({...oldMeta,...JSON.parse(row.notes)})}).eq('id', previous.id).eq('status', 'Scheduled');
      if (error) throw error;
    } else {
      // A historical weekday is immutable; editing it does not recreate an active assignment.
      if (existing.some(item => item.day_of_week === row.day_of_week && ['Completed','Missed'].includes(item.status))) continue;
      const { error } = await sb.from('schedules').insert([row]);
      if (error) throw error;
    }
  }
  const removed = active.filter(row => !used.has(row.id));
  if (removed.length) {
    const { error } = await sb.from('schedules').update({status:'Cancelled'}).in('id',removed.map(row=>row.id)).eq('status','Scheduled');
    if (error) throw error;
  }
  await hydrateAll();
}
async function updateScheduleStatus(id, expectedStatus, status) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')
      || !['Scheduled','Completed','Missed'].includes(expectedStatus)
      || !['Scheduled','Completed','Missed'].includes(status)) throw new Error('Invalid collection status update.');
  const actor = state.session?.user?.id;
  await loadSession();
  if (!actor || actor !== state.session?.user?.id || state.profile?.status !== 'Active'
      || !hasOfficialPermission('schedules.manage')) throw new Error('Active account and schedule management permission are required.');
  const { data, error } = await sb.from('schedules').update({status}).eq('id',id)
    .eq('status',expectedStatus).select('id');
  if (error) throw error;
  await hydrateAll();
  if (data?.length !== 1) throw new Error('The schedule changed or is no longer accessible. Review the refreshed list.');
}
async function deleteZone(name, groupId = name) {
  const existing = await scheduleRowsForGroup(name, groupId);
  if (existing.length) {
    const { error } = await sb.from('schedules').delete().in('id', existing.map(row => row.id));
    if (error) throw error;
  }
  await hydrateAll();
}

// ---------- expose ----------
// Bulk operations retain the authenticated client, RLS, FK guards and audit triggers.
async function deleteOfficialRecords(kind, selection) {
  const config = {
    reports: ['reports', 'reports.manage'],
    schedules: ['schedules', 'schedules.manage'],
    compliance: ['compliance_forms', 'compliance.manage'],
    announcements: ['announcements', 'announcements.manage'],
  }[kind];
  if (!config || !Array.isArray(selection) || !selection.length || selection.length > 100) {
    throw new Error('Select between 1 and 100 records in one section.');
  }
  const originalActor = state.session?.user?.id;
  await loadSession();
  if (!originalActor || originalActor !== state.session?.user?.id || state.profile?.status !== 'Active' || !hasOfficialPermission(config[1])) {
    throw new Error('Active account and management permission are required.');
  }
  let ids;
  if (kind === 'schedules') {
    const groups = new Map();
    for (const item of selection) {
      if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 200
          || !STANDARD_ZONES.includes(item.name)) throw new Error('Invalid schedule selection.');
      groups.set(JSON.stringify([item.name, item.id]), item);
    }
    const rows = await Promise.all([...groups.values()].map(item => scheduleRowsForGroup(item.name, item.id)));
    if (rows.some(group => !group.length)) throw new Error('A selected schedule is no longer available. Refresh and select again.');
    ids = [...new Set(rows.flat().map(row => row.id))];
  } else {
    if (selection.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
      throw new Error('Invalid record selection.');
    }
    ids = [...new Set(selection)];
    const { data, error } = await sb.from(config[0]).select(kind === 'reports' ? 'id,status' : 'id').in('id', ids);
    if (error) throw error;
    if (data?.length !== ids.length) throw new Error('Some selected records are no longer accessible. Refresh and select again.');
    if (kind === 'reports' && data.some(row => row.status === 'Pending')) throw new Error('Pending reports cannot be deleted from this workflow.');
    if (kind === 'compliance') {
      const { data: measurements, error: measurementError } = await sb.from('waste_entries').select('id').in('compliance_form_id', ids).limit(1);
      if (measurementError) throw measurementError;
      if (measurements?.length) throw new Error('A selected form has a recorded collection and cannot be deleted.');
    }
  }
  if (state.session?.user?.id !== originalActor || !hasOfficialPermission(config[1])) {
    throw new Error('Your account or access changed. Refresh and select again.');
  }
  let request = sb.from(config[0]).delete().in('id', ids);
  if (kind === 'reports') request = request.neq('status', 'Pending');
  const { data: deleted, error } = await request.select('id');
  if (error) throw error;
  await hydrateAll();
  if (deleted?.length !== ids.length) {
    throw new Error(`Only ${deleted?.length || 0} of ${ids.length} database records were deleted. Access or record status may have changed. Review the refreshed list before retrying.`);
  }
  return { deleted: deleted.length };
}

async function authorizeOfficialExport(permission) {
  if (!['reports.view','schedules.view','compliance.view','analytics.view'].includes(permission)) throw new Error('Invalid export section.');
  const identity = await sb.auth.getUser();
  const actor = identity.data?.user?.id;
  if (identity.error || !actor || actor !== state.session?.user?.id) throw new Error('Sign in again before exporting.');
  const [profile,roles] = await Promise.all([
    sb.from('profiles').select('status').eq('id',actor).maybeSingle(),
    sb.from('user_roles').select('role').eq('user_id',actor),
  ]);
  if (profile.error || roles.error || profile.data?.status !== 'Active' || roles.data?.length !== 1 || !['admin','official'].includes(roles.data[0].role)) throw new Error('An active authorized portal account is required.');
  if (roles.data[0].role !== state.role) throw new Error('Your account role changed. Reload before exporting.');
  if (roles.data[0].role === 'official') {
    const permissions = [permission,permission.replace(/\.view$/,'.manage')];
    const checks = await Promise.all(permissions.map(p=>sb.rpc('has_official_permission',{p_permission:p})));
    if (checks.some(c=>c.error) || !checks.some(c=>c.data===true)) throw new Error('You do not have permission to export this section.');
  }
  return actor;
}
async function prepareOfficialExport(permission) {
  const actor=await authorizeOfficialExport(permission);
  await hydrateAll({exportAll:true});
  if(state.session?.user?.id!==actor) throw new Error('Your account changed. Reload before exporting.');
  return actor;
}
window.EB = {
  supabase: sb, state,
  loadSession, signIn, signUp, signInWithGoogle, signOut, needsResidentProfile,
  hydrateAll, refreshLiveData,
  getReportPhotoSignedUrl,
  addAnnouncement, updateAnnouncement, deleteAnnouncement, publishAnnouncement, notifyAnnouncement,
  announcementCalendarDate, announcementScheduleTimestamp,
  setReportStatus, deleteReport, setCompStatus, deleteComp,
  saveUserRow, deleteUserRow, updateSelfProfile, completeInvitedAccount, needsInvitedSetup, hasOfficialPermission,
  saveZone, updateScheduleStatus, deleteZone,
  deleteOfficialRecords,
  authorizeOfficialExport,
  prepareOfficialExport,
};

// ---------- boot ----------
async function boot() {
  const path = location.pathname;
  const onSignin = /signin\.html$/.test(path);
  const onAdmin = /official\.html$/.test(path);
  const onAdminDashboard = /admin\.html$/.test(path);

  await loadSession();

  if (!state.session) {
    if (!onSignin) {
      location.replace(onAdminDashboard ? '/signin.html?portal=admin' : onAdmin ? '/signin.html?portal=official' : '/signin.html');
      return;
    }
  } else {
    if (!onSignin && state.role === 'disabled') {
      location.replace('/signin.html?disabled=1'); return;
    }
    if (!onSignin && needsInvitedSetup()) {
      location.replace('/signin.html?invite=1'); return;
    }
    // Resident and Collector operational screens live in the Expo app.
    if (!onSignin && state.role !== 'admin' && state.role !== 'official') {
      location.replace('/signin.html?mobile=1'); return;
    }
    if (onAdmin && state.role === 'admin' && new URLSearchParams(location.search).get('view') !== 'official') {
      location.replace('/admin.html'); return;
    }
    if (onAdminDashboard && state.role !== 'admin') {
      location.replace('/official.html'); return;
    }
    if (!onSignin && (state.role === 'admin' || state.role === 'official')) {
      if (!onAdminDashboard) {
        try { await hydrateAll(); }
        catch (error) { console.error('[EB] initial data load failed; live refresh will retry', error); }
      }
      subscribeRealtime();
      installLiveRefreshFallbacks();
    }
  }

  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      void stopRealtime();
      ['eb_auth','eb_reports','eb_forms','eb_announcements','eb_users','eb_schedules','eb_logs','eb_ann_full','eb_areas']
        .forEach(k => localStorage.removeItem(k));
      if (!/signin\.html$/.test(location.pathname)) location.replace('/signin.html');
      return;
    }
    if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
      // Supabase auth callbacks run under an internal lock. Querying Supabase
      // here can block the session/realtime client, so defer all async work.
      setTimeout(() => {
        void (async () => {
          await loadSession();
          if (state.session && !/signin\.html$/.test(location.pathname) && state.role !== 'admin' && state.role !== 'official') {
            await stopRealtime();
            location.replace('/signin.html');
            return;
          }
          if (onAdminDashboard && state.session && state.role !== 'admin') {
            location.replace('/official.html'); return;
          }
          if (state.session && (state.role === 'admin' || state.role === 'official') && !/signin\.html$/.test(location.pathname)) {
            subscribeRealtime();
            await refreshLiveData();
          }
        })().catch(error => console.error('[EB] auth data refresh failed', error));
      }, 0);
    }
  });

  state.ready = true;
  document.dispatchEvent(new Event('eb:ready'));
}

boot().catch(err => {
  console.error('[EB] boot failed', err);
  document.dispatchEvent(new Event('eb:ready'));
});
