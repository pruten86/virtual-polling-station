import {
  supabase,
  isSupabaseConfigured,
  ensureAnonymousAuth,
  getVoterUUID,
  getMultiplayerSessionId as getSupabaseMultiplayerSessionId,
} from './supabase';
import { EmoteId, resolveEmoteId } from '../scene/avatar';
export { ensureAnonymousAuth };
export type { EmoteId };

let fallbackSessionId: string | null = null;

/**
 * 1-1. Per-tab / per-device unique multiplayer session ID ('mp_' + randomUUID)
 */
export function getMultiplayerSessionId(): string {
  if (typeof window === 'undefined') {
    if (!fallbackSessionId) {
      fallbackSessionId = `mp_${Math.random().toString(36).slice(2, 12)}`;
    }
    return fallbackSessionId;
  }
  return getSupabaseMultiplayerSessionId();
}
import {
  AvatarType,
  normalizeAvatarType,
  PollStation,
  PollTheme,
  ResultVisibility,
  Candidate,
  PollChannelData,
  normalizeResultVisibility,
  normalizePollTheme,
  parsePollThemeAndDescription,
  encodePollDescriptionWithTheme,
  DELETED_IMAGE_SENTINEL,
  isDeletedImageSentinel,
  sanitizeCandidateImageUrl,
  UNLIMITED_MAX_VOTERS,
} from '../types';
import {
  PRESET_POLLS,
  FEATURED_CINEMA_POLL_ID,
  FEATURED_CINEMA_DEFAULT_ADMIN_PIN,
  buildDefaultFeaturedCinemaPoll,
  hydrateFeaturedCinemaPollDefaults,
  prioritizeFeaturedCinemaPollFirst,
  isFeaturedCinemaPollDeletedLocally,
  getAllPolls,
  savePoll,
  getClosedPollOverrides,
  setClosedPollOverride,
  clearClosedPollOverride,
  formatDbOptionSubtitle,
  parseOptionPartyAndSubtitle,
  mergeOfficialPresetCandidates,
  isPollPermanent,
  isRemovedOfficialPoll,
  resetLocalPollTallyAndChannelCaches,
} from '../data/presetPolls';
import {
  getLocalCandidatePoster,
  isLocalCandidatePosterDeleted,
} from '../utils/candidateImage';

const STORAGE_KEY_VOTED_PREFIX = 'vps_user_voted_';
const OWNED_POLLS_STORAGE_KEY = 'voteverse_owned_polls';
const ADMIN_UNLOCKED_POLLS_KEY = 'voteverse_admin_unlocked_polls';
const MASTER_ADMIN_SESSION_KEY = 'voteverse_master_admin_v1';

export function verifyMasterAdminPin(inputPin: string): boolean {
  const trimmed = (inputPin || '').trim();
  if (!trimmed) return false;
  const envMaster = String(import.meta.env.VITE_MASTER_ADMIN_PIN || '').trim();
  const expected = envMaster.length > 0 ? envMaster : '0000';
  return trimmed === expected;
}

