import type {
  EvidenceOutletScope,
  EvidenceQueryAngle,
  EvidenceRawSource,
  EvidenceRecencyFilter,
  EvidenceResearchQuery,
  EvidenceSourceFilter,
  EvidenceSourceTier,
  StanceGroup,
} from '../types.ts';

const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';

function resolveTavilyTimeoutMs(overrideMs?: number): number {
  const raw = overrideMs ?? Number(process.env.TAVILY_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(120_000, Math.max(3_000, Math.floor(raw)));
  }
  return 60_000;
}

const DEFAULT_PER_MIN_LIMIT = Math.min(
  30,
  Math.max(2, Number(process.env.TAVILY_USER_PER_MIN_LIMIT) || 6)
);

const DEFAULT_DAILY_LIMIT = Math.min(
  200,
  Math.max(5, Number(process.env.TAVILY_USER_DAILY_LIMIT) || 40)
);

export type EvidenceSearchErrorCode =
  | 'MISSING_API_KEY'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'PLAN_LIMIT_EXCEEDED'
  | 'PAYGO_LIMIT_EXCEEDED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'INVALID_RESPONSE';

export class EvidenceSearchError extends Error {
  public readonly statusCode: number;
  public readonly retryAfterSeconds?: number;
  public readonly canRetry: boolean;
  public readonly code: EvidenceSearchErrorCode;
  public readonly provider: string;

  constructor(params: {
    message: string;
    statusCode: number;
    code: EvidenceSearchErrorCode;
    provider?: string;
    retryAfterSeconds?: number;
    canRetry?: boolean;
  }) {
    super(params.message);
    this.name = 'EvidenceSearchError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.provider = params.provider ?? 'tavily';
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.canRetry = params.canRetry ?? params.statusCode >= 500;
  }
}

export class TavilyServiceError extends EvidenceSearchError {
  constructor(params: {
    message: string;
    statusCode: number;
    code: EvidenceSearchErrorCode;
    retryAfterSeconds?: number;
    canRetry?: boolean;
  }) {
    super({ ...params, provider: 'tavily' });
    this.name = 'TavilyServiceError';
  }
}

/**
 * Provider-agnostic search contract so Evidence Explorer can swap or add search engines
 * without changing Gemini synthesis, Express routes, or UI components.
 */
export interface EvidenceSearchOptions {
  topic: string;
  stanceGroup?: StanceGroup;
  recencyFilter?: EvidenceRecencyFilter;
  sourceFilter?: EvidenceSourceFilter;
  maxResults?: number;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface EvidenceSearchOutput {
  provider: string;
  generatedQueries: EvidenceResearchQuery[];
  sources: EvidenceRawSource[];
}

export interface EvidenceSearchProvider {
  readonly name: string;
  checkRateLimit(uid: string, nowMs?: number): void;
  search(options: EvidenceSearchOptions): Promise<EvidenceSearchOutput>;
}

/**
 * Per-user sliding-window rate limiter dedicated to outbound Tavily Search API calls.
 */
export class TavilyRateLimiter {
  private readonly perMinLimit: number;
  private readonly dailyLimit: number;
  private readonly userMinuteHits = new Map<string, number[]>();
  private readonly userDayHits = new Map<string, { dayKey: string; count: number }>();

  constructor(options?: { perMinLimit?: number; dailyLimit?: number }) {
    this.perMinLimit = options?.perMinLimit ?? DEFAULT_PER_MIN_LIMIT;
    this.dailyLimit = options?.dailyLimit ?? DEFAULT_DAILY_LIMIT;
  }

