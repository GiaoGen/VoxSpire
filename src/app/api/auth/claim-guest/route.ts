import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getLeaderboardRepository } from '@/server/leaderboardRepo';
import { verifyGuestProof } from '@/server/runToken';
import {
  VOX_GUEST_PROOF_COOKIE,
  getAuthenticatedUserFromRequest,
  isSupabaseConfigured,
  parseCookieHeader,
  supabaseRestSelect,
  supabaseRestUpsert,
} from '@/server/supabaseAdmin';

const FORBIDDEN_BYOK_KEYS = new Set([
  'byok',
  'apiKey',
  'api_key',
  'customEndpoint',
  'sttApiKey',
  'llmApiKey',
]);

const ClaimGuestSchema = z.object({
  guestId: z.string().trim().min(4).max(96),
  saveMeta: z
    .object({
      coins: z.number().int().min(0).max(10_000_000).optional(),
      metaJson: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

interface UserSaveRow {
  user_id: string;
  revision: number;
  coins: number;
  meta_json: Record<string, unknown>;
}

function sanitizeSaveMeta(
  raw: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_BYOK_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = ClaimGuestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  const { guestId, saveMeta } = parsed.data;
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const guestProof = cookies[VOX_GUEST_PROOF_COOKIE];

  if (!verifyGuestProof(guestId, guestProof)) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_GUEST_PROOF' },
      { status: 403 }
    );
  }

  const repo = getLeaderboardRepository();
  let claimedEntries = 0;
  try {
    claimedEntries = await repo.claimGuestEntries(guestId, user.id);
  } catch {
    claimedEntries = 0;
  }

  let mergedSave = false;
  if (saveMeta && isSupabaseConfigured()) {
    try {
      const existingRows = await supabaseRestSelect<UserSaveRow>('user_saves', {
        select: 'user_id,revision,coins,meta_json',
        user_id: `eq.${user.id}`,
        limit: '1',
      });
      const current = existingRows[0];
      const incomingMeta = sanitizeSaveMeta(saveMeta.metaJson);
      const mergedCoins = Math.max(
        current?.coins ?? 0,
        Math.max(0, Math.floor(saveMeta.coins ?? 0))
      );
      const mergedMeta: Record<string, unknown> = {
        ...(current?.meta_json ?? {}),
        ...incomingMeta,
      };
      // Enforce 32KB bound
      if (Buffer.byteLength(JSON.stringify(mergedMeta), 'utf8') <= 32768) {
        await supabaseRestUpsert<UserSaveRow>(
          'user_saves',
          {
            user_id: user.id,
            revision: (current?.revision ?? 0) + 1,
            coins: mergedCoins,
            meta_json: mergedMeta,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
        mergedSave = true;
      }
    } catch {
      mergedSave = false;
    }
  }

  return NextResponse.json({
    ok: true,
    claimedEntries,
    mergedSave,
  });
}
