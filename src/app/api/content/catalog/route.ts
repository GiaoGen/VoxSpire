import { NextResponse } from 'next/server';
import {
  getAdhdSeedsForLocale,
  type AdhdSeedWord,
  type SeedLocaleScope,
} from '@/config/adhdSeeds';
import {
  getTopicsForLocale,
  type TopicDef,
  type TopicLocaleScope,
} from '@/config/topics';
import type { LocaleId } from '@/locales/types';
import {
  isSupabaseConfigured,
  supabaseRestSelect,
} from '@/server/supabaseAdmin';

const CATALOG_CACHE_CONTROL =
  'public, s-maxage=3600, stale-while-revalidate=86400';

interface DbTopicRow {
  id: string;
  emoji: string;
  locale_scope: string;
  category_en: string;
  category_zh: string;
  title_en: string;
  title_zh: string;
  tags_en: string[];
  tags_zh: string[];
  prompt_hint_en: string;
  prompt_hint_zh: string;
  prep_variants?: Record<string, unknown> | null;
  content_version?: number;
}

interface DbAdhdSeedRow {
  id: string;
  locale_scope: string;
  word_en: string;
  word_zh: string;
  emoji: string;
  domain_en: string;
  domain_zh: string;
  starter_hint_en: string;
  starter_hint_zh: string;
  content_version?: number;
}

function normalizeLocale(raw: string | null): LocaleId {
  if (raw && raw.trim().toLowerCase().startsWith('zh')) {
    return 'zh-CN';
  }
  return 'en-US';
}

function mapDbTopic(row: DbTopicRow): TopicDef {
  const scope: TopicLocaleScope =
    row.locale_scope === 'en' || row.locale_scope === 'zh'
      ? row.locale_scope
      : 'all';
  const prepRaw = row.prep_variants;
  const prepVariants =
    prepRaw && typeof prepRaw === 'object'
      ? {
          en: Array.isArray(prepRaw.en)
            ? prepRaw.en.filter((v): v is string => typeof v === 'string')
            : undefined,
          zh: Array.isArray(prepRaw.zh)
            ? prepRaw.zh.filter((v): v is string => typeof v === 'string')
            : undefined,
        }
      : undefined;

  return {
    id: String(row.id),
    emoji: String(row.emoji || '💬'),
    localeScope: scope,
    categoryEn: String(row.category_en || 'General'),
    categoryZh: String(row.category_zh || '综合'),
    titleEn: String(row.title_en || ''),
    titleZh: String(row.title_zh || ''),
    tagsEn: Array.isArray(row.tags_en) ? row.tags_en.map(String) : [],
    tagsZh: Array.isArray(row.tags_zh) ? row.tags_zh.map(String) : [],
    promptHintEn: String(row.prompt_hint_en || ''),
    promptHintZh: String(row.prompt_hint_zh || ''),
    ...(prepVariants ? { prepVariants } : {}),
  };
}

function mapDbSeed(row: DbAdhdSeedRow): AdhdSeedWord {
  const scope: SeedLocaleScope =
    row.locale_scope === 'en' || row.locale_scope === 'zh'
      ? row.locale_scope
      : 'all';
  return {
    id: String(row.id),
    localeScope: scope,
    wordEn: String(row.word_en || ''),
    wordZh: String(row.word_zh || ''),
    emoji: String(row.emoji || '✨'),
    domainEn: String(row.domain_en || 'Daily'),
    domainZh: String(row.domain_zh || '日常'),
    starterHintEn: String(row.starter_hint_en || ''),
    starterHintZh: String(row.starter_hint_zh || ''),
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const locale = normalizeLocale(url.searchParams.get('locale'));
  const scopeFilter = locale === 'zh-CN' ? 'in.(all,zh)' : 'in.(all,en)';

  let topics: readonly TopicDef[] = getTopicsForLocale(locale);
  let adhdSeeds: readonly AdhdSeedWord[] = getAdhdSeedsForLocale(locale);
  let source: 'supabase' | 'static_fallback' = 'static_fallback';

  if (isSupabaseConfigured()) {
    try {
      const [dbTopics, dbSeeds] = await Promise.all([
        supabaseRestSelect<DbTopicRow>('content_topics', {
          select: '*',
          active: 'eq.true',
          locale_scope: scopeFilter,
          order: 'sort_order.asc,id.asc',
        }),
        supabaseRestSelect<DbAdhdSeedRow>('content_adhd_seeds', {
          select: '*',
          active: 'eq.true',
          locale_scope: scopeFilter,
          order: 'sort_order.asc,id.asc',
        }),
      ]);

      if (dbTopics.length > 0 && dbSeeds.length > 0) {
        topics = dbTopics.map(mapDbTopic);
        adhdSeeds = dbSeeds.map(mapDbSeed);
        source = 'supabase';
      }
    } catch {
      // Fall back cleanly to curated static banks
    }
  }

  return NextResponse.json(
    {
      ok: true,
      locale,
      source,
      topics,
      adhdSeeds,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': CATALOG_CACHE_CONTROL,
      },
    }
  );
}