  public checkAndRecord(uid: string, nowMs = Date.now()): void {
    const minuteCutoff = nowMs - 60_000;
    const recent = (this.userMinuteHits.get(uid) || []).filter((ts) => ts > minuteCutoff);
    if (recent.length >= this.perMinLimit) {
      const oldestInWindow = recent[0] ?? nowMs;
      const waitSec = Math.max(5, Math.ceil((oldestInWindow + 60_000 - nowMs) / 1000));
      throw new TavilyServiceError({
        message: `Em đang tìm kiếm bằng chứng quá nhanh. Vui lòng đợi khoảng ${waitSec} giây rồi thử lại nhé.`,
        statusCode: 429,
        code: 'RATE_LIMITED',
        retryAfterSeconds: waitSec,
        canRetry: true,
      });
    }

    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    const dayRec = this.userDayHits.get(uid);
    const currentDaily = dayRec && dayRec.dayKey === dayKey ? dayRec.count : 0;
    if (currentDaily >= this.dailyLimit) {
      throw new TavilyServiceError({
        message: `Em đã đạt giới hạn ${this.dailyLimit} lượt tìm kiếm nguồn Tavily trong ngày. Em vẫn có thể xem lại các kết quả trong Lịch sử nghiên cứu.`,
        statusCode: 429,
        code: 'RATE_LIMITED',
        retryAfterSeconds: 3600,
        canRetry: false,
      });
    }

    recent.push(nowMs);
    this.userMinuteHits.set(uid, recent);
    this.userDayHits.set(uid, { dayKey, count: currentDaily + 1 });

    if (this.userMinuteHits.size > 1000) {
      for (const [k, hits] of this.userMinuteHits.entries()) {
        if (hits.every((ts) => ts <= minuteCutoff)) {
          this.userMinuteHits.delete(k);
        }
      }
    }
  }
}

export const tavilyRateLimiter = new TavilyRateLimiter();

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const m172 = lower.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

/**
 * Validates an external URL returned by a search engine.
 * Only permits safe public http/https URLs; blocks javascript:, data:, file:, credentials, and local/private hosts.
 */
export function sanitizeExternalUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || isPrivateOrLocalHostname(parsed.hostname)) {
    return null;
  }
  parsed.username = '';
  parsed.password = '';
  return parsed.toString();
}

export function extractPublisherFromUrl(validUrl: string): string {
  try {
    const parsed = new URL(validUrl);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return 'nguon-web';
  }
}

function canonicalizeUrlForDedup(validUrl: string): string {
  try {
    const parsed = new URL(validUrl);
    parsed.hash = '';
    const paramsToStrip = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
    ];
    for (const p of paramsToStrip) {
      parsed.searchParams.delete(p);
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol}//${parsed.hostname.replace(/^www\./i, '').toLowerCase()}${normalizedPath}${parsed.search}`;
  } catch {
    return validUrl.toLowerCase();
  }
}

/**
 * Normalizes a publication date returned by Tavily (ISO or RFC/GMT string) into YYYY-MM-DD,
 * or returns null when absent/unparseable. Never fabricates dates.
 */
export function normalizePublicationDate(rawDate: unknown): string | null {
  if (typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return null;
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) return null;
  const d = new Date(parsedMs);
  const year = d.getUTCFullYear();
  if (year < 1900 || year > 2100) return null;
  return d.toISOString().slice(0, 10);
}

const ACADEMIC_DOMAINS = new Set([
  'nature.com',
  'science.org',
  'sciencedirect.com',
  'springer.com',
  'link.springer.com',
  'ieee.org',
  'ieeexplore.ieee.org',
  'arxiv.org',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'jstor.org',
  'tandfonline.com',
  'wiley.com',
  'onlinelibrary.wiley.com',
  'cambridge.org',
  'oup.com',
  'academic.oup.com',
  'frontiersin.org',
  'plos.org',
  'journals.plos.org',
  'researchgate.net',
  'scholar.google.com',
  'eric.ed.gov',
  'mdpi.com',
  'sagepub.com',
]);

const GOVERNMENT_AND_INTERGOV_DOMAINS = new Set([
  'who.int',
  'unesco.org',
  'unicef.org',
  'un.org',
  'undp.org',
  'oecd.org',
  'worldbank.org',
  'imf.org',
  'ilo.org',
  'fao.org',
  'wto.org',
  'weforum.org',
  'cdc.gov',
  'nih.gov',
  'europa.eu',
  'chinhphu.vn',
  'moet.gov.vn',
  'gso.gov.vn',
  'moh.gov.vn',
  'mic.gov.vn',
  'molisa.gov.vn',
  'quochoi.vn',
]);