export function isMasterAdminModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(MASTER_ADMIN_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setMasterAdminModeActive(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      sessionStorage.setItem(MASTER_ADMIN_SESSION_KEY, 'true');
    } else {
      sessionStorage.removeItem(MASTER_ADMIN_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export const OFFICIAL_PRESET_POLL_IDS = new Set([
  'poll-winter-snacks',
  'poll-lunch',
  'poll-dinner',
]);

export function isProtectedOfficialPoll(
  poll?: Pick<PollStation, 'id' | 'isOfficial'> | null
): boolean {
  if (!poll) return false;
  return Boolean(poll.isOfficial) || OFFICIAL_PRESET_POLL_IDS.has(poll.id);
}

export function getOwnedPollsMap(): Record<string, { ownerId: string; createdAt: number }> {
  try {
    const raw = localStorage.getItem(OWNED_POLLS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const map: Record<string, { ownerId: string; createdAt: number }> = {};
      parsed.forEach((id) => {
        if (typeof id === 'string' && id) {
          map[id] = { ownerId: getVoterUUID(), createdAt: Date.now() };
        }
      });
      return map;
    }
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export function recordOwnedPoll(pollId: string, ownerId?: string | null): void {
  if (!pollId || OFFICIAL_PRESET_POLL_IDS.has(pollId)) return;
  try {
    const map = getOwnedPollsMap();
    map[pollId] = {
      ownerId: ownerId || getVoterUUID(),
      createdAt: Date.now(),
    };
    localStorage.setItem(OWNED_POLLS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function unlockPollAdminSession(pollId: string): void {
  if (!pollId || OFFICIAL_PRESET_POLL_IDS.has(pollId)) return;
  try {
    const raw = sessionStorage.getItem(ADMIN_UNLOCKED_POLLS_KEY);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(prev) ? Array.from(new Set([...prev, pollId])) : [pollId];
    sessionStorage.setItem(ADMIN_UNLOCKED_POLLS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function isPollAdminUnlocked(pollId: string): boolean {
  if (!pollId || OFFICIAL_PRESET_POLL_IDS.has(pollId)) return false;
  try {
    const raw = sessionStorage.getItem(ADMIN_UNLOCKED_POLLS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(pollId);
  } catch {
    return false;
  }
}

export function isPollOwnerOrAdmin(
  poll?: PollStation | null,
  currentAuthUserId?: string | null
): boolean {
  if (!poll || isProtectedOfficialPoll(poll)) {
    return false;
  }

  // 1. Local creator registry check (voteverse_owned_polls)
  const ownedMap = getOwnedPollsMap();
  if (ownedMap[poll.id]) {
    return true;
  }

  // 2. DB / object ownerId check against auth UID or persistent browser UUID
  if (poll.ownerId) {
    const browserUuid = getVoterUUID();
    if (
      (currentAuthUserId && poll.ownerId === currentAuthUserId) ||
      (browserUuid && poll.ownerId === browserUuid)
    ) {
      return true;
    }
  }

  // 3. Session admin PIN unlock check
  if (isPollAdminUnlocked(poll.id)) {
    return true;
  }

  return false;
}

/**
 * 1. Initialize anonymous user session on app loading
 */
export async function initVoteverseSession(): Promise<string | null> {
  return await ensureAnonymousAuth();
}

let presetSeedPromise: Promise<void> | null = null;

/**
 * Upserts poll_options safely whether or not DB table has optional columns like 'party' or 'image_url'.
 */
async function upsertPollOptionsSafe(
  rowsWithExtras: Array<Record<string, any>>,
  options?: { ignoreDuplicates?: boolean }
): Promise<{ error: any }> {
  if (!isSupabaseConfigured || !supabase || rowsWithExtras.length === 0) {
    return { error: null };
  }

  const upsertCfg = options?.ignoreDuplicates
    ? { onConflict: 'id', ignoreDuplicates: true }
    : { onConflict: 'id' };

  const firstRes = await supabase.from('poll_options').upsert(rowsWithExtras, upsertCfg);
  if (!firstRes.error) {
    return { error: null };
  }

  const isMissingColumnError = (err: any) =>
    Boolean(
      err &&
        (err.code === '42703' ||
          err.code === 'PGRST204' ||
          (err.message || '').includes('party') ||
          (err.message || '').includes('image_url'))
    );

  if (isMissingColumnError(firstRes.error)) {
    const rowsWithoutImage = rowsWithExtras.map(({ image_url: _img, ...rest }) => rest);
    const secondRes = await supabase.from('poll_options').upsert(rowsWithoutImage, upsertCfg);
    if (!secondRes.error) {
      return { error: null };
    }
    if (isMissingColumnError(secondRes.error)) {
      const rowsWithoutPartyAndImage = rowsWithoutImage.map(({ party: _p, ...rest }) => rest);
      return await supabase.from('poll_options').upsert(rowsWithoutPartyAndImage, upsertCfg);
    }
    return { error: secondRes.error };
  }

  return { error: firstRes.error };
}

/**
 * Seeds default PRESET_POLLS options ONLY when an official preset poll has 0 poll_options rows in DB.
 * Never deletes or overwrites existing DB poll_options rows, so Master Operator edits (photos, titles,
 * candidate additions/removals, symbol order) persist permanently across reloads and visitors.
 */
async function seedMissingOfficialPresetOptionsOnly(targetPollIds: string[]): Promise<void> {
  if (!isSupabaseConfigured || !supabase || targetPollIds.length === 0) return;

  const targetPresets = PRESET_POLLS.filter((p) => targetPollIds.includes(p.id));
  if (targetPresets.length === 0) return;

  const { data: existingOpts, error: fetchErr } = await supabase
    .from('poll_options')
    .select('id, poll_id')
    .in(
      'poll_id',
      targetPresets.map((p) => p.id)
    );

  if (fetchErr) {
    console.warn('[seedMissingOfficialPresetOptionsOnly fetch warning]', fetchErr.message);
    return;
  }

  const countByPoll = new Map<string, number>();
  (existingOpts || []).forEach((row: any) => {
    const pid = String(row.poll_id);
    countByPoll.set(pid, (countByPoll.get(pid) || 0) + 1);
  });

  for (const preset of targetPresets) {
    const existingCount = countByPoll.get(preset.id) || 0;
    if (existingCount > 0) {
      // DB already has options for this official poll — preserve DB state as authoritative
      continue;
    }

    const rowsToInsert = preset.candidates.map((c, idx) => ({
      id: c.id,
      poll_id: preset.id,
      symbol_number: c.symbolNumber || idx + 1,
      sort_order: c.symbolNumber || idx + 1,
      party: c.party,
      title: c.title,
      subtitle: formatDbOptionSubtitle(c.party, c.subtitle, c.symbolNumber || idx + 1),
      badge_color: c.badgeColor,
      accent_bg: c.accentBg,
      vote_count: 0,
      ...(c.imageUrl ? { image_url: c.imageUrl } : {}),
    }));

    if (rowsToInsert.length > 0) {
      await upsertPollOptionsSafe(rowsToInsert, { ignoreDuplicates: true });
    }
  }
}

/**
 * Ensures a specific poll and all its options exist in Supabase DB without overwriting existing DB data or vote_count
 */
export async function ensurePollAndOptionsExist(poll: PollStation): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !poll?.id) return;
  if (isRemovedOfficialPoll(poll)) return;

  try {
    const presetSource = PRESET_POLLS.find((p) => p.id === poll.id);
    const targetPoll = poll || presetSource;

    // 1. Ensure poll row exists (ignoreDuplicates prevents overwriting existing title/description/theme)
    const targetPermanent = isPollPermanent(targetPoll);
    await supabase
      .from('polls')
      .upsert(
        [
          {
            id: targetPoll.id,
            title: targetPoll.title,
            description: encodePollDescriptionWithTheme(
              targetPoll.description,
              targetPoll.theme ?? presetSource?.theme,
              targetPoll.id,
              {
                resultVisibility: normalizeResultVisibility(targetPoll.resultVisibility),
                isPermanent: targetPermanent,
              }
            ),
            category: targetPoll.category || presetSource?.category || 'public',
            max_voters: targetPoll.maxVoters || 100,
            duration_hours: Math.max(1, Math.round(targetPoll.durationHours || 720)),
            expires_at: targetPermanent
              ? null
              : targetPoll.expiresAt
              ? new Date(targetPoll.expiresAt).toISOString()
              : null,
            created_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id', ignoreDuplicates: true }
      );

    // 2. Official preset polls: seed options ONLY if DB currently has 0 options for this poll
    if (presetSource) {
      await seedMissingOfficialPresetOptionsOnly([presetSource.id]);
      return;
    }

    // 3. Custom poll: check existing options so we NEVER reset existing vote_count to 0
    const { data: existingOpts } = await supabase
      .from('poll_options')
      .select('id')
      .eq('poll_id', targetPoll.id);

    const existingIds = new Set((existingOpts || []).map((o: any) => String(o.id)));
    const missingOptions = (targetPoll.candidates || [])
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => !existingIds.has(c.id))
      .map(({ c, idx }) => ({
        id: c.id,
        poll_id: targetPoll.id,
        symbol_number: c.symbolNumber || idx + 1,
        sort_order: c.symbolNumber || idx + 1,
        party: c.party || `기호 ${idx + 1}번`,
        title: c.title,
        subtitle: formatDbOptionSubtitle(c.party, c.subtitle || c.description, idx + 1),
        badge_color: c.badgeColor || 'blue',
        accent_bg: c.accentBg || '#3b82f6',
        vote_count: 0,
        ...(c.imageUrl ? { image_url: c.imageUrl } : {}),
      }));

    if (missingOptions.length > 0) {
      await upsertPollOptionsSafe(missingOptions, { ignoreDuplicates: true });
    }
  } catch (err) {
    console.warn('[ensurePollAndOptionsExist warning]', err);
  }
}

/**
 * Ensures all 3 official PRESET_POLLS are seeded once if missing in DB,
 * without ever overwriting Master Operator edits to titles, themes, descriptions, or candidate photos.
 */
export async function ensurePresetPollsSeeded(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (presetSeedPromise) {
    return presetSeedPromise;
  }

  presetSeedPromise = (async () => {
    try {
      const presetIds = PRESET_POLLS.map((p) => p.id);

      // 1. Check which official preset polls already exist
      const { data: existingPolls } = await supabase
        .from('polls')
        .select('id, expires_at')
        .in('id', presetIds);
      const existingById = new Map((existingPolls || []).map((p: any) => [String(p.id), p]));

      const missingPolls = PRESET_POLLS.filter((p) => !existingById.has(p.id)).map((p) => ({
        id: p.id,
        title: p.title,
        description: encodePollDescriptionWithTheme(p.description, p.theme, p.id),
        category: p.category || 'public',
        max_voters: p.maxVoters || 100,
        duration_hours: Math.max(1, Math.round(p.durationHours || 720)),
        expires_at: isPollPermanent(p)
          ? null
          : p.expiresAt
          ? new Date(p.expiresAt).toISOString()
          : null,
        created_at: new Date().toISOString(),
      }));

      if (missingPolls.length > 0) {
        await supabase
          .from('polls')
          .upsert(missingPolls, { onConflict: 'id', ignoreDuplicates: true });
      }

      // 2. Seed options ONLY for official polls that have 0 option rows in DB
      await seedMissingOfficialPresetOptionsOnly(presetIds);

      // 3. Ensure Featured Cinema Poll ('poll-cinema-tolerance') is seeded once if missing (never overwriting user edits or vote_counts)
      if (!isFeaturedCinemaPollDeletedLocally()) {
        const { data: existingFeatured } = await supabase
          .from('polls')
          .select('id')
          .eq('id', FEATURED_CINEMA_POLL_ID)
          .maybeSingle();

        const defaultFeatured = buildDefaultFeaturedCinemaPoll();

        if (!existingFeatured) {
          const baseFeaturedRow: Record<string, any> = {
            id: defaultFeatured.id,
            title: defaultFeatured.title,
            description: encodePollDescriptionWithTheme(
              defaultFeatured.description,
              defaultFeatured.theme
            ),
            category: defaultFeatured.category || 'public',
            max_voters: defaultFeatured.maxVoters || 100,
            duration_hours: Math.max(1, Math.round(defaultFeatured.durationHours || 72)),
            expires_at: defaultFeatured.expiresAt
              ? new Date(defaultFeatured.expiresAt).toISOString()
              : null,
            created_at: new Date().toISOString(),
          };

          let featErr = (
            await supabase.from('polls').upsert(
              [
                {
                  ...baseFeaturedRow,
                  result_visibility: 'realtime',
                  admin_pin: FEATURED_CINEMA_DEFAULT_ADMIN_PIN,
                },
              ],
              { onConflict: 'id', ignoreDuplicates: true }
            )
          ).error;

          if (
            featErr &&
            (featErr.code === '42703' ||
              featErr.code === 'PGRST204' ||
              (featErr.message || '').includes('admin_pin') ||
              (featErr.message || '').includes('result_visibility'))
          ) {
            featErr = (
              await supabase.from('polls').upsert(
                [
                  {
                    ...baseFeaturedRow,
                    result_visibility: 'realtime',
                  },
                ],
                { onConflict: 'id', ignoreDuplicates: true }
              )
            ).error;
            if (featErr) {
              await supabase
                .from('polls')
                .upsert([baseFeaturedRow], { onConflict: 'id', ignoreDuplicates: true });
            }
          }
        }

        const { data: existingFeaturedRow } = await supabase
          .from('polls')
          .select('id, title, description')
          .eq('id', FEATURED_CINEMA_POLL_ID)
          .maybeSingle();

        const { data: existingFeaturedOpts } = await supabase
          .from('poll_options')
          .select('id')
          .eq('poll_id', FEATURED_CINEMA_POLL_ID);

        if (!existingFeaturedOpts || existingFeaturedOpts.length === 0) {
          const featuredOptRows = defaultFeatured.candidates.map((c, idx) => ({
            id: c.id,
            poll_id: defaultFeatured.id,
            symbol_number: c.symbolNumber || idx + 1,
            sort_order: c.symbolNumber || idx + 1,
            party: c.party,
            title: c.title,
            subtitle: formatDbOptionSubtitle(c.party, c.subtitle, c.symbolNumber || idx + 1),
            badge_color: c.badgeColor,
            accent_bg: c.accentBg,
            vote_count: 0,
          }));
          await upsertPollOptionsSafe(featuredOptRows, { ignoreDuplicates: true });
        } else {
          // Smoothly upgrade earlier 3-movie seed ('c1..c3') to 4-movie seed ('c1..c4') without touching existing vote_counts or custom posters
          const existingFeatOptIds = new Set(
            existingFeaturedOpts.map((o: any) => String(o.id))
          );
          const hasDefaultPrefix =
            existingFeatOptIds.has('poll-cinema-tolerance-c1') &&
            existingFeatOptIds.has('poll-cinema-tolerance-c2') &&
            existingFeatOptIds.has('poll-cinema-tolerance-c3');

          if (hasDefaultPrefix && !existingFeatOptIds.has('poll-cinema-tolerance-c4')) {
            const c4 = defaultFeatured.candidates.find(
              (c) => c.id === 'poll-cinema-tolerance-c4'
            );
            if (c4) {
              await upsertPollOptionsSafe(
                [
                  {
                    id: c4.id,
                    poll_id: defaultFeatured.id,
                    symbol_number: 4,
                    sort_order: 4,
                    party: c4.party,
                    title: c4.title,
                    subtitle: formatDbOptionSubtitle(c4.party, c4.subtitle, 4),
                    badge_color: c4.badgeColor,
                    accent_bg: c4.accentBg,
                    vote_count: 0,
                  },
                ],
                { ignoreDuplicates: true }
              );
            }

            if (
              existingFeaturedRow &&
              typeof existingFeaturedRow.description === 'string' &&
              existingFeaturedRow.description.includes('추천된 영화 3편 중')
            ) {
              await supabase
                .from('polls')
                .update({
                  description: encodePollDescriptionWithTheme(
                    defaultFeatured.description,
                    defaultFeatured.theme
                  ),
                })
                .eq('id', FEATURED_CINEMA_POLL_ID);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[ensurePresetPollsSeeded warning]', err);
    } finally {
      presetSeedPromise = null;
    }
  })();

  return presetSeedPromise;
}

function buildOfficialStationFromDb(
  presetMatch: PollStation,
  row: any | null,
  optionRows: any[],
  localMatch?: PollStation
): PollStation {
  const closedOverrides = getClosedPollOverrides();
  const overrideClosedAt = closedOverrides[presetMatch.id];
  const rawRowDesc = row && typeof row.description === 'string' ? row.description : undefined;
  const parsed = parsePollThemeAndDescription(
    rawRowDesc !== undefined ? rawRowDesc : localMatch?.description ?? presetMatch.description,
    localMatch?.theme ?? presetMatch.theme,
    presetMatch.id
  );
  const resolvedTitle =
    (row && typeof row.title === 'string' && row.title.trim()) ||
    localMatch?.title ||
    presetMatch.title;
  const resolvedDesc =
    rawRowDesc !== undefined
      ? parsed.cleanDescription
      : localMatch?.description ?? presetMatch.description;
  const resolvedTheme = parsed.hasExplicitTag
    ? parsed.theme
    : normalizePollTheme(localMatch?.theme ?? presetMatch.theme, presetMatch.id);

  const dbExpiresAt =
    row && row.expires_at ? new Date(row.expires_at).getTime() : undefined;
  const hasExplicitDbExpiresCol = Boolean(row && 'expires_at' in row);

  const resolvedIsPermanent = overrideClosedAt
    ? false
    : parsed.tagIsPermanent !== undefined
    ? parsed.tagIsPermanent
    : hasExplicitDbExpiresCol
    ? row.expires_at === null
    : typeof localMatch?.isPermanent === 'boolean'
    ? localMatch.isPermanent
    : isPollPermanent(presetMatch);

  const resolvedExpiresAt =
    overrideClosedAt && (!dbExpiresAt || dbExpiresAt > overrideClosedAt)
      ? overrideClosedAt
      : resolvedIsPermanent
      ? undefined
      : dbExpiresAt !== undefined && Number.isFinite(dbExpiresAt)
      ? dbExpiresAt
      : localMatch?.expiresAt !== undefined
      ? localMatch.expiresAt
      : presetMatch.expiresAt;

  const resolvedMaxVoters =
    row && Number(row.max_voters) > 0
      ? Number(row.max_voters)
      : localMatch?.maxVoters && localMatch.maxVoters > 0
      ? localMatch.maxVoters
      : presetMatch.maxVoters || 100;

  const resolvedDurationHours =
    row && Number(row.duration_hours) > 0
      ? Number(row.duration_hours)
      : localMatch?.durationHours || presetMatch.durationHours;

  const resolvedResultVisibility = normalizeResultVisibility(
    row?.result_visibility ??
      parsed.tagResultVisibility ??
      localMatch?.resultVisibility ??
      presetMatch.resultVisibility
  );

  const resolvedCategory: PollStation['category'] =
    row?.category === 'private'
      ? 'private'
      : localMatch?.category === 'private'
      ? 'private'
      : presetMatch.category;

  const resolvedAccessCode =
    (row?.access_code ? String(row.access_code) : undefined) ??
    localMatch?.accessCode ??
    presetMatch.accessCode;

  return {
    ...presetMatch,
    title: resolvedTitle,
    description: resolvedDesc,
    theme: resolvedTheme,
    category: resolvedCategory,
    accessCode: resolvedAccessCode,
    maxVoters: resolvedMaxVoters,
    durationHours: resolvedDurationHours,
    isOfficial: true,
    isPermanent: resolvedIsPermanent,
    expiresAt: resolvedExpiresAt,
    resultVisibility: resolvedResultVisibility,
    candidates: mergeOfficialPresetCandidates(presetMatch, optionRows || []),
  };
}

/**
 * 2. Fetch public polls list from Supabase (category <> 'private')
 * Prioritizes DB-saved titles, themes, descriptions, and candidate photos over hardcoded PRESET_POLLS defaults
 */
export async function fetchVoteversePolls(): Promise<PollStation[]> {
  const localPolls = getAllPolls();

  if (!isSupabaseConfigured || !supabase) {
    return localPolls;
  }

  try {
    // Ensure all 3 official preset polls & canonical options exist & repair any corrupted DB rows
    await ensurePresetPollsSeeded();

    // Fetch public/official polls; include optional columns (owner_id, access_code) if present in DB
    let pollsData: any[] | null = null;
    let pollsError: any = null;

    const withPinRes = await supabase
      .from('polls')
      .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at, owner_id, access_code, admin_pin, result_visibility')
      .neq('category', 'private')
      .order('created_at', { ascending: false });

    const fullColsRes =
      withPinRes.error &&
      (withPinRes.error.code === '42703' ||
        withPinRes.error.code === 'PGRST204' ||
        (withPinRes.error.message || '').includes('admin_pin'))
        ? await supabase
            .from('polls')
            .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at, owner_id, access_code, result_visibility')
            .neq('category', 'private')
            .order('created_at', { ascending: false })
        : withPinRes;

    if (
      fullColsRes.error &&
      (fullColsRes.error.code === '42703' ||
        fullColsRes.error.code === 'PGRST204' ||
        (fullColsRes.error.message || '').includes('result_visibility') ||
        (fullColsRes.error.message || '').includes('owner_id') ||
        (fullColsRes.error.message || '').includes('access_code'))
    ) {
      const midRes = await supabase
        .from('polls')
        .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at, owner_id, access_code')
        .neq('category', 'private')
        .order('created_at', { ascending: false });

      if (
        midRes.error &&
        (midRes.error.code === '42703' ||
          midRes.error.code === 'PGRST204' ||
          (midRes.error.message || '').includes('owner_id') ||
          (midRes.error.message || '').includes('access_code'))
      ) {
        const baseRes = await supabase
          .from('polls')
          .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at')
          .neq('category', 'private')
          .order('created_at', { ascending: false });
        pollsData = baseRes.data;
        pollsError = baseRes.error;
      } else {
        pollsData = midRes.data;
        pollsError = midRes.error;
      }
    } else {
      pollsData = fullColsRes.data;
      pollsError = fullColsRes.error;
    }

    if (pollsError || !pollsData || pollsData.length === 0) {
      return localPolls;
    }

    const { data: optionsData } = await supabase
      .from('poll_options')
      .select('*')
      .order('symbol_number', { ascending: true });

    const rawOptionsMap: Record<string, any[]> = {};
    const optionsMap: Record<string, Candidate[]> = {};
    if (optionsData) {
      optionsData.forEach((opt: any) => {
        const pollId = String(opt.poll_id || opt.pollId || '');
        if (!pollId) return;

        if (!rawOptionsMap[pollId]) {
          rawOptionsMap[pollId] = [];
        }
        rawOptionsMap[pollId].push(opt);

        if (!optionsMap[pollId]) {
          optionsMap[pollId] = [];
        }
        const symbolNumber =
          Number(opt.symbol_number ?? opt.sort_order ?? opt.symbolNumber) || 1;
        const { party, subtitle } = parseOptionPartyAndSubtitle(
          opt.party,
          opt.subtitle,
          symbolNumber
        );

        optionsMap[pollId].push({
          id: String(opt.id),
          symbolNumber,
          party,
          title: opt.title || '후보',
          subtitle,
          badgeColor: opt.badge_color || opt.badgeColor || 'blue',
          accentBg: opt.accent_bg || opt.accentBg || '#3b82f6',
          description: opt.description || subtitle || '',
          votes: Number(opt.vote_count !== undefined ? opt.vote_count : opt.votes) || 0,
          imageUrl:
            typeof opt.image_url === 'string' && opt.image_url.trim()
              ? opt.image_url.trim()
              : typeof opt.imageUrl === 'string' && opt.imageUrl.trim()
              ? opt.imageUrl.trim()
              : undefined,
        });
      });
    }

    const presetById = new Map(PRESET_POLLS.map((p) => [p.id, p]));
    const closedOverrides = getClosedPollOverrides();
    const localPollsById = new Map(localPolls.map((p) => [p.id, p]));

    const remotePolls: PollStation[] = pollsData
      .filter((row: any) => !isRemovedOfficialPoll({ id: String(row?.id || ''), title: row?.title }))
      .map((row: any) => {
      const pollIdStr = String(row.id);
      const presetMatch = presetById.get(pollIdStr);
      const localMatch = localPollsById.get(pollIdStr);
      const dbExpiresAt = row.expires_at ? new Date(row.expires_at).getTime() : undefined;
      const overrideClosedAt = closedOverrides[pollIdStr];
      const effectiveExpiresAt =
        overrideClosedAt && (!dbExpiresAt || dbExpiresAt > overrideClosedAt)
          ? overrideClosedAt
          : dbExpiresAt;

      // Official preset polls: DB-first title/description/theme/candidates with PRESET_POLLS fallback
      if (presetMatch) {
        return buildOfficialStationFromDb(
          presetMatch,
          row,
          rawOptionsMap[pollIdStr] || [],
          localMatch
        );
      }

      const candidates = (optionsMap[pollIdStr] || []).sort(
        (a, b) => a.symbolNumber - b.symbolNumber
      );
      const isOfficial = row.category === 'official';

      const localCandById = new Map((localMatch?.candidates || []).map((c) => [c.id, c]));
      const mergedCustomCandidates =
        candidates.length > 0
          ? candidates.map((c) => {
              const localCand = localCandById.get(c.id);
              const explicitlyDeleted =
                isDeletedImageSentinel(c.imageUrl) ||
                (!c.imageUrl && isLocalCandidatePosterDeleted(c.id));
              return {
                ...c,
                imageUrl: explicitlyDeleted
                  ? undefined
                  : sanitizeCandidateImageUrl(c.imageUrl) ||
                    getLocalCandidatePoster(c.id) ||
                    sanitizeCandidateImageUrl(localCand?.imageUrl),
                imageCrop: explicitlyDeleted ? undefined : c.imageCrop || localCand?.imageCrop,
              };
            })
          : localMatch?.candidates || [];

      const parsed = parsePollThemeAndDescription(
        row.description,
        row.theme ?? localMatch?.theme,
        pollIdStr
      );

      const resolvedIsPermanent = overrideClosedAt
        ? false
        : parsed.tagIsPermanent !== undefined
        ? parsed.tagIsPermanent
        : 'expires_at' in row && row.expires_at === null
        ? true
        : typeof localMatch?.isPermanent === 'boolean' && !effectiveExpiresAt
        ? localMatch.isPermanent
        : false;

      const station: PollStation = {
        id: pollIdStr,
        title: row.title,
        description: parsed.cleanDescription,
        theme: parsed.theme,
        category: row.category || 'public',
        maxVoters: Number(row.max_voters) > 0 ? Number(row.max_voters) : localMatch?.maxVoters || 100,
        createdAt: row.created_at ? row.created_at.split('T')[0] : '2026-11-11',
        isOfficial,
        isCustom: !isOfficial,
        isPermanent: resolvedIsPermanent,
        durationHours: Number(row.duration_hours) || localMatch?.durationHours || 24,
        expiresAt: resolvedIsPermanent ? undefined : effectiveExpiresAt,
        resultVisibility: normalizeResultVisibility(
          row.result_visibility ?? parsed.tagResultVisibility ?? localMatch?.resultVisibility
        ),
        ownerId: row.owner_id ? String(row.owner_id) : localMatch?.ownerId,
        adminPin: row.admin_pin
          ? String(row.admin_pin)
          : localMatch?.adminPin ||
            (pollIdStr === FEATURED_CINEMA_POLL_ID ? FEATURED_CINEMA_DEFAULT_ADMIN_PIN : undefined),
        accessCode: row.access_code ? String(row.access_code) : localMatch?.accessCode,
        candidates: mergedCustomCandidates,
      };
      return hydrateFeaturedCinemaPollDefaults(station);
    });

    // Merge: ensure standard official preset polls + local custom private polls are preserved with DB option counts
    const remoteIds = new Set(remotePolls.map((p) => p.id));
    const merged = [...remotePolls];

    // If featured cinema poll was not in public remotePolls, check if it was made private in DB; otherwise keep fallback if not deleted
    if (!remoteIds.has(FEATURED_CINEMA_POLL_ID) && !isFeaturedCinemaPollDeletedLocally()) {
      const { data: featuredCheck } = await supabase
        .from('polls')
        .select('id, category')
        .eq('id', FEATURED_CINEMA_POLL_ID)
        .maybeSingle();

      if (!featuredCheck) {
        const localFeatured =
          localPollsById.get(FEATURED_CINEMA_POLL_ID) || buildDefaultFeaturedCinemaPoll();
        if (localFeatured.category !== 'private') {
          merged.unshift(hydrateFeaturedCinemaPollDefaults(localFeatured));
          remoteIds.add(FEATURED_CINEMA_POLL_ID);
        }
      }
    }

    PRESET_POLLS.forEach((preset) => {
      if (!remoteIds.has(preset.id)) {
        merged.push(
          buildOfficialStationFromDb(
            preset,
            null,
            rawOptionsMap[preset.id] || [],
            localPollsById.get(preset.id)
          )
        );
      }
    });
    localPolls
      .filter((p) => p.category === 'private' && !remoteIds.has(p.id))
      .forEach((priv) => {
        const dbCands = optionsMap[priv.id];
        const overrideClosedAt = closedOverrides[priv.id];
        merged.push(
          hydrateFeaturedCinemaPollDefaults({
            ...priv,
            expiresAt: overrideClosedAt || priv.expiresAt,
            candidates: dbCands && dbCands.length > 0 ? dbCands : priv.candidates,
          })
        );
      });

    return prioritizeFeaturedCinemaPollFirst(merged.filter((p) => !isRemovedOfficialPoll(p)));
  } catch (err) {
    console.warn('[Voteverse fetchPolls error, using local fallback]', err);
    return prioritizeFeaturedCinemaPollFirst(localPolls.filter((p) => !isRemovedOfficialPoll(p)));
  }
}

function mapDbPollRowToStation(row: any, optionRows: any[]): PollStation {
  const pollIdStr = String(row.id);
  const presetMatch = PRESET_POLLS.find((p) => p.id === pollIdStr);
  const localMatch = getAllPolls().find((p) => p.id === pollIdStr);
  const closedOverrides = getClosedPollOverrides();
  const dbExpiresAt = row.expires_at ? new Date(row.expires_at).getTime() : undefined;
  const overrideClosedAt = closedOverrides[pollIdStr];
  const effectiveExpiresAt =
    overrideClosedAt && (!dbExpiresAt || dbExpiresAt > overrideClosedAt)
      ? overrideClosedAt
      : dbExpiresAt;

  if (presetMatch) {
    return buildOfficialStationFromDb(presetMatch, row, optionRows, localMatch);
  }

  const candidates: Candidate[] = (optionRows || [])
    .map((opt: any) => {
      const optId = String(opt.id);
      const symbolNumber =
        Number(opt.symbol_number ?? opt.sort_order ?? opt.symbolNumber) || 1;
      const { party, subtitle } = parseOptionPartyAndSubtitle(
        opt.party,
        opt.subtitle,
        symbolNumber
      );
      const localCandMatch = (localMatch?.candidates || []).find((lc) => lc.id === optId);
      const rawDbImg =
        typeof opt.image_url === 'string' && opt.image_url.trim()
          ? opt.image_url.trim()
          : typeof opt.imageUrl === 'string' && opt.imageUrl.trim()
          ? opt.imageUrl.trim()
          : undefined;
      const explicitlyDeleted =
        isDeletedImageSentinel(rawDbImg) ||
        (!rawDbImg && isLocalCandidatePosterDeleted(optId));
      return {
        id: optId,
        symbolNumber,
        party,
        title: opt.title || '후보',
        subtitle,
        badgeColor: opt.badge_color || opt.badgeColor || 'blue',
        accentBg: opt.accent_bg || opt.accentBg || '#3b82f6',
        description: opt.description || subtitle || '',
        votes: Number(opt.vote_count !== undefined ? opt.vote_count : opt.votes) || 0,
        imageUrl: explicitlyDeleted
          ? undefined
          : sanitizeCandidateImageUrl(rawDbImg) ||
            getLocalCandidatePoster(optId) ||
            sanitizeCandidateImageUrl(localCandMatch?.imageUrl),
        imageCrop: explicitlyDeleted ? undefined : localCandMatch?.imageCrop,
      };
    })
    .sort((a, b) => a.symbolNumber - b.symbolNumber);

  const isOfficial = row.category === 'official';
  const parsed = parsePollThemeAndDescription(
    row.description,
    row.theme ?? localMatch?.theme,
    pollIdStr
  );

  const resolvedIsPermanent = overrideClosedAt
    ? false
    : parsed.tagIsPermanent !== undefined
    ? parsed.tagIsPermanent
    : 'expires_at' in row && row.expires_at === null
    ? true
    : typeof localMatch?.isPermanent === 'boolean' && !effectiveExpiresAt
    ? localMatch.isPermanent
    : false;

  return hydrateFeaturedCinemaPollDefaults({
    id: pollIdStr,
    title: row.title,
    description: parsed.cleanDescription,
    theme: parsed.theme,
    category: row.category || 'public',
    maxVoters: Number(row.max_voters) > 0 ? Number(row.max_voters) : localMatch?.maxVoters || 100,
    createdAt: row.created_at ? row.created_at.split('T')[0] : '2026-11-11',
    isOfficial,
    isCustom: !isOfficial,
    isPermanent: resolvedIsPermanent,
    durationHours: Number(row.duration_hours) || localMatch?.durationHours || 24,
    expiresAt: resolvedIsPermanent ? undefined : effectiveExpiresAt,
    resultVisibility: normalizeResultVisibility(
      row.result_visibility ?? parsed.tagResultVisibility ?? localMatch?.resultVisibility
    ),
    ownerId: row.owner_id ? String(row.owner_id) : localMatch?.ownerId,
    adminPin: row.admin_pin
      ? String(row.admin_pin)
      : localMatch?.adminPin ||
        (pollIdStr === FEATURED_CINEMA_POLL_ID ? FEATURED_CINEMA_DEFAULT_ADMIN_PIN : undefined),
    accessCode: row.access_code ? String(row.access_code) : localMatch?.accessCode,
    candidates: candidates.length > 0 ? candidates : localMatch?.candidates || [],
  });
}

/**
 * Fetches a single poll (public, official, OR private) by ID from DB for ?poll=ID invite links.
 * Returns null if the poll does not exist or has been deleted.
 */
export async function fetchPollById(pollId: string): Promise<PollStation | null> {
  const trimmed = (pollId || '').trim();
  if (!trimmed || isRemovedOfficialPoll({ id: trimmed })) return null;

  const presetMatch = PRESET_POLLS.find((p) => p.id === trimmed);
  const localMatch = getAllPolls().find((p) => p.id === trimmed && !isRemovedOfficialPoll(p));

  if (!isSupabaseConfigured || !supabase) {
    return localMatch || presetMatch || null;
  }

  try {
    const { data: pollRow, error } = await supabase
      .from('polls')
      .select('*')
      .eq('id', trimmed)
      .maybeSingle();

    if (error) {
      console.warn('[fetchPollById query warning]', error.message);
      return localMatch || presetMatch || null;
    }

    if (!pollRow) {
      // Official preset poll may not be seeded yet; still merge any live option rows & local overrides
      if (presetMatch) {
        const { data: optionRows } = await supabase
          .from('poll_options')
          .select('*')
          .eq('poll_id', trimmed)
          .order('symbol_number', { ascending: true });
        return buildOfficialStationFromDb(presetMatch, null, optionRows || [], localMatch);
      }

      // Featured cinema poll opened directly via ?poll=poll-cinema-tolerance before initial seed
      if (trimmed === FEATURED_CINEMA_POLL_ID && !isFeaturedCinemaPollDeletedLocally()) {
        const defaultFeatured = buildDefaultFeaturedCinemaPoll();
        const seedSource: PollStation = {
          ...defaultFeatured,
          // Omit procedural data URLs from initial seed payload for fast DB insertion
          candidates: defaultFeatured.candidates.map(({ imageUrl: _img, ...rest }) => rest),
        };
        await ensurePollAndOptionsExist(seedSource);
        const { data: optionRows } = await supabase
          .from('poll_options')
          .select('*')
          .eq('poll_id', trimmed)
          .order('symbol_number', { ascending: true });
        if (optionRows && optionRows.length > 0) {
          return mapDbPollRowToStation(
            {
              id: defaultFeatured.id,
              title: defaultFeatured.title,
              description: encodePollDescriptionWithTheme(
                defaultFeatured.description,
                defaultFeatured.theme
              ),
              category: defaultFeatured.category,
              max_voters: defaultFeatured.maxVoters,
              duration_hours: defaultFeatured.durationHours,
              expires_at: defaultFeatured.expiresAt
                ? new Date(defaultFeatured.expiresAt).toISOString()
                : null,
              admin_pin: FEATURED_CINEMA_DEFAULT_ADMIN_PIN,
              result_visibility: 'realtime',
            },
            optionRows
          );
        }
        return hydrateFeaturedCinemaPollDefaults(defaultFeatured);
      }

      // Authoritatively absent / deleted custom poll
      return null;
    }

    if (isRemovedOfficialPoll({ id: String(pollRow.id), title: pollRow.title })) {
      return null;
    }

    const { data: optionRows } = await supabase
      .from('poll_options')
      .select('*')
      .eq('poll_id', trimmed)
      .order('symbol_number', { ascending: true });

    return mapDbPollRowToStation(pollRow, optionRows || []);
  } catch (err) {
    console.warn('[fetchPollById error]', err);
    return presetMatch || localMatch || null;
  }
}

export const fetchPollByIdFromDB = fetchPollById;

/**
 * Finds a private poll across devices by 4-digit access code (or exact poll ID)
 */
export async function findPrivatePollByAccessCode(code: string): Promise<PollStation | null> {
  const trimmed = code.trim();
  if (!trimmed) return null;

  const localMatch = getAllPolls().find(
    (p) => p.category === 'private' && (p.accessCode === trimmed || p.id === trimmed)
  );

  if (!isSupabaseConfigured || !supabase) {
    return localMatch || null;
  }

  try {
    const { data: byCodeRow, error: codeErr } = await supabase
      .from('polls')
      .select('*')
      .eq('category', 'private')
      .eq('access_code', trimmed)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!codeErr && byCodeRow) {
      const { data: optionRows } = await supabase
        .from('poll_options')
        .select('*')
        .eq('poll_id', byCodeRow.id)
        .order('symbol_number', { ascending: true });
      return mapDbPollRowToStation(byCodeRow, optionRows || []);
    }

    // Also allow lookup by poll ID if someone enters an ID
    const byId = await fetchPollByIdFromDB(trimmed);
    if (byId && byId.category === 'private') {
      return byId;
    }

    return localMatch || null;
  } catch (err) {
    console.warn('[findPrivatePollByAccessCode error]', err);
    return localMatch || null;
  }
}

/**
 * Fetch authoritative candidate vote counts & metadata from Supabase poll_options table
 */
export async function fetchPollTalliesFromDB(
  pollId: string,
  baseCandidates: Candidate[]
): Promise<Candidate[] | null> {
  if (!isSupabaseConfigured || !supabase) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('poll_options')
      .select('*')
      .eq('poll_id', pollId)
      .order('symbol_number', { ascending: true });

    if (error || !data) {
      return null;
    }

    const presetMatch = PRESET_POLLS.find((p) => p.id === pollId);
    if (presetMatch) {
      return mergeOfficialPresetCandidates(presetMatch, data);
    }

    const countsMap = new Map<string, number>();
    data.forEach((row: any) => {
      countsMap.set(String(row.id), Number(row.vote_count) || 0);
    });

    return baseCandidates.map((c) => ({
      ...c,
      votes: countsMap.has(c.id) ? countsMap.get(c.id)! : c.votes,
    }));
  } catch (err) {
    console.warn('[fetchPollTalliesFromDB error]', err);
    return null;
  }
}

/**
 * 2. Create new poll strictly persisted to Supabase DB
 */
export async function createVoteversePoll(pollData: PollStation): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: '실시간 데이터베이스가 연결되어 있지 않습니다.' };
  }

  // Best-effort anonymous auth (do not block creation if anonymous auth is delayed/disabled)
  const authUserId = await ensureAnonymousAuth();
  const resolvedOwnerId = pollData.ownerId || authUserId || getVoterUUID();
  const { theme: resolvedTheme, cleanDescription } = parsePollThemeAndDescription(
    pollData.description,
    pollData.theme
  );
  const resolvedIsPermanent = Boolean(pollData.isPermanent || !pollData.expiresAt);
  const dbEncodedDescription = encodePollDescriptionWithTheme(
    cleanDescription,
    resolvedTheme,
    pollData.id,
    {
      resultVisibility: normalizeResultVisibility(pollData.resultVisibility),
      isPermanent: resolvedIsPermanent,
    }
  );
  const pollWithOwner: PollStation = {
    ...pollData,
    theme: resolvedTheme,
    description: cleanDescription,
    isPermanent: resolvedIsPermanent,
    expiresAt: resolvedIsPermanent ? undefined : pollData.expiresAt,
    ownerId: resolvedOwnerId,
  };

  const optionRowsWithParty = pollWithOwner.candidates.map((c, idx) => ({
    id: c.id,
    poll_id: pollWithOwner.id,
    symbol_number: c.symbolNumber || idx + 1,
    sort_order: c.symbolNumber || idx + 1,
    party: c.party || `기호 ${idx + 1}번`,
    title: c.title,
    subtitle: formatDbOptionSubtitle(c.party, c.subtitle || c.description, c.symbolNumber || idx + 1),
    badge_color: c.badgeColor,
    accent_bg: c.accentBg,
    vote_count: c.votes || 0,
    ...(c.imageUrl ? { image_url: c.imageUrl } : {}),
  }));

  const resolvedVisibility = normalizeResultVisibility(pollWithOwner.resultVisibility);
  const p_poll_payload: Record<string, any> = {
    id: pollWithOwner.id,
    title: pollWithOwner.title,
    description: dbEncodedDescription,
    category: pollWithOwner.category || 'public',
    max_voters: pollWithOwner.maxVoters,
    duration_hours: Math.max(1, Math.round(pollWithOwner.durationHours || 24)),
    expires_at: pollWithOwner.expiresAt ? new Date(pollWithOwner.expiresAt).toISOString() : null,
    result_visibility: resolvedVisibility,
    owner_id: resolvedOwnerId,
    candidates: optionRowsWithParty.map(({ poll_id: _pid, ...rest }) => rest),
  };

  if (pollWithOwner.accessCode) {
    p_poll_payload.access_code = pollWithOwner.accessCode;
  }
  if (pollWithOwner.adminPin) {
    p_poll_payload.admin_pin = pollWithOwner.adminPin;
  }

  try {
    let rpcError: any = null;
    if (authUserId) {
      const { data, error } = await supabase.rpc('create_voteverse_poll', {
        p_poll: p_poll_payload,
      });
      if (!error) {
        console.log('[create_voteverse_poll RPC success]', data);
        recordOwnedPoll(pollWithOwner.id, resolvedOwnerId);
        savePoll(pollWithOwner);
        return { success: true };
      }
      rpcError = error;
    }

    const rpcMsg = (rpcError?.message || '') + (rpcError?.code || '');
    const canFallbackDirect =
      !authUserId ||
      rpcError?.code === 'PGRST202' ||
      rpcMsg.includes('Could not find the function') ||
      rpcMsg.includes('not authenticated') ||
      rpcMsg.includes('auth');

    if (canFallbackDirect) {
      const baseRow: Record<string, any> = {
        id: pollWithOwner.id,
        title: pollWithOwner.title,
        description: dbEncodedDescription,
        category: pollWithOwner.category,
        max_voters: pollWithOwner.maxVoters,
        duration_hours: Math.max(1, Math.round(pollWithOwner.durationHours || 24)),
        expires_at: pollWithOwner.expiresAt ? new Date(pollWithOwner.expiresAt).toISOString() : null,
        created_at: new Date().toISOString(),
      };

      const extendedRow: Record<string, any> = {
        ...baseRow,
        result_visibility: resolvedVisibility,
        owner_id: resolvedOwnerId,
        ...(pollWithOwner.accessCode ? { access_code: pollWithOwner.accessCode } : {}),
        ...(pollWithOwner.adminPin ? { admin_pin: pollWithOwner.adminPin } : {}),
      };

      let pollError = (await supabase.from('polls').upsert([extendedRow])).error;
      if (
        pollError &&
        (pollError.code === '42703' ||
          pollError.code === 'PGRST204' ||
          (pollError.message || '').includes('result_visibility') ||
          (pollError.message || '').includes('owner_id') ||
          (pollError.message || '').includes('access_code') ||
          (pollError.message || '').includes('admin_pin'))
      ) {
        // Retry stripping any optional metadata column that may not exist on older DB schema
        const withVisibilityOnly: Record<string, any> = {
          ...baseRow,
          result_visibility: resolvedVisibility,
          ...(pollWithOwner.accessCode ? { access_code: pollWithOwner.accessCode } : {}),
        };
        pollError = (await supabase.from('polls').upsert([withVisibilityOnly])).error;
        if (pollError) {
          const withAccessOnly: Record<string, any> = {
            ...baseRow,
            ...(pollWithOwner.accessCode ? { access_code: pollWithOwner.accessCode } : {}),
          };
          pollError = (await supabase.from('polls').upsert([withAccessOnly])).error;
        }
        if (pollError) {
          pollError = (await supabase.from('polls').upsert([baseRow])).error;
        }
      }

      if (pollError) {
        return { success: false, error: `투표소 DB 저장 실패: ${pollError.message}` };
      }

      const { error: optError } = await upsertPollOptionsSafe(optionRowsWithParty);
      if (optError) {
        return { success: false, error: `후보자 DB 저장 실패: ${optError.message}` };
      }

      recordOwnedPoll(pollWithOwner.id, resolvedOwnerId);
      savePoll(pollWithOwner);
      return { success: true };
    }

    return { success: false, error: rpcError?.message || '투표소 생성 DB 저장에 실패했습니다.' };
  } catch (err: any) {
    console.warn('[createVoteversePoll error]', err);
    return { success: false, error: err?.message || '투표소 생성 중 네트워크 오류가 발생했습니다.' };
  }
}

/**
 * Clears localStorage vote & certificate records for a specific poll
 */
export function clearLocalVoteCache(pollId: string): void {
  try {
    localStorage.removeItem(STORAGE_KEY_VOTED_PREFIX + pollId);
    localStorage.removeItem(`vps_last_option_${pollId}`);
    localStorage.removeItem(`vps_cert_${pollId}`);
    localStorage.removeItem(`voteverse_cert_${pollId}`);
    localStorage.removeItem(`vps_vote_timestamp_${pollId}`);
    localStorage.removeItem(`vps_revote_uuids_${pollId}`);

    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        k.includes(pollId) &&
        (k.startsWith('vps_user_voted_') ||
          k.startsWith('vps_last_option_') ||
          k.startsWith('vps_cert_') ||
          k.startsWith('voteverse_cert_') ||
          k.startsWith('vps_revote_uuids_') ||
          k.startsWith('vps_vote_'))
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore in restricted storage
  }
}

/**
 * Collects all possible voter IDs (anonymous auth UID + fallback browser UUID + any revote UUIDs)
 */
async function collectCurrentVoterIds(pollId?: string): Promise<string[]> {
  const ids = new Set<string>();
  const authUid = await ensureAnonymousAuth();
  if (authUid) ids.add(authUid);

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user?.id) {
        ids.add(sessionData.session.user.id);
      }
    } catch {
      // ignore
    }
  }

  const browserUuid = getVoterUUID();
  if (browserUuid) ids.add(browserUuid);

  if (pollId) {
    try {
      const raw = localStorage.getItem(`vps_revote_uuids_${pollId}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((id) => {
            if (typeof id === 'string' && id) ids.add(id);
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(ids);
}

export interface MyVoteStatusResult {
  hasVoted: boolean;
  optionId?: string;
  timestamp?: string;
  hasSavedCertificate?: boolean;
}

/**
 * Synchronous snapshot of localStorage vote completion & saved certificate info
 */
export function getLocalVoteStatusSnapshot(pollId: string): MyVoteStatusResult {
  if (!pollId || typeof window === 'undefined') {
    return { hasVoted: false };
  }
  try {
    const votedFlag = localStorage.getItem(STORAGE_KEY_VOTED_PREFIX + pollId) === 'true';
    const lastOpt = localStorage.getItem(`vps_last_option_${pollId}`) || undefined;
    let ts = localStorage.getItem(`vps_vote_timestamp_${pollId}`) || undefined;
    const rawCert =
      localStorage.getItem(`vps_cert_${pollId}`) ||
      localStorage.getItem(`voteverse_cert_${pollId}`);
    let hasCert = Boolean(ts || rawCert);
    if (rawCert) {
      try {
        const parsed = JSON.parse(rawCert);
        if (!ts && typeof parsed?.timestamp === 'string' && parsed.timestamp.trim()) {
          ts = parsed.timestamp.trim();
        }
        hasCert = true;
      } catch {
        // ignore malformed json
      }
    }
    if (!votedFlag) {
      return { hasVoted: false };
    }
    return {
      hasVoted: true,
      optionId: lastOpt,
      timestamp: ts,
      hasSavedCertificate: hasCert || votedFlag,
    };
  } catch {
    return { hasVoted: false };
  }
}

/**
 * Persists local vote completion & digital certificate metadata for instant restoration
 */
export function saveLocalVoteCertificateRecord(
  pollId: string,
  payload: {
    optionId?: string;
    timestamp: string;
    pollTitle?: string;
    nickname?: string;
  }
): void {
  if (!pollId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_VOTED_PREFIX + pollId, 'true');
    if (payload.optionId) {
      localStorage.setItem(`vps_last_option_${pollId}`, payload.optionId);
    }
    if (payload.timestamp) {
      localStorage.setItem(`vps_vote_timestamp_${pollId}`, payload.timestamp);
    }
    localStorage.setItem(
      `vps_cert_${pollId}`,
      JSON.stringify({
        pollId,
        optionId: payload.optionId,
        timestamp: payload.timestamp,
        pollTitle: payload.pollTitle,
        nickname: payload.nickname,
      })
    );
  } catch {
    // ignore storage error
  }
}

/**
 * Authoritatively checks whether the current user has already voted in `pollId`.
 * 1) If DB poll_options totalVotes === 0 (operator 0-vote reset), clears stale localStorage and returns { hasVoted: false }.
 * 2) Queries public.votes (id, option_id) using exact voter_id set (anonymous auth user.id + browser UUID + revote UUIDs).
 * 3) Returns { hasVoted: true, optionId } when either public.votes row or valid non-reset local vote record exists.
 */
export async function checkMyVoteStatus(pollId: string): Promise<MyVoteStatusResult> {
  if (!pollId) {
    return { hasVoted: false };
  }

  const localSnap = getLocalVoteStatusSnapshot(pollId);

  if (isSupabaseConfigured && supabase) {
    try {
      // 1. Check DB total vote count first: if operator reset poll to 0 votes, wipe stale local vote cache
      const { data: optsData, error: optsError } = await supabase
        .from('poll_options')
        .select('vote_count')
        .eq('poll_id', pollId);

      if (!optsError && Array.isArray(optsData) && optsData.length > 0) {
        const totalVotes = optsData.reduce(
          (sum: number, row: any) => sum + (Number(row?.vote_count) || 0),
          0
        );
        if (totalVotes === 0) {
          clearLocalVoteCache(pollId);
          return { hasVoted: false };
        }
      }

      // 2. Query public.votes with exact schema columns (id, option_id, poll_id, voter_id)
      const voterIds = await collectCurrentVoterIds(pollId);
      if (voterIds.length > 0) {
        const { data: voteRows, error: voteError } = await supabase
          .from('votes')
          .select('id, option_id')
          .eq('poll_id', pollId)
          .in('voter_id', voterIds)
          .limit(1);

        if (!voteError && Array.isArray(voteRows) && voteRows.length > 0) {
          const dbOptionId = voteRows[0]?.option_id
            ? String(voteRows[0].option_id)
            : localSnap.optionId;
          try {
            localStorage.setItem(STORAGE_KEY_VOTED_PREFIX + pollId, 'true');
            if (dbOptionId) {
              localStorage.setItem(`vps_last_option_${pollId}`, dbOptionId);
            }
          } catch {
            // ignore
          }
          return {
            hasVoted: true,
            optionId: dbOptionId,
            timestamp: localSnap.timestamp,
            hasSavedCertificate: Boolean(localSnap.hasSavedCertificate || localSnap.timestamp),
          };
        }
      }

      // 3. Valid local vote record (e.g. when RLS hides SELECT on public.votes while totalVotes > 0)
      if (localSnap.hasVoted) {
        return localSnap;
      }

      return { hasVoted: false };
    } catch (err) {
      console.warn('[checkMyVoteStatus error]', err);
    }
  }

  return localSnap;
}

/**
 * Check if current user/browser has already voted for this poll (delegates to checkMyVoteStatus)
 */
export async function checkHasVotedVoteverse(pollId: string): Promise<boolean> {
  const status = await checkMyVoteStatus(pollId);
  return status.hasVoted;
}

/**
 * Resets the current user's vote for the given poll in Supabase public.votes,
 * syncs poll_options.vote_count, and deletes all localStorage vote/certificate records.
 */
export async function resetMyVote(
  pollId: string,
  previousOptionId?: string
): Promise<{ success: boolean; deletedCount: number; error?: string }> {
  let cachedLastOption: string | null = null;
  let wasLocallyVoted = false;
  try {
    cachedLastOption = localStorage.getItem(`vps_last_option_${pollId}`);
    wasLocallyVoted = localStorage.getItem(STORAGE_KEY_VOTED_PREFIX + pollId) === 'true';
  } catch {
    // ignore
  }
  const fallbackOptionId = previousOptionId || cachedLastOption || undefined;

  // Collect voter IDs (including any revote UUIDs) BEFORE clearing local vote cache
  const voterIds =
    isSupabaseConfigured && supabase ? await collectCurrentVoterIds(pollId) : [];

  // Always clear localStorage vote completion & certificate data
  clearLocalVoteCache(pollId);

  if (!isSupabaseConfigured || !supabase) {
    return { success: true, deletedCount: 0 };
  }

  try {
    if (voterIds.length === 0) {
      return { success: true, deletedCount: 0 };
    }

    // 1. Inspect existing vote rows for this user & poll before deletion
    const { data: existingVotes, error: selectErr } = await supabase
      .from('votes')
      .select('id, option_id')
      .eq('poll_id', pollId)
      .in('voter_id', voterIds);

    const beforeOptionCounts = new Map<string, number>();
    const optionDeltas = new Map<string, number>();

    if (existingVotes && existingVotes.length > 0) {
      existingVotes.forEach((v: any) => {
        if (v.option_id) {
          const optId = String(v.option_id);
          optionDeltas.set(optId, (optionDeltas.get(optId) || 0) + 1);
        }
      });
    } else if (selectErr && wasLocallyVoted && fallbackOptionId) {
      // RLS blocked SELECT on votes, but local record confirms user voted for fallbackOptionId
      optionDeltas.set(fallbackOptionId, 1);
    }

    const optionIdsToCheck = Array.from(
      new Set([...optionDeltas.keys(), ...(fallbackOptionId ? [fallbackOptionId] : [])])
    );

    if (optionIdsToCheck.length > 0) {
      const { data: beforeOpts } = await supabase
        .from('poll_options')
        .select('id, vote_count')
        .eq('poll_id', pollId)
        .in('id', optionIdsToCheck);
      beforeOpts?.forEach((o: any) => {
        beforeOptionCounts.set(String(o.id), Number(o.vote_count) || 0);
      });
    }

    // 2. Delete vote row(s) from public.votes for this poll_id & voter_id(s)
    let deletedList: any[] = [];
    let deleteError: any = null;

    const delWithSelect = await supabase
      .from('votes')
      .delete()
      .eq('poll_id', pollId)
      .in('voter_id', voterIds)
      .select('id, option_id');

    if (delWithSelect.error) {
      // Retry plain delete in case RLS allows DELETE without RETURNING/SELECT
      const plainDel = await supabase
        .from('votes')
        .delete()
        .eq('poll_id', pollId)
        .in('voter_id', voterIds);
      deleteError = plainDel.error;
    } else {
      deletedList = delWithSelect.data || [];
    }

    if (deleteError) {
      console.warn('[resetMyVote delete error]', deleteError.message);
      return {
        success: false,
        deletedCount: 0,
        error: deleteError.message,
      };
    }

    if (deletedList.length > 0) {
      // Use exact deleted rows as authoritative delta
      optionDeltas.clear();
      deletedList.forEach((v: any) => {
        if (v.option_id) {
          const optId = String(v.option_id);
          optionDeltas.set(optId, (optionDeltas.get(optId) || 0) + 1);
        }
      });
    }

    const deletedCount = deletedList.length || (existingVotes ? existingVotes.length : 0);

    // 3. Sync poll_options.vote_count with remaining votes (decrement if DB trigger didn't already)
    for (const [optId, delta] of optionDeltas.entries()) {
      const { data: afterOpt } = await supabase
        .from('poll_options')
        .select('vote_count')
        .eq('poll_id', pollId)
        .eq('id', optId)
        .single();

      if (afterOpt) {
        const afterCount = Number(afterOpt.vote_count) || 0;
        const beforeCount = beforeOptionCounts.get(optId);
        if ((beforeCount === undefined || afterCount >= beforeCount) && afterCount > 0) {
          const nextCount = Math.max(0, afterCount - delta);
          await supabase
            .from('poll_options')
            .update({ vote_count: nextCount })
            .eq('poll_id', pollId)
            .eq('id', optId);
        }
      }
    }

    return { success: true, deletedCount };
  } catch (err: any) {
    console.warn('[resetMyVote exception]', err);
    return {
      success: false,
      deletedCount: 0,
      error: err?.message || '투표 초기화 중 오류가 발생했습니다.',
    };
  }
}

/**
 * 3. Cast vote wrapper (allows re-voting by replacing any existing vote)
 */
export async function castVoteverseVote(
  pollId: string,
  optionId: string,
  currentCandidates: Candidate[],
  _isOfficial: boolean
): Promise<{
  success: boolean;
  alreadyVoted?: boolean;
  message?: string;
  updatedCandidates: Candidate[];
  officialState?: {
    activeChannelIndex: number;
    channelVotes: number;
    totalCumulativeVotes: number;
    allChannels: PollChannelData[];
  };
}> {
  const res = await castVote(pollId, optionId);
  if (!res.success) {
    return {
      success: false,
      alreadyVoted: false,
      message: res.message,
      updatedCandidates: currentCandidates,
    };
  }

  const fresh = (await fetchPollTalliesFromDB(pollId, currentCandidates)) || currentCandidates;
  return {
    success: true,
    alreadyVoted: false,
    updatedCandidates: fresh,
  };
}

/**
 * Cast vote (supports unlimited re-voting):
 * a) Ensures poll and options exist in Supabase polls & poll_options (preserving existing vote_count)
 * b) Deletes any existing vote by the current voter (auth.uid & localStorage UUIDs) in public.votes
 * c) Inserts the new vote row (poll_id, option_id, voter_id) and updates poll_options.vote_count
 * d) Selects fresh vote_count list from public.poll_options and returns it for immediate UI/lobby sync
 */
export async function castVote(
  pollId: string,
  candidateId: string,
  pollData?: PollStation
): Promise<{
  success: boolean;
  message: string;
  alreadyVoted?: boolean;
  tallies?: Record<string, number>;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      message: '실시간 데이터베이스가 연결되지 않아 투표를 기록할 수 없습니다.',
    };
  }

  // 1. Ensure anonymous auth session; fallback to persistent localStorage UUID if delayed/unavailable
  const authUserId = await ensureAnonymousAuth();
  const voterId = authUserId || getVoterUUID();

  try {
    // a) Ensure current poll & candidates exist in public.polls and public.poll_options
    const resolvedPoll =
      pollData ||
      getAllPolls().find((p) => p.id === pollId) ||
      PRESET_POLLS.find((p) => p.id === pollId);
    if (resolvedPoll) {
      await ensurePollAndOptionsExist(resolvedPoll);
    } else {
      await ensurePresetPollsSeeded();
    }

    // b) Remove any existing prior vote for this user on this poll (and decrement old option vote_count if needed)
    await resetMyVote(pollId);
    const voterIds = await collectCurrentVoterIds(pollId);
    if (voterIds.length > 0) {
      await supabase.from('votes').delete().eq('poll_id', pollId).in('voter_id', voterIds);
    }

    // Snapshot candidate vote_count right before insert (trigger-safe)
    let { data: beforeOptData } = await supabase
      .from('poll_options')
      .select('vote_count')
      .eq('poll_id', pollId)
      .eq('id', candidateId)
      .maybeSingle();

    // Defensive sync: if newly added official option (e.g., poll-lunch-4, poll-dinner-4) is missing in DB, upsert it safely before voting
    if (!beforeOptData && resolvedPoll) {
      const targetCand = (resolvedPoll.candidates || []).find((c) => c.id === candidateId);
      if (targetCand) {
        const idx = Math.max(0, (resolvedPoll.candidates || []).findIndex((c) => c.id === candidateId));
        await upsertPollOptionsSafe(
          [
            {
              id: targetCand.id,
              poll_id: pollId,
              symbol_number: targetCand.symbolNumber || idx + 1,
              sort_order: targetCand.symbolNumber || idx + 1,
              party: targetCand.party || `기호 ${idx + 1}번`,
              title: targetCand.title,
              subtitle: formatDbOptionSubtitle(
                targetCand.party,
                targetCand.subtitle || targetCand.description,
                targetCand.symbolNumber || idx + 1
              ),
              badge_color: targetCand.badgeColor || 'amber',
              accent_bg: targetCand.accentBg || '#D97706',
              vote_count: 0,
              ...(targetCand.imageUrl ? { image_url: targetCand.imageUrl } : {}),
            },
          ],
          { ignoreDuplicates: true }
        );
        const recheck = await supabase
          .from('poll_options')
          .select('vote_count')
          .eq('poll_id', pollId)
          .eq('id', candidateId)
          .maybeSingle();
        beforeOptData = recheck.data;
      }
    }

    const beforeCount = beforeOptData ? Number(beforeOptData.vote_count) || 0 : 0;

    // c) Insert new vote row directly into public.votes
    let activeVoterId = voterId;
    let insertErr = (
      await supabase.from('votes').insert([
        {
          poll_id: pollId,
          option_id: candidateId,
          voter_id: activeVoterId,
        },
      ])
    ).error;

    // Handle duplicate key (e.g. 23505 if RLS prevented earlier DELETE) by deleting/upserting or rotating revote UUID
    if (insertErr) {
      const errText = (insertErr.message || '') + (insertErr.code || '');
      const isDuplicate =
        errText.includes('23505') ||
        errText.includes('duplicate') ||
        errText.includes('unique') ||
        errText.includes('votes_one_per_user_per_poll');

      if (isDuplicate) {
        await supabase.from('votes').delete().eq('poll_id', pollId).eq('voter_id', activeVoterId);

        const retryInsert = await supabase.from('votes').insert([
          {
            poll_id: pollId,
            option_id: candidateId,
            voter_id: activeVoterId,
          },
        ]);

        if (!retryInsert.error) {
          insertErr = null;
        } else {
          const upsertRes = await supabase
            .from('votes')
            .upsert(
              [
                {
                  poll_id: pollId,
                  option_id: candidateId,
                  voter_id: activeVoterId,
                },
              ],
              { onConflict: 'poll_id,voter_id' }
            );

          if (!upsertRes.error) {
            insertErr = null;
          } else {
            // Last-resort fallback if RLS forbids both DELETE and UPDATE on public.votes
            const revoteUuid =
              typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `revote-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const fallbackRes = await supabase.from('votes').insert([
              {
                poll_id: pollId,
                option_id: candidateId,
                voter_id: revoteUuid,
              },
            ]);
            insertErr = fallbackRes.error;
            if (!insertErr) {
              activeVoterId = revoteUuid;
              try {
                const raw = localStorage.getItem(`vps_revote_uuids_${pollId}`);
                const prevArr = raw ? JSON.parse(raw) : [];
                const nextArr = Array.isArray(prevArr) ? [...prevArr, revoteUuid] : [revoteUuid];
                localStorage.setItem(`vps_revote_uuids_${pollId}`, JSON.stringify(nextArr.slice(-10)));
              } catch {}
            }
          }
        }
      }
    }

    if (insertErr) {
      return {
        success: false,
        message: `투표 DB 저장에 실패했습니다: ${insertErr.message}`,
      };
    }

    // Increment poll_options.vote_count if a DB trigger didn't already increment it
    const { data: afterOptData } = await supabase
      .from('poll_options')
      .select('vote_count')
      .eq('poll_id', pollId)
      .eq('id', candidateId)
      .maybeSingle();
    const afterCount = afterOptData ? Number(afterOptData.vote_count) || 0 : beforeCount;

    if (afterCount <= beforeCount) {
      const { error: updateError } = await supabase
        .from('poll_options')
        .update({ vote_count: afterCount + 1 })
        .eq('poll_id', pollId)
        .eq('id', candidateId);

      if (updateError) {
        return {
          success: false,
          message: `득표수 DB 갱신에 실패했습니다: ${updateError.message}`,
        };
      }
    }

    const now = new Date();
    const formattedTs = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${String(
      now.getHours()
    ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    saveLocalVoteCertificateRecord(pollId, {
      optionId: candidateId,
      timestamp: formattedTs,
      pollTitle: resolvedPoll?.title,
    });

    // d) Immediately SELECT latest vote_count list for this poll_id from public.poll_options
    const tallies: Record<string, number> = {};
    const { data: latestOptions } = await supabase
      .from('poll_options')
      .select('id, vote_count')
      .eq('poll_id', pollId);

    if (latestOptions) {
      latestOptions.forEach((row: any) => {
        tallies[String(row.id)] = Number(row.vote_count) || 0;
      });
    }

    return {
      success: true,
      message: '투표함에 투표용지가 성공적으로 투입되었습니다!',
      tallies,
    };
  } catch (err: any) {
    console.warn('[castVote exception]', err);
    return {
      success: false,
      message: '네트워크 오류로 투표가 DB에 저장되지 않았습니다. 다시 시도해주세요.',
    };
  }
}

export interface RealtimeOptionUpdatePayload {
  optionId: string;
  votes: number;
  symbolNumber?: number;
  party?: string;
  title?: string;
  subtitle?: string;
  badgeColor?: string;
  accentBg?: string;
  imageUrl?: string | null;
  hasImageField?: boolean;
}

function parseRealtimeOptionRow(row: any): RealtimeOptionUpdatePayload {
  const symbolNumber = Number(row.symbol_number ?? row.sort_order ?? row.symbolNumber) || undefined;
  const hasPartyOrSubtitle = row.party !== undefined || row.subtitle !== undefined;
  const parsedText = hasPartyOrSubtitle
    ? parseOptionPartyAndSubtitle(row.party, row.subtitle, symbolNumber || 1)
    : undefined;
  const hasImageField = 'image_url' in row || 'imageUrl' in row;
  const rawImg = row.image_url !== undefined ? row.image_url : row.imageUrl;
  const imageUrl =
    typeof rawImg === 'string' && rawImg.trim() ? rawImg.trim() : rawImg === null ? null : undefined;

  return {
    optionId: String(row.id),
    votes: Number(row.vote_count !== undefined ? row.vote_count : row.votes) || 0,
    ...(symbolNumber ? { symbolNumber } : {}),
    ...(parsedText ? { party: parsedText.party, subtitle: parsedText.subtitle } : {}),
    ...(typeof row.title === 'string' && row.title.trim() ? { title: row.title } : {}),
    ...(typeof row.badge_color === 'string' && row.badge_color
      ? { badgeColor: row.badge_color }
      : {}),
    ...(typeof row.accent_bg === 'string' && row.accent_bg ? { accentBg: row.accent_bg } : {}),
    hasImageField,
    imageUrl,
  };
}

/**
 * Standard subscribePollRealtime helper:
 * Subscribes strictly to Supabase DB postgres_changes on poll_options (no broadcast +1)
 */
export function subscribePollRealtime(
  pollId: string,
  onUpdate: (data: RealtimeOptionUpdatePayload) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const channelName = `realtime_poll_sub_${pollId}_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase.channel(channelName);

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'poll_options',
        filter: `poll_id=eq.${pollId}`,
      },
      (payload: any) => {
        const row = payload.new;
        if (row && row.id) {
          onUpdate(parseRealtimeOptionRow(row));
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

/**
 * Subscribes to ALL public.poll_options changes across every poll in real time
 * (used to keep Lobby cards and global allPolls state synchronized live)
 */
export function subscribeAllPollsRealtime(
  onOptionUpdate: (data: RealtimeOptionUpdatePayload & { pollId: string }) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const channelName = `realtime_all_polls_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase.channel(channelName);

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'poll_options',
      },
      (payload: any) => {
        const row = payload.new;
        if (row && row.id && row.poll_id) {
          onOptionUpdate({
            pollId: String(row.poll_id),
            ...parseRealtimeOptionRow(row),
          });
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

/**
 * Multiplayer Room Types and Synchronization
 */
export interface RemotePlayer {
  userId: string;
  nickname: string;
  avatarType: AvatarType;
  x: number;
  z: number;
  rotY: number;
  isMoving?: boolean;
  emoteId?: EmoteId;
  emoteEmoji?: string;
  emoteText?: string;
  emoteSeq?: number;
}

export interface PlayerMovePayload {
  userId: string;
  nickname?: string;
  avatarType?: AvatarType;
  x: number;
  z: number;
  rotY: number;
  isMoving: boolean;
}

export interface VoteCastPayload {
  userId: string;
  nickname: string;
  candidateId: string;
}

export interface EmotePayload {
  userId: string;
  nickname: string;
  emoteId: EmoteId;
  emoji: string;
  text: string;
  seq: number;
}

export interface PlayerStateInput {
  nickname?: string;
  avatarType?: AvatarType;
  x: number;
  z: number;
  rotY: number;
  isMoving: boolean;
}

export interface MultiplayerRoomHandle {
  channel: any;
  isSubscribed: () => boolean;
  sendPlayerState: (state: PlayerStateInput) => void;
  sendMove: {
    (
      x: number,
      z: number,
      rotY: number,
      isMoving: boolean,
      nickname?: string,
      avatarType?: AvatarType
    ): void;
    (state: PlayerStateInput): void;
  };
  updatePresence: (
    x: number,
    z: number,
    rotY: number,
    isMoving: boolean,
    nickname?: string,
    avatarType?: AvatarType
  ) => void;
  syncProfile: (state: PlayerStateInput) => void;
  broadcastVote: (nickname: string, candidateId: string) => void;
  sendEmote: (emoji: string, text: string, emoteId?: EmoteId) => void;
  leave: () => void;
}

export function getOfficialRoomChannelName(pollId: string, subChannelIndex: number = 1): string {
  const safeSub = Math.max(1, Math.floor(subChannelIndex) || 1);
  return `voteverse_room_${pollId}_ch${safeSub}`;
}

/**
 * Connect to polling station room using Supabase Presence & Broadcast
 * - Custom polls: voteverse_room_${pollId}
 * - Official polls: 100-user partitioned sub-channels voteverse_room_${pollId}_ch1, _ch2, ...
 *   (Prevents 3D scene overload while vote tallies remain aggregated across the poll_id)
 */
export function joinMultiplayerRoom(
  pollId: string,
  localPlayer: {
    userId: string;
    nickname: string;
    avatarType: AvatarType;
    x: number;
    z: number;
    rotY: number;
  },
  callbacks: {
    onPeerState: (peer: RemotePlayer) => void;
    onPeerLeave?: (userId: string) => void;
    onPresenceCount?: (count: number) => void;
    onVoteCast: (payload: VoteCastPayload) => void;
    onPeerEmote?: (payload: EmotePayload) => void;
    onConnectionChange?: (isConnected: boolean) => void;
    onSubChannelChange?: (subChannelIndex: number) => void;
  },
  options?: {
    isOfficial?: boolean;
    subChannelIndex?: number;
  }
): MultiplayerRoomHandle {
  if (!isSupabaseConfigured || !supabase) {
    callbacks.onConnectionChange?.(false);
    return {
      channel: null,
      isSubscribed: () => false,
      sendPlayerState: () => {},
      sendMove: () => {},
      updatePresence: () => {},
      syncProfile: () => {},
      broadcastVote: () => {},
      sendEmote: () => {},
      leave: () => {},
    };
  }

  let subscribed = false;
  let isDisposed = false;
  let activeEmoteBroadcast: {
    emoteId: EmoteId;
    emoji: string;
    text: string;
    seq: number;
    expiresAt: number;
  } | null = null;
  let emoteSeqCounter = 0;

  callbacks.onConnectionChange?.(false);
  const isOfficialRoom = Boolean(options?.isOfficial);
  let currentSubChannel = isOfficialRoom
    ? Math.max(1, options?.subChannelIndex || Math.floor(getLobbyPollPresenceCount(pollId) / 100) + 1)
    : 1;

  const getRoomName = (subIdx: number) =>
    isOfficialRoom ? getOfficialRoomChannelName(pollId, subIdx) : `voteverse_room_${pollId}`;

  const normalizePeer = (raw: any, fallbackKey?: string): RemotePlayer | null => {
    if (!raw && !fallbackKey) return null;
    const userId = String(raw?.userId || fallbackKey || '').trim();
    if (!userId || userId === localPlayer.userId) return null;

    const rawX = Number(raw?.x);
    const rawZ = Number(raw?.z);
    const rawRotY = Number(raw?.rotY);

    // Reject broadcast payloads with invalid/NaN coordinates so avatars never vanish
    if (raw?.x !== undefined && !Number.isFinite(rawX)) return null;
    if (raw?.z !== undefined && !Number.isFinite(rawZ)) return null;

    const hasEmoteSeq = Number.isFinite(Number(raw?.emoteSeq)) && Number(raw?.emoteSeq) > 0;
    const resolvedEmoteId = raw?.emoteId
      ? resolveEmoteId(raw.emoteId, raw.emoteText)
      : hasEmoteSeq
      ? resolveEmoteId(raw.emoteEmoji, raw.emoteText)
      : undefined;

    return {
      userId,
      nickname: typeof raw?.nickname === 'string' && raw.nickname.trim() ? raw.nickname : '선거인',
      avatarType: normalizeAvatarType(raw?.avatarType),
      x: Number.isFinite(rawX) ? rawX : -6.5,
      z: Number.isFinite(rawZ) ? rawZ : 0.5,
      rotY: Number.isFinite(rawRotY) ? rawRotY : 0,
      isMoving: Boolean(raw?.isMoving),
      ...(hasEmoteSeq && resolvedEmoteId
        ? {
            emoteId: resolvedEmoteId,
            emoteEmoji: typeof raw?.emoteEmoji === 'string' ? raw.emoteEmoji : undefined,
            emoteText: typeof raw?.emoteText === 'string' ? raw.emoteText : undefined,
            emoteSeq: Number(raw.emoteSeq),
          }
        : {}),
    };
  };

  let activeChannel: any = null;

  const attachChannel = (subIdx: number) => {
    if (isDisposed || !supabase) return;
    currentSubChannel = subIdx;
    callbacks.onSubChannelChange?.(subIdx);

    const roomChannelName = getRoomName(subIdx);
    const ch = supabase.channel(roomChannelName, {
      config: {
        broadcast: { self: false },
        presence: { key: localPlayer.userId },
      },
    });
    activeChannel = ch;

    const syncPresencePeers = () => {
      if (activeChannel !== ch) return;
      const state = ch.presenceState();
      const activeIds = new Set<string>();

      Object.entries(state).forEach(([key, items]: [string, any]) => {
        if (key === localPlayer.userId) return;
        if (Array.isArray(items) && items.length > 0) {
          const latest = items[items.length - 1];
          const peer = normalizePeer(latest, key);
          if (peer) {
            activeIds.add(peer.userId);
            callbacks.onPeerState(peer);
          }
        }
      });

      callbacks.onPresenceCount?.(activeIds.size + 1);
    };

    ch
      .on('presence', { event: 'sync' }, () => {
        syncPresencePeers();
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }: any) => {
        if (activeChannel !== ch) return;
        if (Array.isArray(newPresences)) {
          newPresences.forEach((item: any) => {
            const peer = normalizePeer(item, key);
            if (peer) callbacks.onPeerState(peer);
          });
        }
        syncPresencePeers();
      })
      .on('presence', { event: 'leave' }, () => {
        if (activeChannel !== ch) return;
        // Do NOT call onPeerLeave on Presence leave (Supabase emits leave on track updates/reconnects).
        // Only refresh presence count safely; actual avatar removal is driven by 'player_leave' broadcast or 12s timeout.
        const state = ch.presenceState();
        const activeIds = new Set<string>();
        Object.keys(state).forEach((k) => {
          if (k && k !== localPlayer.userId) activeIds.add(k);
        });
        callbacks.onPresenceCount?.(activeIds.size + 1);
      })
      .on('broadcast', { event: 'player_state' }, ({ payload }: any) => {
        if (activeChannel !== ch) return;
        const peer = normalizePeer(payload);
        if (peer) {
          callbacks.onPeerState(peer);
        }
      })
      .on('broadcast', { event: 'player_move' }, ({ payload }: any) => {
        if (activeChannel !== ch) return;
        const peer = normalizePeer(payload);
        if (peer) {
          callbacks.onPeerState(peer);
        }
      })
      .on('broadcast', { event: 'player_leave' }, ({ payload }: any) => {
        if (activeChannel !== ch) return;
        const leftId = String(payload?.userId || '').trim();
        if (leftId && leftId !== localPlayer.userId) {
          callbacks.onPeerLeave?.(leftId);
        }
      })
      .on('broadcast', { event: 'vote_cast' }, ({ payload }: any) => {
        if (activeChannel !== ch) return;
        if (payload) {
          callbacks.onVoteCast(payload);
        }
      })
      .on('broadcast', { event: 'player_emote' }, ({ payload }: any) => {
        if (activeChannel !== ch) return;
        if (payload && payload.userId && payload.userId !== localPlayer.userId) {
          const resolvedId = resolveEmoteId(payload.emoteId || payload.emoji, payload.text);
          callbacks.onPeerEmote?.({
            userId: String(payload.userId),
            nickname: typeof payload.nickname === 'string' ? payload.nickname : '선거인',
            emoteId: resolvedId,
            emoji: typeof payload.emoji === 'string' ? payload.emoji : '😊',
            text: typeof payload.text === 'string' ? payload.text : '',
            seq: Number.isFinite(Number(payload.seq)) ? Number(payload.seq) : Date.now(),
          });
        }
      })
      .subscribe(async (status) => {
        if (isDisposed || activeChannel !== ch) return;
        if (status === 'SUBSCRIBED') {
          // Official poll 100-user room overflow protection: hop to next _chN if 100 peers already occupy this sub-channel
          if (isOfficialRoom && subIdx < 20) {
            const existingState = ch.presenceState();
            const otherPeers = Object.keys(existingState).filter((k) => k && k !== localPlayer.userId);
            if (otherPeers.length >= 100) {
              subscribed = false;
              try {
                ch.untrack();
              } catch {}
              supabase?.removeChannel(ch);
              attachChannel(subIdx + 1);
              return;
            }
          }

          subscribed = true;
          callbacks.onConnectionChange?.(true);
          const safeX = Number.isFinite(Number(localPlayer.x)) ? Number(localPlayer.x) : -6.5;
          const safeZ = Number.isFinite(Number(localPlayer.z)) ? Number(localPlayer.z) : 0.5;
          const safeRotY = Number.isFinite(Number(localPlayer.rotY)) ? Number(localPlayer.rotY) : Math.PI;

          const initialPayload = {
            userId: localPlayer.userId,
            nickname: localPlayer.nickname,
            avatarType: normalizeAvatarType(localPlayer.avatarType),
            x: safeX,
            z: safeZ,
            rotY: safeRotY,
            isMoving: false,
          };

          // Call channel.track() ONCE on SUBSCRIBED (never during movement)
          try {
            await ch.track(initialPayload);
          } catch (err) {
            console.warn('[Supabase presence track error]', err);
          }

          try {
            await ch.send({
              type: 'broadcast',
              event: 'player_state',
              payload: initialPayload,
            });
          } catch (err) {
            console.warn('[Supabase initial broadcast error]', err);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          subscribed = false;
          callbacks.onConnectionChange?.(false);
        }
      });
  };

  attachChannel(currentSubChannel);

  const sendStateBroadcast = (state: PlayerStateInput) => {
    if (state.nickname && state.nickname.trim()) {
      localPlayer.nickname = state.nickname.trim();
    }
    if (state.avatarType) {
      localPlayer.avatarType = normalizeAvatarType(state.avatarType);
    }

    if (!subscribed || !activeChannel) return;
    const x = Number(state.x);
    const z = Number(state.z);
    const rotY = Number(state.rotY);

    // Block NaN coordinates from ever leaving the client
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      return;
    }

    const now = Date.now();
    if (activeEmoteBroadcast && activeEmoteBroadcast.expiresAt <= now) {
      activeEmoteBroadcast = null;
    }

    try {
      activeChannel.send({
        type: 'broadcast',
        event: 'player_state',
        payload: {
          userId: localPlayer.userId,
          nickname: localPlayer.nickname,
          avatarType: normalizeAvatarType(localPlayer.avatarType),
          x,
          z,
          rotY: Number.isFinite(rotY) ? rotY : 0,
          isMoving: Boolean(state.isMoving),
          ...(activeEmoteBroadcast
            ? {
                emoteId: activeEmoteBroadcast.emoteId,
                emoteEmoji: activeEmoteBroadcast.emoji,
                emoteText: activeEmoteBroadcast.text,
                emoteSeq: activeEmoteBroadcast.seq,
              }
            : {}),
        },
      });
    } catch {
      // silent fail on network glitch
    }
  };

  return {
    get channel() {
      return activeChannel;
    },
    isSubscribed: () => subscribed,
    sendPlayerState: (state: PlayerStateInput) => {
      sendStateBroadcast(state);
    },
    sendMove: (
      arg1: number | PlayerStateInput,
      arg2?: number,
      arg3?: number,
      arg4?: boolean,
      arg5?: string,
      arg6?: AvatarType
    ) => {
      if (typeof arg1 === 'object' && arg1 !== null) {
        sendStateBroadcast(arg1);
      } else {
        sendStateBroadcast({
          x: Number(arg1),
          z: Number(arg2),
          rotY: Number(arg3),
          isMoving: Boolean(arg4),
          nickname: arg5,
          avatarType: arg6,
        });
      }
    },
    // Never call channel.track() during movement; route safely to Broadcast player_state
    updatePresence: (
      x: number,
      z: number,
      rotY: number,
      isMoving: boolean,
      nickname?: string,
      avatarType?: AvatarType
    ) => {
      sendStateBroadcast({
        x,
        z,
        rotY,
        isMoving,
        nickname,
        avatarType,
      });
    },
    // Immediate profile hot-swap without reconnecting channel: broadcasts player_state + refreshes Presence snapshot once
    syncProfile: (state: PlayerStateInput) => {
      sendStateBroadcast(state);
      if (!subscribed || !activeChannel) return;
      const safeX = Number.isFinite(Number(state.x)) ? Number(state.x) : -6.5;
      const safeZ = Number.isFinite(Number(state.z)) ? Number(state.z) : 0.5;
      const safeRotY = Number.isFinite(Number(state.rotY)) ? Number(state.rotY) : 0;
      try {
        activeChannel.track({
          userId: localPlayer.userId,
          nickname: localPlayer.nickname,
          avatarType: normalizeAvatarType(localPlayer.avatarType),
          x: safeX,
          z: safeZ,
          rotY: safeRotY,
          isMoving: Boolean(state.isMoving),
        });
      } catch {
        // silent fail
      }
    },
    broadcastVote: (nickname: string, candidateId: string) => {
      if (!subscribed || !activeChannel) return;
      try {
        activeChannel.send({
          type: 'broadcast',
          event: 'vote_cast',
          payload: {
            userId: localPlayer.userId,
            nickname,
            candidateId,
          },
        });
      } catch {
        // silent fail
      }
    },
    sendEmote: (emoji: string, text: string, explicitId?: EmoteId) => {
      if (!subscribed || !activeChannel) return;
      const emoteId = resolveEmoteId(emoji, text, explicitId);
      const seq = Date.now() * 1000 + (++emoteSeqCounter % 1000);
      activeEmoteBroadcast = {
        emoteId,
        emoji,
        text,
        seq,
        expiresAt: Date.now() + 2600,
      };
      try {
        activeChannel.send({
          type: 'broadcast',
          event: 'player_emote',
          payload: {
            userId: localPlayer.userId,
            nickname: localPlayer.nickname,
            emoteId,
            emoji,
            text,
            seq,
          },
        });
      } catch {
        // silent fail
      }
    },
    leave: () => {
      isDisposed = true;
      if (subscribed && activeChannel) {
        try {
          activeChannel.send({
            type: 'broadcast',
            event: 'player_leave',
            payload: { userId: localPlayer.userId },
          });
        } catch {}
      }
      subscribed = false;
      callbacks.onConnectionChange?.(false);
      if (activeChannel) {
        try {
          activeChannel.untrack();
        } catch {}
        supabase?.removeChannel(activeChannel);
        activeChannel = null;
      }
    },
  };
}

/**
 * ---------------------------------------------------------------------------
 * Guestbook DB & Realtime Integration (public.guestbook)
 * ---------------------------------------------------------------------------
 */
export interface GuestbookMessage {
  id: string;
  poll_id: string;
  user_id?: string;
  display_name: string;
  message: string;
  created_at: string;
}

/**
 * Fetch guestbook entries from public.guestbook ordered by created_at DESC
 */
export async function fetchGuestbook(pollId: string): Promise<GuestbookMessage[]> {
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from('guestbook')
      .select('id, poll_id, display_name, message, created_at')
      .eq('poll_id', pollId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.warn('[fetchGuestbook error]', error.message);
      return [];
    }

    if (!data) return [];

    return data.map((row: any) => ({
      id: String(row.id),
      poll_id: row.poll_id || pollId,
      display_name: row.display_name || '선거인',
      message: row.message || '',
      created_at: row.created_at || new Date().toISOString(),
    }));
  } catch (err) {
    console.warn('[fetchGuestbook exception]', err);
    return [];
  }
}

/**
 * Post a new guestbook entry to public.guestbook after ensuring anonymous auth
 */
export async function postGuestbookMessage(
  pollId: string,
  displayName: string,
  message: string
): Promise<{ success: boolean; data?: GuestbookMessage; error?: string }> {
  const trimmedMsg = message.trim();
  const trimmedName = (displayName || '선거인').trim();
  if (!trimmedMsg) {
    return { success: false, error: '내용을 입력해 주세요.' };
  }

  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: '실시간 데이터베이스가 연결되어 있지 않습니다.' };
  }

  try {
    let userId: string | null = await ensureAnonymousAuth();
    if (!userId) {
      try {
        const { data: userData } = await supabase.auth.getUser();
        userId = userData?.user?.id || null;
      } catch {
        userId = null;
      }
    }

    const { data, error } = await supabase
      .from('guestbook')
      .insert([
        {
          poll_id: pollId,
          user_id: userId || null,
          display_name: trimmedName,
          message: trimmedMsg,
        },
      ])
      .select('id, poll_id, user_id, display_name, message, created_at')
      .single();

    if (error) {
      console.warn('[postGuestbookMessage insert error]', error.message);
      return { success: false, error: error.message };
    }

    const created: GuestbookMessage = data
      ? {
          id: String(data.id),
          poll_id: data.poll_id || pollId,
          user_id: data.user_id ?? undefined,
          display_name: data.display_name || trimmedName,
          message: data.message || trimmedMsg,
          created_at: data.created_at || new Date().toISOString(),
        }
      : {
          id: 'gb_' + Date.now().toString(36),
          poll_id: pollId,
          user_id: userId || undefined,
          display_name: trimmedName,
          message: trimmedMsg,
          created_at: new Date().toISOString(),
        };

    return { success: true, data: created };
  } catch (err: any) {
    console.warn('[postGuestbookMessage exception]', err);
    return { success: false, error: err?.message || '방명록 등록 중 오류가 발생했습니다.' };
  }
}

/**
 * Subscribe to real-time INSERT events on public.guestbook for a specific poll
 */
export function subscribeGuestbookRealtime(
  pollId: string,
  onNewMessage: (entry: GuestbookMessage) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const channelName = `realtime_guestbook_${pollId}_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase.channel(channelName);

  channel
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'guestbook',
        filter: `poll_id=eq.${pollId}`,
      },
      (payload: any) => {
        const row = payload.new;
        if (row && row.id && (!row.poll_id || row.poll_id === pollId)) {
          onNewMessage({
            id: String(row.id),
            poll_id: row.poll_id || pollId,
            user_id: row.user_id,
            display_name: row.display_name || '선거인',
            message: row.message || '',
            created_at: row.created_at || new Date().toISOString(),
          });
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

/**
 * ---------------------------------------------------------------------------
 * Immediate Poll Close & Realtime Poll Metadata Sync
 * ---------------------------------------------------------------------------
 */
export function verifyPollOperatorPin(
  inputPin: string,
  poll?: Pick<PollStation, 'adminPin'> | null
): boolean {
  const trimmed = (inputPin || '').trim();
  if (!trimmed) return false;
  const pollPin = (poll?.adminPin || '').trim();
  if (pollPin && trimmed === pollPin) return true;
  if (verifyMasterAdminPin(trimmed)) return true;
  return false;
}

export async function closePollNow(
  pollId: string,
  pollData?: PollStation,
  options?: { adminPin?: string; isMasterAdmin?: boolean }
): Promise<{ success: boolean; expiresAt: number; dbSynced: boolean; error?: string }> {
  const isOfficialTarget =
    isProtectedOfficialPoll(pollData) || OFFICIAL_PRESET_POLL_IDS.has(pollId);
  const masterAuthorized =
    Boolean(options?.isMasterAdmin) ||
    isMasterAdminModeActive() ||
    verifyMasterAdminPin(options?.adminPin || '');

  // 1. Protect the 3 official preset polls from normal users (Master Admin allowed)
  if (isOfficialTarget && !masterAuthorized) {
    return {
      success: false,
      expiresAt: pollData?.expiresAt || Date.now(),
      dbSynced: false,
      error: '공식 투표소는 마스터 운영자 모드에서만 마감 시간을 변경하거나 마감할 수 있습니다.',
    };
  }

  // 2. Verify creator ownership, Master Admin Mode, or matching admin PIN
  const authUid = await ensureAnonymousAuth();
  const resolvedPoll: PollStation =
    pollData ||
    getAllPolls().find((p) => p.id === pollId) ||
    PRESET_POLLS.find((p) => p.id === pollId) ||
    ({ id: pollId, title: '', description: '', category: 'public', candidates: [], createdAt: '' } as PollStation);

  const pinMatched = !isOfficialTarget && verifyPollOperatorPin(options?.adminPin || '', resolvedPoll);
  if (pinMatched) {
    unlockPollAdminSession(pollId);
  }

  const authorized =
    masterAuthorized || pinMatched || isPollOwnerOrAdmin(resolvedPoll, authUid);
  if (!authorized) {
    return {
      success: false,
      expiresAt: resolvedPoll.expiresAt || Date.now(),
      dbSynced: false,
      error: '개설자(방장) 또는 관리자 비밀번호 인증을 거친 경우에만 투표를 마감할 수 있습니다.',
    };
  }

  const closedAt = Date.now();
  const closedIso = new Date(closedAt).toISOString();

  // Persist locally immediately so UI reflects closed status even offline / RLS-restricted
  setClosedPollOverride(pollId, closedAt);
  savePoll({
    ...resolvedPoll,
    isPermanent: false,
    expiresAt: closedAt,
  });

  if (!isSupabaseConfigured || !supabase) {
    return { success: true, expiresAt: closedAt, dbSynced: false };
  }

  let dbSynced = false;
  let errorMsg: string | undefined;

  try {
    if (pollData) {
      await ensurePollAndOptionsExist(pollData);
    }

    const encodedClosedDesc = encodePollDescriptionWithTheme(
      resolvedPoll.description || '',
      resolvedPoll.theme,
      pollId,
      {
        resultVisibility: normalizeResultVisibility(resolvedPoll.resultVisibility),
        isPermanent: false,
      }
    );

    const { error } = await supabase
      .from('polls')
      .update({
        expires_at: closedIso,
        description: encodedClosedDesc,
      })
      .eq('id', pollId);

    if (!error) {
      dbSynced = true;
    } else {
      errorMsg = error.message;
      console.warn('[closePollNow DB update warning]', error.message);
    }

    // Broadcast immediate close event across tabs/clients
    const metaChannel = supabase.channel('voteverse_polls_meta_tx');
    metaChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await metaChannel.send({
            type: 'broadcast',
            event: 'poll_closed',
            payload: { pollId, expiresAt: closedAt },
          });
        } catch {
          // ignore
        } finally {
          setTimeout(() => {
            supabase?.removeChannel(metaChannel);
          }, 500);
        }
      }
    });
  } catch (err: any) {
    errorMsg = err?.message;
    console.warn('[closePollNow exception]', err);
  }

  return { success: true, expiresAt: closedAt, dbSynced, error: errorMsg };
}

/**
 * Reopens an already-closed poll immediately so voters can vote again,
 * either extending to a new future deadline (default 24h) or switching to permanent operation.
 */
export async function reopenPollNow(
  pollId: string,
  pollData?: PollStation,
  options?: {
    adminPin?: string;
    isMasterAdmin?: boolean;
    durationHours?: number;
    makePermanent?: boolean;
    targetExpiresAt?: number;
  }
): Promise<{
  success: boolean;
  isPermanent: boolean;
  expiresAt?: number;
  durationHours: number;
  dbSynced: boolean;
  error?: string;
}> {
  const isOfficialTarget =
    isProtectedOfficialPoll(pollData) || OFFICIAL_PRESET_POLL_IDS.has(pollId);
  const masterAuthorized =
    Boolean(options?.isMasterAdmin) ||
    isMasterAdminModeActive() ||
    verifyMasterAdminPin(options?.adminPin || '');

  if (isOfficialTarget && !masterAuthorized) {
    return {
      success: false,
      isPermanent: false,
      expiresAt: pollData?.expiresAt,
      durationHours: pollData?.durationHours || 24,
      dbSynced: false,
      error: '공식 투표소는 마스터 운영자 모드에서만 마감을 해제할 수 있습니다.',
    };
  }

  const authUid = await ensureAnonymousAuth();
  const resolvedPoll: PollStation =
    pollData ||
    getAllPolls().find((p) => p.id === pollId) ||
    PRESET_POLLS.find((p) => p.id === pollId) ||
    ({ id: pollId, title: '', description: '', category: 'public', candidates: [], createdAt: '' } as PollStation);

  const pinMatched = !isOfficialTarget && verifyPollOperatorPin(options?.adminPin || '', resolvedPoll);
  if (pinMatched) {
    unlockPollAdminSession(pollId);
  }

  const authorized =
    masterAuthorized || pinMatched || isPollOwnerOrAdmin(resolvedPoll, authUid);
  if (!authorized) {
    return {
      success: false,
      isPermanent: false,
      expiresAt: resolvedPoll.expiresAt,
      durationHours: resolvedPoll.durationHours || 24,
      dbSynced: false,
      error: '개설자(방장) 또는 관리자 비밀번호 인증 후 마감을 해제할 수 있습니다.',
    };
  }

  const nextIsPermanent = Boolean(options?.makePermanent);
  const nextDurationHours =
    options?.durationHours && Number.isFinite(options.durationHours) && options.durationHours > 0
      ? options.durationHours
      : Math.max(1, Number(resolvedPoll.durationHours) || 24);

  const nextExpiresAt = nextIsPermanent
    ? undefined
    : options?.targetExpiresAt && options.targetExpiresAt > Date.now()
    ? options.targetExpiresAt
    : Date.now() + nextDurationHours * 3600 * 1000;

  clearClosedPollOverride(pollId);
  savePoll({
    ...resolvedPoll,
    isPermanent: nextIsPermanent,
    expiresAt: nextExpiresAt,
    durationHours: nextDurationHours,
  });

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: true,
      isPermanent: nextIsPermanent,
      expiresAt: nextExpiresAt,
      durationHours: nextDurationHours,
      dbSynced: false,
    };
  }

  let dbSynced = false;
  let errorMsg: string | undefined;

  try {
    if (pollData) {
      await ensurePollAndOptionsExist(pollData);
    }

    const encodedReopenedDesc = encodePollDescriptionWithTheme(
      resolvedPoll.description || '',
      resolvedPoll.theme,
      pollId,
      {
        resultVisibility: normalizeResultVisibility(resolvedPoll.resultVisibility),
        isPermanent: nextIsPermanent,
      }
    );

    const { error } = await supabase
      .from('polls')
      .update({
        expires_at: nextIsPermanent ? null : new Date(nextExpiresAt!).toISOString(),
        duration_hours: Math.max(1, Math.round(nextDurationHours)),
        description: encodedReopenedDesc,
      })
      .eq('id', pollId);

    if (!error) {
      dbSynced = true;
    } else {
      errorMsg = error.message;
      console.warn('[reopenPollNow DB update warning]', error.message);
    }

    const metaChannel = supabase.channel('voteverse_polls_meta_tx');
    metaChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await metaChannel.send({
            type: 'broadcast',
            event: 'poll_reopened',
            payload: {
              pollId,
              isPermanent: nextIsPermanent,
              expiresAt: nextIsPermanent ? null : nextExpiresAt,
              durationHours: nextDurationHours,
            },
          });
        } catch {
          // ignore
        } finally {
          setTimeout(() => {
            supabase?.removeChannel(metaChannel);
          }, 500);
        }
      }
    });
  } catch (err: any) {
    errorMsg = err?.message;
    console.warn('[reopenPollNow exception]', err);
  }

  return {
    success: true,
    isPermanent: nextIsPermanent,
    expiresAt: nextExpiresAt,
    durationHours: nextDurationHours,
    dbSynced,
    error: errorMsg,
  };
}

export interface UpdatePollCandidatesOptions {
  adminPin?: string;
  basePoll?: PollStation;
  isMasterAdmin?: boolean;
  deletedPhotoIds?: string[];
  pollMeta?: {
    title?: string;
    description?: string;
    theme?: PollTheme;
    category?: 'public' | 'private';
    accessCode?: string;
    adminPin?: string;
    maxVoters?: number;
    isPermanent?: boolean;
    expiresAt?: number | null;
    durationHours?: number;
    resultVisibility?: ResultVisibility;
  };
}

export interface PollMetaRealtimePayload {
  title?: string;
  description?: string;
  theme?: PollTheme;
  category?: PollStation['category'];
  maxVoters?: number;
  isPermanent?: boolean;
  expiresAt?: number | null;
  durationHours?: number;
  resultVisibility?: ResultVisibility;
}

export interface SavedPollMetaSnapshot {
  title: string;
  description: string;
  theme: PollTheme;
  category: PollStation['category'];
  accessCode?: string;
  adminPin?: string;
  maxVoters: number;
  isPermanent: boolean;
  expiresAt?: number;
  durationHours: number;
  resultVisibility: ResultVisibility;
}

/**
 * Updates all poll creation/management settings (title, description, theme, deadline/permanent/reopen,
 * max_voters, result_visibility, public/private category & access_code, admin_pin) and candidate
 * photos/posters, colors, titles, party/genre, synopses, and symbol ordering in DB polls & poll_options
 * while 100% preserving every existing candidate's vote_count.
 * Official polls require active Master Operator authentication.
 */
export async function updatePollCandidates(
  pollId: string,
  updatedCandidates: Candidate[],
  options?: UpdatePollCandidatesOptions
): Promise<{
  success: boolean;
  candidates: Candidate[];
  pollMeta?: SavedPollMetaSnapshot;
  error?: string;
}> {
  const trimmedPollId = (pollId || '').trim();
  if (!trimmedPollId) {
    return { success: false, candidates: updatedCandidates, error: '유효하지 않은 투표소 ID입니다.' };
  }

  if (!updatedCandidates || updatedCandidates.length < 2) {
    return {
      success: false,
      candidates: updatedCandidates || [],
      error: '최소 2개 이상의 후보가 필요합니다.',
    };
  }

  const isOfficialTarget =
    isProtectedOfficialPoll(options?.basePoll) || OFFICIAL_PRESET_POLL_IDS.has(trimmedPollId);
  const masterAuthorized =
    Boolean(options?.isMasterAdmin) ||
    isMasterAdminModeActive() ||
    verifyMasterAdminPin(options?.adminPin || '');

  if (isOfficialTarget && !masterAuthorized) {
    return {
      success: false,
      candidates: updatedCandidates,
      error: '공식 투표소는 마스터 운영자 모드에서만 수정할 수 있습니다.',
    };
  }

  const authUid = await ensureAnonymousAuth();
  const resolvedPoll: PollStation | undefined =
    options?.basePoll ||
    getAllPolls().find((p) => p.id === trimmedPollId) ||
    PRESET_POLLS.find((p) => p.id === trimmedPollId);

  if (!isOfficialTarget) {
    const pinMatched = verifyPollOperatorPin(options?.adminPin || '', resolvedPoll);
    if (pinMatched) {
      unlockPollAdminSession(trimmedPollId);
    }

    const authorized =
      masterAuthorized ||
      pinMatched ||
      (resolvedPoll ? isPollOwnerOrAdmin(resolvedPoll, authUid) : false);
    if (!authorized) {
      return {
        success: false,
        candidates: updatedCandidates,
        error: '개설자 관리 비밀번호(숫자 4자리) 인증 후 투표소 및 후보를 수정할 수 있습니다.',
      };
    }
  }

  // Fetch authoritative live vote_count map from DB so existing tallies are NEVER reset on save
  const existingVoteCounts = new Map<string, number>();
  const existingDbIds = new Set<string>();
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: existingRows } = await supabase
        .from('poll_options')
        .select('id, vote_count')
        .eq('poll_id', trimmedPollId);
      (existingRows || []).forEach((row: any) => {
        const idStr = String(row.id);
        existingDbIds.add(idStr);
        existingVoteCounts.set(idStr, Number(row.vote_count) || 0);
      });
    } catch (err) {
      console.warn('[updatePollCandidates fetch existing counts warning]', err);
    }
  }

  const DEFAULT_BADGES = [
    'rose',
    'blue',
    'emerald',
    'amber',
    'purple',
    'indigo',
    'teal',
    'orange',
    'cyan',
    'pink',
  ];
  const DEFAULT_ACCENTS = [
    '#f43f5e',
    '#3b82f6',
    '#10b981',
    '#f59e0b',
    '#8b5cf6',
    '#6366f1',
    '#14b8a6',
    '#f97316',
    '#06b6d4',
    '#ec4899',
  ];

  const deletedInputSet = new Set(options?.deletedPhotoIds || []);
  const explicitDeletedFinalIds = new Set<string>();

  const normalizedCandidates: Candidate[] = updatedCandidates.map((c, idx) => {
    const symbolNumber = idx + 1;
    const candidateId =
      c.id && c.id.trim()
        ? c.id.trim()
        : `${trimmedPollId}-c${symbolNumber}-${Date.now().toString(36)}`;
    const preservedVotes = existingVoteCounts.has(candidateId)
      ? existingVoteCounts.get(candidateId)!
      : Number(c.votes) || 0;
    const cleanTitle = (c.title || '').trim() || `후보 ${symbolNumber}`;
    const cleanParty = (c.party || '').trim() || `기호 ${symbolNumber}번`;
    const cleanSubtitle = (c.subtitle ?? c.description ?? '').trim();

    const isPhotoDeleted =
      (c.id && deletedInputSet.has(c.id)) ||
      deletedInputSet.has(candidateId) ||
      isDeletedImageSentinel(c.imageUrl);

    const cleanImageUrl = isPhotoDeleted ? undefined : sanitizeCandidateImageUrl(c.imageUrl);
    const cleanImageCrop = isPhotoDeleted || cleanImageUrl ? undefined : c.imageCrop;

    if (isPhotoDeleted && !cleanImageUrl) {
      explicitDeletedFinalIds.add(candidateId);
    }

    return {
      ...c,
      id: candidateId,
      symbolNumber,
      party: cleanParty,
      title: cleanTitle,
      subtitle: cleanSubtitle,
      description: cleanSubtitle,
      badgeColor: c.badgeColor || DEFAULT_BADGES[idx % DEFAULT_BADGES.length],
      accentBg: c.accentBg || DEFAULT_ACCENTS[idx % DEFAULT_ACCENTS.length],
      votes: preservedVotes,
      imageUrl: cleanImageUrl,
      imageCrop: cleanImageCrop,
    };
  });

  const metaInput = options?.pollMeta;

  const nextTitle =
    (metaInput?.title !== undefined ? metaInput.title.trim() : resolvedPoll?.title) ||
    resolvedPoll?.title ||
    '투표소';
  const nextDescription =
    metaInput?.description !== undefined
      ? metaInput.description.trim()
      : resolvedPoll?.description ?? '';
  const nextTheme = normalizePollTheme(
    metaInput?.theme ?? resolvedPoll?.theme,
    trimmedPollId
  );

  const requestedPrivate =
    metaInput?.category !== undefined
      ? metaInput.category === 'private'
      : resolvedPoll?.category === 'private';

  const nextCategory: PollStation['category'] = requestedPrivate
    ? 'private'
    : 'public';

  const nextAccessCode = requestedPrivate
    ? (metaInput?.accessCode !== undefined
        ? metaInput.accessCode.trim()
        : resolvedPoll?.accessCode) || undefined
    : undefined;

  const nextAdminPin = !isOfficialTarget
    ? (metaInput?.adminPin !== undefined
        ? metaInput.adminPin.trim()
        : resolvedPoll?.adminPin) || undefined
    : undefined;

  const rawMaxVoters =
    metaInput?.maxVoters !== undefined ? Number(metaInput.maxVoters) : Number(resolvedPoll?.maxVoters);
  const nextMaxVoters =
    Number.isFinite(rawMaxVoters) && rawMaxVoters >= 1
      ? Math.min(UNLIMITED_MAX_VOTERS, Math.round(rawMaxVoters))
      : 100;

  const nextIsPermanent =
    metaInput?.isPermanent !== undefined
      ? Boolean(metaInput.isPermanent)
      : resolvedPoll
      ? isPollPermanent(resolvedPoll)
      : false;

  const nextExpiresAt: number | undefined = nextIsPermanent
    ? undefined
    : metaInput?.expiresAt !== undefined
    ? metaInput.expiresAt === null
      ? undefined
      : Number(metaInput.expiresAt)
    : resolvedPoll?.expiresAt;

  const nextDurationHours =
    metaInput?.durationHours !== undefined &&
    Number.isFinite(metaInput.durationHours) &&
    metaInput.durationHours > 0
      ? metaInput.durationHours
      : resolvedPoll?.durationHours || 24;

  const nextResultVisibility = normalizeResultVisibility(
    metaInput?.resultVisibility ?? resolvedPoll?.resultVisibility
  );

  // Sync local closed-override registry with the saved schedule
  if (nextIsPermanent || (typeof nextExpiresAt === 'number' && nextExpiresAt > Date.now())) {
    clearClosedPollOverride(trimmedPollId);
  } else if (typeof nextExpiresAt === 'number' && nextExpiresAt <= Date.now()) {
    setClosedPollOverride(trimmedPollId, nextExpiresAt);
  }

  const savedMetaSnapshot: SavedPollMetaSnapshot = {
    title: nextTitle,
    description: nextDescription,
    theme: nextTheme,
    category: nextCategory,
    accessCode: nextAccessCode,
    adminPin: nextAdminPin,
    maxVoters: nextMaxVoters,
    isPermanent: nextIsPermanent,
    expiresAt: nextExpiresAt,
    durationHours: nextDurationHours,
    resultVisibility: nextResultVisibility,
  };

  // Persist locally immediately (updates official overrides / custom polls & vps_candidate_posters_v1)
  if (resolvedPoll) {
    savePoll(
      {
        ...resolvedPoll,
        title: nextTitle,
        description: nextDescription,
        theme: nextTheme,
        category: nextCategory,
        accessCode: nextAccessCode,
        adminPin: nextAdminPin,
        maxVoters: nextMaxVoters,
        isPermanent: nextIsPermanent,
        expiresAt: nextExpiresAt,
        durationHours: nextDurationHours,
        resultVisibility: nextResultVisibility,
        candidates: normalizedCandidates,
      },
      normalizedCandidates.map((c) => ({
        id: c.id,
        imageUrl: c.imageUrl,
        photoDeleted: explicitDeletedFinalIds.has(c.id),
      }))
    );
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: true,
      candidates: normalizedCandidates,
      pollMeta: savedMetaSnapshot,
    };
  }

  try {
    if (resolvedPoll) {
      await ensurePollAndOptionsExist({
        ...resolvedPoll,
        title: nextTitle,
        description: nextDescription,
        theme: nextTheme,
        category: nextCategory,
        accessCode: nextAccessCode,
        adminPin: nextAdminPin,
        maxVoters: nextMaxVoters,
        isPermanent: nextIsPermanent,
        expiresAt: nextExpiresAt,
        durationHours: nextDurationHours,
        resultVisibility: nextResultVisibility,
        candidates: normalizedCandidates,
      });
    }

    // Encode theme + resultVisibility + permanent/timed tags into description so base-only DB schemas preserve all settings seamlessly
    const encodedDesc = encodePollDescriptionWithTheme(
      nextDescription,
      nextTheme,
      trimmedPollId,
      {
        resultVisibility: nextResultVisibility,
        isPermanent: nextIsPermanent,
      }
    );

    const dbCategory = requestedPrivate
      ? 'private'
      : isOfficialTarget
      ? 'official'
      : 'public';

    const corePollUpdate: Record<string, any> = {
      title: nextTitle,
      description: encodedDesc,
      category: dbCategory,
      max_voters: nextMaxVoters,
      duration_hours: Math.max(1, Math.round(nextDurationHours || 24)),
      expires_at: nextIsPermanent
        ? null
        : nextExpiresAt
        ? new Date(nextExpiresAt).toISOString()
        : null,
    };

    const fullPollUpdate: Record<string, any> = {
      ...corePollUpdate,
      result_visibility: nextResultVisibility,
      access_code: requestedPrivate ? nextAccessCode || null : null,
      ...(!isOfficialTarget && nextAdminPin ? { admin_pin: nextAdminPin } : {}),
    };

    const isMissingPollColErr = (err: any) =>
      Boolean(
        err &&
          (err.code === '42703' ||
            err.code === 'PGRST204' ||
            (err.message || '').includes('admin_pin') ||
            (err.message || '').includes('result_visibility') ||
            (err.message || '').includes('access_code'))
      );

    let pollUpdateRes = await supabase
      .from('polls')
      .update(fullPollUpdate)
      .eq('id', trimmedPollId);

    if (pollUpdateRes.error && isMissingPollColErr(pollUpdateRes.error)) {
      const { admin_pin: _ap, ...withoutAdminPin } = fullPollUpdate;
      pollUpdateRes = await supabase
        .from('polls')
        .update(withoutAdminPin)
        .eq('id', trimmedPollId);

      if (pollUpdateRes.error && isMissingPollColErr(pollUpdateRes.error)) {
        const { result_visibility: _rv, ...withoutVisibility } = withoutAdminPin;
        pollUpdateRes = await supabase
          .from('polls')
          .update(withoutVisibility)
          .eq('id', trimmedPollId);
      }

      if (pollUpdateRes.error) {
        pollUpdateRes = await supabase
          .from('polls')
          .update(corePollUpdate)
          .eq('id', trimmedPollId);
      }
    } else if (pollUpdateRes.error) {
      // Fallback for stricter category CHECK constraints (e.g. 'official' vs 'public')
      pollUpdateRes = await supabase
        .from('polls')
        .update({
          ...corePollUpdate,
          category: requestedPrivate ? 'private' : 'public',
        })
        .eq('id', trimmedPollId);

      if (pollUpdateRes.error) {
        pollUpdateRes = await supabase
          .from('polls')
          .update({
            title: nextTitle,
            description: encodedDesc,
          })
          .eq('id', trimmedPollId);
      }
    }

    if (pollUpdateRes.error) {
      console.warn('[updatePollCandidates polls update warning]', pollUpdateRes.error.message);
    }

    // Delete any removed option rows (only IDs no longer present; kept options & their votes stay intact)
    const keepIdSet = new Set(normalizedCandidates.map((c) => c.id));
    const removedIds = Array.from(existingDbIds).filter((id) => !keepIdSet.has(id));
    if (removedIds.length > 0) {
      const delRes = await supabase
        .from('poll_options')
        .delete()
        .eq('poll_id', trimmedPollId)
        .in('id', removedIds);
      if (delRes.error) {
        await supabase
          .from('votes')
          .delete()
          .eq('poll_id', trimmedPollId)
          .in('option_id', removedIds);
        await supabase
          .from('poll_options')
          .delete()
          .eq('poll_id', trimmedPollId)
          .in('id', removedIds);
      }
    }

    const optionRows = normalizedCandidates.map((c, idx) => ({
      id: c.id,
      poll_id: trimmedPollId,
      symbol_number: idx + 1,
      sort_order: idx + 1,
      party: c.party || `기호 ${idx + 1}번`,
      title: c.title,
      subtitle: formatDbOptionSubtitle(c.party, c.subtitle, idx + 1),
      badge_color: c.badgeColor || 'blue',
      accent_bg: c.accentBg || '#3b82f6',
      vote_count: c.votes,
      image_url: explicitDeletedFinalIds.has(c.id)
        ? DELETED_IMAGE_SENTINEL
        : c.imageUrl || null,
    }));

    const { error: upsertErr } = await upsertPollOptionsSafe(optionRows);
    if (upsertErr) {
      return {
        success: false,
        candidates: normalizedCandidates,
        error: `후보 정보 DB 저장 중 오류가 발생했습니다: ${upsertErr.message}`,
      };
    }

    const hydratedResult =
      resolvedPoll && trimmedPollId === FEATURED_CINEMA_POLL_ID
        ? hydrateFeaturedCinemaPollDefaults({
            ...resolvedPoll,
            title: nextTitle,
            description: nextDescription,
            theme: nextTheme,
            candidates: normalizedCandidates,
          }).candidates
        : normalizedCandidates;

    // Broadcast immediate candidate/poster & safe public metadata refresh to all active rooms & lobbies
    const metaChannel = supabase.channel('voteverse_polls_meta_tx');
    metaChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await metaChannel.send({
            type: 'broadcast',
            event: 'poll_candidates_updated',
            payload: {
              pollId: trimmedPollId,
              candidates: hydratedResult,
              title: nextTitle,
              description: nextDescription,
              theme: nextTheme,
              category: nextCategory,
              maxVoters: nextMaxVoters,
              isPermanent: nextIsPermanent,
              expiresAt: nextIsPermanent ? null : nextExpiresAt ?? null,
              durationHours: nextDurationHours,
              resultVisibility: nextResultVisibility,
            },
          });
        } catch {
          // ignore broadcast glitch
        } finally {
          setTimeout(() => {
            supabase?.removeChannel(metaChannel);
          }, 500);
        }
      }
    });

    return {
      success: true,
      candidates: hydratedResult,
      pollMeta: savedMetaSnapshot,
    };
  } catch (err: any) {
    console.warn('[updatePollCandidates exception]', err);
    return {
      success: false,
      candidates: normalizedCandidates,
      error: err?.message || '투표소 업데이트 중 네트워크 오류가 발생했습니다.',
    };
  }
}

/**
 * Resets all vote records (`public.votes`) and resets every candidate's `vote_count` to 0
 * for the target poll (`public.poll_options`).
 * Official polls require active Master Operator authentication.
 */
export async function resetPollVotesToZero(
  pollId: string,
  basePoll?: PollStation,
  options?: { adminPin?: string; isMasterAdmin?: boolean }
): Promise<{ success: boolean; candidates: Candidate[]; error?: string }> {
  const trimmedPollId = (pollId || '').trim();
  const resolvedPoll =
    basePoll ||
    getAllPolls().find((p) => p.id === trimmedPollId) ||
    PRESET_POLLS.find((p) => p.id === trimmedPollId);

  if (!trimmedPollId || !resolvedPoll) {
    return { success: false, candidates: [], error: '유효하지 않은 투표소입니다.' };
  }

  const isOfficialTarget =
    isProtectedOfficialPoll(resolvedPoll) || OFFICIAL_PRESET_POLL_IDS.has(trimmedPollId);
  const masterAuthorized =
    Boolean(options?.isMasterAdmin) ||
    isMasterAdminModeActive() ||
    verifyMasterAdminPin(options?.adminPin || '');

  if (isOfficialTarget && !masterAuthorized) {
    return {
      success: false,
      candidates: resolvedPoll.candidates,
      error: '공식 투표소의 득표수 초기화는 마스터 운영자 모드에서만 실행할 수 있습니다.',
    };
  }

  if (!isOfficialTarget) {
    const authUid = await ensureAnonymousAuth();
    const pinMatched = verifyPollOperatorPin(options?.adminPin || '', resolvedPoll);
    if (pinMatched) {
      unlockPollAdminSession(trimmedPollId);
    }
    const authorized =
      masterAuthorized || pinMatched || isPollOwnerOrAdmin(resolvedPoll, authUid);
    if (!authorized) {
      return {
        success: false,
        candidates: resolvedPoll.candidates,
        error: '운영자 인증 후 득표수를 초기화할 수 있습니다.',
      };
    }
  }

  const zeroedCandidates: Candidate[] = (resolvedPoll.candidates || []).map((c, idx) => ({
    ...c,
    symbolNumber: c.symbolNumber || idx + 1,
    votes: 0,
  }));

  // Clear local vote completion & tally caches immediately
  clearLocalVoteCache(trimmedPollId);
  resetLocalPollTallyAndChannelCaches(trimmedPollId);
  savePoll({
    ...resolvedPoll,
    candidates: zeroedCandidates,
  });

  if (!isSupabaseConfigured || !supabase) {
    return { success: true, candidates: zeroedCandidates };
  }

  try {
    // 1. Delete all vote rows for this poll_id
    const { error: delVotesErr } = await supabase
      .from('votes')
      .delete()
      .eq('poll_id', trimmedPollId);
    if (delVotesErr) {
      console.warn('[resetPollVotesToZero delete votes warning]', delVotesErr.message);
    }

    // 2. Reset all poll_options.vote_count = 0 for this poll_id
    const { error: resetOptsErr } = await supabase
      .from('poll_options')
      .update({ vote_count: 0 })
      .eq('poll_id', trimmedPollId);

    if (resetOptsErr) {
      return {
        success: false,
        candidates: resolvedPoll.candidates,
        error: `득표수 0표 초기화 DB 반영에 실패했습니다: ${resetOptsErr.message}`,
      };
    }

    // 3. Broadcast immediate 0-vote reset across all active rooms & lobbies
    const metaChannel = supabase.channel('voteverse_polls_meta_tx');
    metaChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await metaChannel.send({
            type: 'broadcast',
            event: 'poll_votes_reset',
            payload: { pollId: trimmedPollId, candidates: zeroedCandidates },
          });
          await metaChannel.send({
            type: 'broadcast',
            event: 'poll_candidates_updated',
            payload: { pollId: trimmedPollId, candidates: zeroedCandidates },
          });
        } catch {
          // ignore
        } finally {
          setTimeout(() => {
            supabase?.removeChannel(metaChannel);
          }, 500);
        }
      }
    });

    return { success: true, candidates: zeroedCandidates };
  } catch (err: any) {
    console.warn('[resetPollVotesToZero exception]', err);
    return {
      success: false,
      candidates: resolvedPoll.candidates,
      error: err?.message || '득표수 초기화 중 네트워크 오류가 발생했습니다.',
    };
  }
}

export function subscribePollsMetaRealtime(
  onPollClosed: (pollId: string, expiresAt: number) => void,
  onCandidatesUpdated?: (
    pollId: string,
    candidates: Candidate[],
    pollMeta?: PollMetaRealtimePayload
  ) => void,
  onPollVotesReset?: (pollId: string, candidates: Candidate[]) => void,
  onPollReopened?: (
    pollId: string,
    schedule: { isPermanent: boolean; expiresAt?: number; durationHours?: number }
  ) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const dbChannel = supabase
    .channel(`realtime_polls_meta_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'polls',
      },
      (payload: any) => {
        const row = payload.new;
        if (!row?.id) return;
        const pid = String(row.id);

        if (row.expires_at) {
          const ts = new Date(row.expires_at).getTime();
          if (Number.isFinite(ts)) {
            if (ts <= Date.now() + 1000) {
              onPollClosed(pid, ts);
            } else {
              clearClosedPollOverride(pid);
              onPollReopened?.(pid, {
                isPermanent: false,
                expiresAt: ts,
                durationHours: Number(row.duration_hours) || undefined,
              });
            }
          }
        } else if ('expires_at' in row && row.expires_at === null) {
          clearClosedPollOverride(pid);
          onPollReopened?.(pid, {
            isPermanent: true,
            expiresAt: undefined,
            durationHours: Number(row.duration_hours) || undefined,
          });
        }
      }
    )
    .subscribe();

  const txChannel = supabase
    .channel('voteverse_polls_meta_tx')
    .on('broadcast', { event: 'poll_closed' }, ({ payload }: any) => {
      if (payload?.pollId && Number.isFinite(Number(payload.expiresAt))) {
        setClosedPollOverride(String(payload.pollId), Number(payload.expiresAt));
        onPollClosed(String(payload.pollId), Number(payload.expiresAt));
      }
    })
    .on('broadcast', { event: 'poll_reopened' }, ({ payload }: any) => {
      if (payload?.pollId) {
        const pid = String(payload.pollId);
        clearClosedPollOverride(pid);
        const isPerm = Boolean(payload.isPermanent);
        const expTs =
          !isPerm && payload.expiresAt !== null && Number.isFinite(Number(payload.expiresAt))
            ? Number(payload.expiresAt)
            : undefined;
        onPollReopened?.(pid, {
          isPermanent: isPerm,
          expiresAt: expTs,
          durationHours: Number(payload.durationHours) || undefined,
        });
      }
    })
    .on('broadcast', { event: 'poll_candidates_updated' }, ({ payload }: any) => {
      if (payload?.pollId && Array.isArray(payload.candidates)) {
        const pid = String(payload.pollId);
        if (
          payload.isPermanent === true ||
          (typeof payload.expiresAt === 'number' && payload.expiresAt > Date.now())
        ) {
          clearClosedPollOverride(pid);
        } else if (typeof payload.expiresAt === 'number' && payload.expiresAt <= Date.now()) {
          setClosedPollOverride(pid, payload.expiresAt);
        }

        const hasMeta =
          payload.title !== undefined ||
          payload.description !== undefined ||
          payload.theme !== undefined ||
          payload.category !== undefined ||
          payload.maxVoters !== undefined ||
          payload.isPermanent !== undefined ||
          payload.expiresAt !== undefined ||
          payload.durationHours !== undefined ||
          payload.resultVisibility !== undefined;

        const meta: PollMetaRealtimePayload | undefined = hasMeta
          ? {
              ...(typeof payload.title === 'string' ? { title: payload.title } : {}),
              ...(typeof payload.description === 'string'
                ? { description: payload.description }
                : {}),
              ...(payload.theme ? { theme: normalizePollTheme(payload.theme, pid) } : {}),
              ...(payload.category ? { category: payload.category } : {}),
              ...(Number.isFinite(Number(payload.maxVoters)) && Number(payload.maxVoters) > 0
                ? { maxVoters: Number(payload.maxVoters) }
                : {}),
              ...(typeof payload.isPermanent === 'boolean'
                ? { isPermanent: payload.isPermanent }
                : {}),
              ...(payload.expiresAt === null
                ? { expiresAt: null }
                : Number.isFinite(Number(payload.expiresAt))
                ? { expiresAt: Number(payload.expiresAt) }
                : {}),
              ...(Number.isFinite(Number(payload.durationHours)) &&
              Number(payload.durationHours) > 0
                ? { durationHours: Number(payload.durationHours) }
                : {}),
              ...(payload.resultVisibility
                ? { resultVisibility: normalizeResultVisibility(payload.resultVisibility) }
                : {}),
            }
          : undefined;
        onCandidatesUpdated?.(pid, payload.candidates as Candidate[], meta);
      }
    })
    .on('broadcast', { event: 'poll_votes_reset' }, ({ payload }: any) => {
      if (payload?.pollId && Array.isArray(payload.candidates)) {
        const pid = String(payload.pollId);
        clearLocalVoteCache(pid);
        resetLocalPollTallyAndChannelCaches(pid);
        onPollVotesReset?.(pid, payload.candidates as Candidate[]);
      }
    })
    .subscribe();

  return () => {
    supabase?.removeChannel(dbChannel);
    supabase?.removeChannel(txChannel);
  };
}

/**
 * ---------------------------------------------------------------------------
 * Global Lobby Presence Index (Per-poll live concurrent visitor counts)
 * Channel: 'voteverse_lobby_index'
 * Managed via shared ref-counted state so mount/unmount ordering never removes an active channel.
 * ---------------------------------------------------------------------------
 */
let lobbyIndexChannel: any = null;
let lobbyIndexSubscribed = false;
let activeTrackPayload: { userId: string; pollId: string } | null = null;
const lobbyPresenceListeners = new Set<(counts: Record<string, number>) => void>();

function computeLobbyCounts(): Record<string, number> {
  if (!lobbyIndexChannel) return {};
  const state = lobbyIndexChannel.presenceState();
  const byPoll: Record<string, Set<string>> = {};

  Object.entries(state).forEach(([key, items]: [string, any]) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const latest = items[items.length - 1];
    const pid = latest?.pollId ? String(latest.pollId) : '';
    const uid = latest?.userId ? String(latest.userId) : key;
    if (pid && uid) {
      if (!byPoll[pid]) {
        byPoll[pid] = new Set<string>();
      }
      byPoll[pid].add(uid);
    }
  });

  const result: Record<string, number> = {};
  Object.entries(byPoll).forEach(([pid, set]) => {
    result[pid] = set.size;
  });
  return result;
}

export function getLobbyPollPresenceCount(pollId: string): number {
  const counts = computeLobbyCounts();
  return counts[pollId] || 0;
}

function notifyLobbyListeners(): void {
  const counts = computeLobbyCounts();
  lobbyPresenceListeners.forEach((cb) => cb(counts));
}

function ensureLobbyIndexChannel(presenceKey?: string): void {
  if (!isSupabaseConfigured || !supabase) return;
  if (lobbyIndexChannel) return;

  lobbyIndexSubscribed = false;
  const channel = supabase.channel('voteverse_lobby_index', {
    config: {
      presence: { key: presenceKey || getMultiplayerSessionId() },
    },
  });
  lobbyIndexChannel = channel;

  channel
    .on('presence', { event: 'sync' }, notifyLobbyListeners)
    .on('presence', { event: 'join' }, notifyLobbyListeners)
    .on('presence', { event: 'leave' }, notifyLobbyListeners)
    .subscribe(async (status: string) => {
      if (status === 'SUBSCRIBED') {
        lobbyIndexSubscribed = true;
        if (activeTrackPayload) {
          try {
            await channel.track({
              userId: activeTrackPayload.userId,
              pollId: activeTrackPayload.pollId,
              joinedAt: Date.now(),
            });
          } catch (err) {
            console.warn('[joinLobbyIndexTracker track error]', err);
          }
        }
        notifyLobbyListeners();
      }
    });
}

function cleanupLobbyIndexChannelIfIdle(): void {
  if (activeTrackPayload || lobbyPresenceListeners.size > 0) return;
  if (lobbyIndexChannel) {
    try {
      lobbyIndexChannel.untrack();
    } catch {}
    supabase?.removeChannel(lobbyIndexChannel);
    lobbyIndexChannel = null;
    lobbyIndexSubscribed = false;
  }
}

export function joinLobbyIndexTracker(userId: string, pollId: string): () => void {
  if (!isSupabaseConfigured || !supabase || !userId || !pollId) {
    return () => {};
  }

  activeTrackPayload = { userId, pollId };
  ensureLobbyIndexChannel(userId);

  if (lobbyIndexChannel && lobbyIndexSubscribed) {
    try {
      lobbyIndexChannel.track({
        userId,
        pollId,
        joinedAt: Date.now(),
      });
    } catch (err) {
      console.warn('[joinLobbyIndexTracker immediate track error]', err);
    }
  }

  return () => {
    if (
      activeTrackPayload &&
      activeTrackPayload.userId === userId &&
      activeTrackPayload.pollId === pollId
    ) {
      activeTrackPayload = null;
      if (lobbyIndexChannel && lobbyIndexSubscribed) {
        try {
          lobbyIndexChannel.untrack();
        } catch {}
      }
    }
    cleanupLobbyIndexChannelIfIdle();
  };
}

export function subscribeLobbyPresenceCounts(
  onCountsChange: (counts: Record<string, number>) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  lobbyPresenceListeners.add(onCountsChange);
  ensureLobbyIndexChannel();

  if (lobbyIndexChannel && lobbyIndexSubscribed) {
    onCountsChange(computeLobbyCounts());
  }

  return () => {
    lobbyPresenceListeners.delete(onCountsChange);
    cleanupLobbyIndexChannelIfIdle();
  };
}