/**
 * Curated major Vietnamese & US/International news outlets prioritized by Tavily Search API
 * via `include_domains` (well within Tavily's 300-domain cap).
 */
export const MAJOR_VN_NEWS_DOMAINS = [
  'dantri.com.vn',
  'tuoitre.vn',
  'vnexpress.net',
  'thanhnien.vn',
  'vietnamnet.vn',
  'nhandan.vn',
  'vietnamplus.vn',
  'baochinhphu.vn',
  'vtv.vn',
  'vov.vn',
  'laodong.vn',
  'tienphong.vn',
  'sggp.org.vn',
  'suckhoedoisong.vn',
  'giaoducthoidai.vn',
  'cafef.vn',
  'vneconomy.vn',
  'kinhtedothi.vn',
  'tapchicongsan.org.vn',
] as const;

export const MAJOR_GLOBAL_NEWS_DOMAINS = [
  'cnn.com',
  'nytimes.com',
  'washingtonpost.com',
  'reuters.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'theguardian.com',
  'wsj.com',
  'npr.org',
  'nbcnews.com',
  'abcnews.go.com',
  'cbsnews.com',
  'usatoday.com',
  'time.com',
  'theatlantic.com',
  'bloomberg.com',
  'cnbc.com',
  'forbes.com',
  'economist.com',
  'ft.com',
  'politico.com',
  'axios.com',
  'pbs.org',
  'aljazeera.com',
] as const;

export const MAJOR_NEWS_DOMAINS: string[] = [
  ...MAJOR_VN_NEWS_DOMAINS,
  ...MAJOR_GLOBAL_NEWS_DOMAINS,
];

const MAJOR_NEWS_DOMAIN_SET = new Set<string>(MAJOR_NEWS_DOMAINS);

const REPUTABLE_RESEARCH_ORG_DOMAINS = new Set([
  'pewresearch.org',
  'brookings.edu',
  'rand.org',
  'ourworldindata.org',
  'statista.com',
  'gallup.com',
  'giaoduc.net.vn',
]);

function matchesDomainSet(domain: string, set: Set<string>): boolean {
  if (set.has(domain)) return true;
  for (const candidate of set) {
    if (domain.endsWith(`.${candidate}`)) return true;
  }
  return false;
}

export function isMajorNewsDomain(domain: string): boolean {
  return matchesDomainSet(domain.toLowerCase(), MAJOR_NEWS_DOMAIN_SET);
}

/**
 * Classifies a domain into a transparent priority tier for ranking educational sources.
 * NOTE: This is only a domain-type heuristic to prioritize major news & authoritative publications —
 * it NEVER marks a search result as automatically verified truth.
 */
export function classifySourceCredibilityTier(domain: string): EvidenceSourceTier {
  const lower = domain.toLowerCase();
  if (isMajorNewsDomain(lower)) {
    return 'major_news';
  }
  if (
    lower.endsWith('.gov') ||
    lower.includes('.gov.') ||
    lower.endsWith('.int') ||
    matchesDomainSet(lower, GOVERNMENT_AND_INTERGOV_DOMAINS)
  ) {
    return 'government_official';
  }
  if (
    lower.endsWith('.edu') ||
    lower.includes('.edu.') ||
    lower.includes('.ac.') ||
    matchesDomainSet(lower, ACADEMIC_DOMAINS)
  ) {
    return 'academic_edu';
  }
  if (matchesDomainSet(lower, REPUTABLE_RESEARCH_ORG_DOMAINS)) {
    return 'reputable_news_org';
  }
  return 'general_web';
}

export function classifyOutletScope(tier: EvidenceSourceTier): EvidenceOutletScope {
  if (tier === 'major_news') return 'major_news';
  if (tier === 'academic_edu' || tier === 'government_official' || tier === 'reputable_news_org') {
    return 'authoritative_org';
  }
  return 'independent_outlet';
}

function tierPriorityBoost(tier: EvidenceSourceTier): number {
  switch (tier) {
    case 'major_news':
      return 0.30;
    case 'academic_edu':
    case 'government_official':
      return 0.22;
    case 'reputable_news_org':
      return 0.16;
    default:
      return 0;
  }
}

/**
 * Builds balanced, concise search queries tailored for Tavily Search API:
 * - Query 1 targets major Vietnamese & US/international news outlets (`include_domains: MAJOR_NEWS_DOMAINS`).
 * - Query 2 explores opposing viewpoints, debates, and real-world cases (restricted to major news in `major_only`,
 *   or open web in niche-aware modes so unique/corroborating smaller outlets can be evaluated and filtered).
 * - Supplementary query runs ONLY if primary queries return fewer than 4 unique valid sources.
 */
export function buildEvidenceResearchQueries(
  topic: string,
  stanceGroup?: StanceGroup,
  sourceFilter: EvidenceSourceFilter = 'major_plus_filtered_niche'
): {
  primaryQueries: Array<EvidenceResearchQuery & { useMajorDomainsOnly: boolean }>;
  supplementaryQuery: EvidenceResearchQuery & { useMajorDomainsOnly: boolean };
} {
  const cleanTopic = topic
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[?!.]+$/, '')
    .slice(0, 180);

  const stanceHint =
    stanceGroup === 'disagree'
      ? 'tác hại phản biện'
      : stanceGroup === 'neutral'
        ? 'phân tích đa chiều'
        : 'lợi ích tác động tích cực';

  const strictMajor = sourceFilter === 'major_only';

  return {
    primaryQueries: [
      {
        angle: 'supporting',
        label: 'Báo chí lớn (VN & Quốc tế)',
        query: `${cleanTopic} ${stanceHint} phân tích số liệu báo cáo`,
        useMajorDomainsOnly: true,
      },
      {
        angle: 'opposing',
        label: strictMajor
          ? 'Phản biện & góc nhìn trái chiều (Báo lớn)'
          : 'Phản biện & góc nhìn độc lập',
        query: `${cleanTopic} hạn chế rủi ro ý kiến trái chiều phản biện quan điểm`,
        useMajorDomainsOnly: strictMajor,
      },
    ],
    supplementaryQuery: {
      angle: 'stats_cases',
      label: strictMajor ? 'Số liệu & tin bài bổ sung (Báo lớn)' : 'Số liệu & ví dụ thực tế bổ sung',
      query: `${cleanTopic} khảo sát thống kê ví dụ thực tế`,
      useMajorDomainsOnly: strictMajor,
    },
  };
}

interface RawTavilyItem {
  title?: unknown;
  url?: unknown;
  content?: unknown;
  score?: unknown;
  published_date?: unknown;
}

export interface TaggedTavilyPayload {
  angle: EvidenceQueryAngle;
  payload: unknown;
}

/**
 * Strictly validates, sanitizes, deduplicates, and prioritizes raw results from Tavily Search API.
 * Enforces `sourceFilter` (e.g., `major_only` keeps only major news outlets; niche-aware modes
 * keep major news as primary focus while admitting high-signal independent outlets for opinion filtering).
 */
export function validateAndNormalizeTavilyResults(
  batches: TaggedTavilyPayload[],
  maxResults = 15,
  sourceFilter: EvidenceSourceFilter = 'major_plus_filtered_niche'
): EvidenceRawSource[] {
  const seenCanonicalUrls = new Set<string>();
  const collected: Array<{
    title: string;
    url: string;
    domain: string;
    snippet: string;
    publicationDate: string | null;
    queryAngle: EvidenceQueryAngle;
    score: number | null;
    sourceTier: EvidenceSourceTier;
    outletScope: EvidenceOutletScope;
    rankScore: number;
  }> = [];

  for (const batch of batches) {
    if (!batch.payload || typeof batch.payload !== 'object') {
      continue;
    }
    const rawResults = (batch.payload as { results?: unknown }).results;
    if (!Array.isArray(rawResults)) {
      continue;
    }

    for (const entry of rawResults) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as RawTavilyItem;

      const safeUrl = sanitizeExternalUrl(item.url);
      if (!safeUrl) continue;

      const canonical = canonicalizeUrlForDedup(safeUrl);
      if (seenCanonicalUrls.has(canonical)) continue;
      seenCanonicalUrls.add(canonical);

      const rawTitle =
        typeof item.title === 'string' ? item.title.replace(/\s+/g, ' ').trim() : '';
      const rawContent =
        typeof item.content === 'string' ? item.content.replace(/\s+/g, ' ').trim() : '';

      if (!rawTitle && !rawContent) continue;

      const domain = extractPublisherFromUrl(safeUrl);
      const publicationDate = normalizePublicationDate(item.published_date);
      const rawScore =
        typeof item.score === 'number' && Number.isFinite(item.score)
          ? Math.max(0, Math.min(1, Number(item.score.toFixed(4))))
          : null;
      const sourceTier = classifySourceCredibilityTier(domain);
      const outletScope = classifyOutletScope(sourceTier);

      if (sourceFilter === 'major_only' && outletScope !== 'major_news') {
        continue;
      }

      const rankScore = (rawScore ?? 0.5) + tierPriorityBoost(sourceTier);

      collected.push({
        title: (rawTitle || domain).slice(0, 220),
        url: safeUrl,
        domain,
        snippet: rawContent.slice(0, 950) || rawTitle.slice(0, 300),
        publicationDate,
        queryAngle: batch.angle,
        score: rawScore,
        sourceTier,
        outletScope,
        rankScore,
      });
    }
  }

  const limit = Math.min(20, Math.max(1, maxResults));
  const majorAndAuth = collected
    .filter((item) => item.outletScope !== 'independent_outlet')
    .sort((a, b) => b.rankScore - a.rankScore);
  const independent = collected
    .filter((item) => item.outletScope === 'independent_outlet')
    .sort((a, b) => b.rankScore - a.rankScore);

  // Keep major news & authoritative outlets as the primary backbone; cap independent outlets
  // when major sources exist so niche sites complement rather than crowd out major journalism.
  let selected: typeof collected;
  if (sourceFilter === 'major_only') {
    selected = majorAndAuth.slice(0, limit);
  } else if (majorAndAuth.length > 0) {
    const maxIndependent = Math.max(3, Math.floor(limit * 0.4));
    const keptIndependent = independent.slice(0, maxIndependent);
    const keptMajor = majorAndAuth.slice(0, Math.max(1, limit - keptIndependent.length));
    const remainingSlots = Math.max(0, limit - keptMajor.length - keptIndependent.length);
    const extraMajor = majorAndAuth.slice(keptMajor.length, keptMajor.length + remainingSlots);
    selected = [...keptMajor, ...extraMajor, ...keptIndependent].sort(
      (a, b) => b.rankScore - a.rankScore
    );
  } else {
    selected = independent.slice(0, limit);
  }

  return selected.map((item, idx) => ({
    id: `SRC-${idx + 1}`,
    title: item.title,
    url: item.url,
    domain: item.domain,
    snippet: item.snippet,
    publicationDate: item.publicationDate,
    lastUpdated: null,
    queryAngle: item.queryAngle,
    score: item.score,
    sourceTier: item.sourceTier,
    outletScope: item.outletScope,
  }));
}

async function executeSingleTavilySearch(params: {
  query: string;
  recencyFilter?: EvidenceRecencyFilter;
  includeDomains?: string[];
  maxResults: number;
  apiKey: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}): Promise<unknown> {
  const requestBody: Record<string, unknown> = {
    query: params.query.slice(0, 400),
    topic: 'general',
    search_depth: 'basic',
    max_results: Math.min(10, Math.max(3, params.maxResults)),
    include_answer: false,
    include_raw_content: false,
    include_published_date: true,
  };

  if (params.includeDomains && params.includeDomains.length > 0) {
    requestBody.include_domains = params.includeDomains;
  }

  if (params.recencyFilter === 'month' || params.recencyFilter === 'year') {
    requestBody.time_range = params.recencyFilter;
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await params.fetchImpl(TAVILY_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      const retryHeader = Number(response.headers.get('retry-after'));
      const retryAfterSeconds =
        Number.isFinite(retryHeader) && retryHeader > 0
          ? Math.min(3600, Math.max(5, Math.ceil(retryHeader)))
          : undefined;

      if (response.status === 401 || response.status === 403) {
        throw new TavilyServiceError({
          message:
            'Khóa Tavily API không hợp lệ hoặc đã hết hạn. Quản trị viên vui lòng kiểm tra TAVILY_API_KEY trong Settings > Secrets.',
          statusCode: response.status,
          code: 'UNAUTHORIZED',
          canRetry: false,
        });
      }

      if (response.status === 429) {
        const waitSec = retryAfterSeconds ?? 30;
        throw new TavilyServiceError({
          message: `Hệ thống tìm kiếm Tavily đang giới hạn tốc độ yêu cầu. Em vui lòng chờ khoảng ${waitSec} giây rồi thử lại.`,
          statusCode: 429,
          code: 'RATE_LIMITED',
          retryAfterSeconds: waitSec,
          canRetry: true,
        });
      }

      if (response.status === 432) {
        throw new TavilyServiceError({
          message:
            'Tài khoản Tavily API đã chạm hạn mức gói dịch vụ hiện tại (mã 432). Quản trị viên vui lòng kiểm tra hạn mức trên Tavily Dashboard.',
          statusCode: 429,
          code: 'PLAN_LIMIT_EXCEEDED',
          retryAfterSeconds: 3600,
          canRetry: false,
        });
      }

      if (response.status === 433) {
        throw new TavilyServiceError({
          message:
            'Tài khoản Tavily API đã chạm giới hạn sử dụng trả phí (mã 433). Quản trị viên vui lòng kiểm tra cấu hình hạn mức trên Tavily Dashboard.',
          statusCode: 429,
          code: 'PAYGO_LIMIT_EXCEEDED',
          retryAfterSeconds: 3600,
          canRetry: false,
        });
      }

      throw new TavilyServiceError({
        message: `Dịch vụ tìm kiếm Tavily tạm thời gặp sự cố (mã ${response.status}). Em vui lòng thử lại sau ít phút.`,
        statusCode: response.status >= 500 ? 502 : response.status,
        code: 'UPSTREAM_ERROR',
        retryAfterSeconds: 15,
        canRetry: response.status >= 500,
      });
    }

    const payload = (await response.json()) as unknown;
    if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { results?: unknown }).results)) {
      throw new TavilyServiceError({
        message: 'Phản hồi từ Tavily Search API không chứa danh sách nguồn hợp lệ.',
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        canRetry: true,
      });
    }
    return payload;
  } catch (err) {
    if (err instanceof TavilyServiceError) {
      throw err;
    }
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || /aborted|timeout/i.test(err.message));
    if (isAbort) {
      throw new TavilyServiceError({
        message:
          'Yêu cầu tìm kiếm nguồn tham khảo mất quá nhiều thời gian phản hồi. Em vui lòng thử lại với từ khóa ngắn gọn hơn.',
        statusCode: 504,
        code: 'TIMEOUT',
        retryAfterSeconds: 10,
        canRetry: true,
      });
    }
    throw new TavilyServiceError({
      message: 'Không thể kết nối tới dịch vụ tìm kiếm Tavily lúc này. Em vui lòng thử lại sau.',
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
      retryAfterSeconds: 15,
      canRetry: true,
    });
  } finally {
    clearTimeout(timeoutHandle);
  }
}

/**
 * Primary web research engine powered by Tavily Search API (POST https://api.tavily.com/search).
 * Server-side only; reads credentials strictly from process.env.TAVILY_API_KEY.
 */
export async function searchEvidenceWithTavily(
  options: EvidenceSearchOptions
): Promise<EvidenceSearchOutput> {
  const apiKey = (options.apiKey ?? process.env.TAVILY_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'your_tavily_api_key' || apiKey === 'MY_TAVILY_API_KEY') {
    throw new TavilyServiceError({
      message:
        'Chưa cấu hình TAVILY_API_KEY trên máy chủ. Quản trị viên vui lòng thêm khóa Tavily API vào Settings > Secrets để sử dụng Khám phá Bằng chứng.',
      statusCode: 503,
      code: 'MISSING_API_KEY',
      canRetry: false,
    });
  }

  const sourceFilter: EvidenceSourceFilter =
    options.sourceFilter ?? 'major_plus_filtered_niche';
  const { primaryQueries, supplementaryQuery } = buildEvidenceResearchQueries(
    options.topic,
    options.stanceGroup,
    sourceFilter
  );
  const timeoutMs = resolveTavilyTimeoutMs(options.timeoutMs);
  const fetchImpl = options.fetchFn ?? fetch;
  const targetMax = Math.min(20, Math.max(5, options.maxResults ?? 14));
  const perQueryMax = Math.min(8, Math.max(4, Math.ceil(targetMax / 2)));

  // Execute the 2 primary balanced queries in parallel (credit-efficient: 2 Tavily basic credits)
  const settledPrimary = await Promise.allSettled(
    primaryQueries.map((q) =>
      executeSingleTavilySearch({
        query: q.query,
        recencyFilter: options.recencyFilter,
        includeDomains: q.useMajorDomainsOnly ? MAJOR_NEWS_DOMAINS : undefined,
        maxResults: perQueryMax,
        apiKey,
        timeoutMs,
        fetchImpl,
      }).then((payload) => ({ angle: q.angle, payload }))
    )
  );

  const executedQueries: EvidenceResearchQuery[] = primaryQueries.map(
    ({ angle, label, query }) => ({ angle, label, query })
  );
  const successfulBatches: TaggedTavilyPayload[] = [];
  const errors: TavilyServiceError[] = [];

  for (const outcome of settledPrimary) {
    if (outcome.status === 'fulfilled') {
      successfulBatches.push(outcome.value);
    } else if (outcome.reason instanceof TavilyServiceError) {
      errors.push(outcome.reason);
    }
  }

  if (successfulBatches.length === 0) {
    const fatal =
      errors.find(
        (e) =>
          e.code === 'UNAUTHORIZED' ||
          e.code === 'PLAN_LIMIT_EXCEEDED' ||
          e.code === 'PAYGO_LIMIT_EXCEEDED' ||
          e.code === 'RATE_LIMITED'
      ) ?? errors[0];
    throw (
      fatal ??
      new TavilyServiceError({
        message: 'Không thể truy xuất nguồn tham khảo từ Tavily lúc này.',
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        canRetry: true,
      })
    );
  }

  let sources = validateAndNormalizeTavilyResults(successfulBatches, targetMax, sourceFilter);

  const hasQuotaOrAuthFailure = errors.some(
    (e) =>
      e.code === 'UNAUTHORIZED' ||
      e.code === 'RATE_LIMITED' ||
      e.code === 'PLAN_LIMIT_EXCEEDED' ||
      e.code === 'PAYGO_LIMIT_EXCEEDED'
  );

  if (sources.length < 4 && !hasQuotaOrAuthFailure) {
    try {
      const extraPayload = await executeSingleTavilySearch({
        query: supplementaryQuery.query,
        recencyFilter: options.recencyFilter,
        includeDomains: supplementaryQuery.useMajorDomainsOnly ? MAJOR_NEWS_DOMAINS : undefined,
        maxResults: 6,
        apiKey,
        timeoutMs,
        fetchImpl,
      });
      executedQueries.push({
        angle: supplementaryQuery.angle,
        label: supplementaryQuery.label,
        query: supplementaryQuery.query,
      });
      successfulBatches.push({ angle: supplementaryQuery.angle, payload: extraPayload });
      sources = validateAndNormalizeTavilyResults(successfulBatches, targetMax, sourceFilter);
    } catch {
      // Keep the valid sources already retrieved from the primary queries
    }
  }

  return {
    provider: 'tavily',
    generatedQueries: executedQueries,
    sources,
  };
}

export const tavilySearchProvider: EvidenceSearchProvider = {
  name: 'tavily',
  checkRateLimit(uid: string, nowMs?: number) {
    tavilyRateLimiter.checkAndRecord(uid, nowMs);
  },
  search(options: EvidenceSearchOptions) {
    return searchEvidenceWithTavily(options);
  },
};
