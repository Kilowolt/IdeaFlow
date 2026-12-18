import assert from 'node:assert/strict';
import {
  MAJOR_NEWS_DOMAINS,
  TavilyRateLimiter,
  TavilyServiceError,
  buildEvidenceResearchQueries,
  classifyOutletScope,
  classifySourceCredibilityTier,
  isMajorNewsDomain,
  normalizePublicationDate,
  sanitizeExternalUrl,
  searchEvidenceWithTavily,
  validateAndNormalizeTavilyResults,
  type EvidenceSearchProvider,
} from './tavilyService.ts';
import {
  buildRawFallbackEvidenceCards,
  mergeAndValidateGeminiEvidenceCards,
} from './geminiService.ts';
import { exploreEvidenceForTopic } from './evidenceService.ts';
import type { EvidenceRawSource } from '../types.ts';

async function runTests() {
  // 1. Balanced query builder produces 2 credit-efficient primary queries + 1 supplementary fallback query
  {
    const { primaryQueries, supplementaryQuery } = buildEvidenceResearchQueries(
      'Tác động của trí tuệ nhân tạo đối với việc học của học sinh?',
      'neutral'
    );
    assert.equal(primaryQueries.length, 2, 'Should produce 2 primary balanced queries');
    assert.deepEqual(
      primaryQueries.map((q) => q.angle),
      ['supporting', 'opposing']
    );
    assert.equal(supplementaryQuery.angle, 'stats_cases');
    for (const q of [...primaryQueries, supplementaryQuery]) {
      assert.ok(
        q.query.includes('trí tuệ nhân tạo'),
        `Query (${q.angle}) should remain anchored to the student topic`
      );
    }
  }

  // 2. External URL sanitizer blocks unsafe protocols, local/private hosts, control chars, and strips credentials
  {
    assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeExternalUrl('data:text/html,<h1>x</h1>'), null);
    assert.equal(sanitizeExternalUrl('file:///etc/passwd'), null);
    assert.equal(sanitizeExternalUrl('http://localhost:3000/secret'), null);
    assert.equal(sanitizeExternalUrl('http://127.0.0.1/admin'), null);
    assert.equal(sanitizeExternalUrl('http://10.0.0.5/internal'), null);
    assert.equal(sanitizeExternalUrl('http://192.168.1.1/router'), null);
    assert.equal(sanitizeExternalUrl('http://172.16.4.2/private'), null);
    assert.equal(sanitizeExternalUrl('https://example.org/bad\nline'), null);

    const clean = sanitizeExternalUrl('https://user:pass@www.unesco.org/en/ai-education?ref=1');
    assert.equal(clean, 'https://www.unesco.org/en/ai-education?ref=1');
  }

  // 3. Publication date normalizer handles Tavily RFC/GMT dates and ISO dates; never fabricates missing dates
  {
    assert.equal(normalizePublicationDate('Tue, 11 Mar 2026 17:00:00 GMT'), '2026-03-11');
    assert.equal(normalizePublicationDate('2025-03-14'), '2025-03-14');
    assert.equal(normalizePublicationDate('2024-11-02T09:15:00Z'), '2024-11-02');
    assert.equal(normalizePublicationDate(null), null);
    assert.equal(normalizePublicationDate(undefined), null);
    assert.equal(normalizePublicationDate(''), null);
    assert.equal(normalizePublicationDate('not-a-date'), null);
    assert.equal(normalizePublicationDate('2025-19-45'), null);
  }

  // 4. Domain credibility tiering and Tavily result normalization prioritize major VN/US news outlets and deduplicate URLs
  {
    assert.ok(MAJOR_NEWS_DOMAINS.includes('dantri.com.vn'));
    assert.ok(MAJOR_NEWS_DOMAINS.includes('tuoitre.vn'));
    assert.ok(MAJOR_NEWS_DOMAINS.includes('cnn.com'));
    assert.ok(MAJOR_NEWS_DOMAINS.includes('nytimes.com'));
    assert.equal(isMajorNewsDomain('edition.cnn.com'), true);
    assert.equal(classifySourceCredibilityTier('dantri.com.vn'), 'major_news');
    assert.equal(classifySourceCredibilityTier('tuoitre.vn'), 'major_news');
    assert.equal(classifySourceCredibilityTier('nytimes.com'), 'major_news');
    assert.equal(classifyOutletScope('major_news'), 'major_news');
    assert.equal(classifySourceCredibilityTier('nature.com'), 'academic_edu');
    assert.equal(classifySourceCredibilityTier('moet.gov.vn'), 'government_official');
    assert.equal(classifySourceCredibilityTier('random-blog.example'), 'general_web');
    assert.equal(classifyOutletScope('general_web'), 'independent_outlet');

    const normalized = validateAndNormalizeTavilyResults([
      {
        angle: 'supporting',
        payload: {
          results: [
            {
              title: 'General Blog Post',
              url: 'https://random-blog.example/ai-tips',
              content: 'Personal opinion on using AI in homework.',
              score: 0.78,
              published_date: null,
            },
            {
              title: 'Dan Tri Report on AI in Schools',
              url: 'https://dantri.com.vn/giao-duc/ai-hoc-duong?utm_source=tavily',
              content: 'Báo Dân Trí phân tích tác động của AI với học sinh.',
              score: 0.84,
              published_date: 'Thu, 12 Sep 2024 08:00:00 GMT',
            },
            {
              title: 'Duplicate Dan Tri URL with tracking params',
              url: 'https://www.dantri.com.vn/giao-duc/ai-hoc-duong/?utm_medium=social',
              content: 'Duplicate entry must be dropped.',
              score: 0.99,
            },
            {
              title: 'Malicious javascript URL',
              url: 'javascript:void(0)',
              content: 'Must be dropped.',
              score: 0.99,
            },
          ],
        },
      },
      {
        angle: 'opposing',
        payload: {
          results: [
            {
              title: 'New York Times Analysis on Classroom AI',
              url: 'https://www.nytimes.com/2025/01/15/education/ai-classroom-risks.html',
              content: 'Highlights over-reliance and critical-thinking risks.',
              score: 0.80,
              published_date: null,
            },
          ],
        },
      },
    ]);

    assert.equal(normalized.length, 3, 'Should keep 3 valid deduplicated sources');
    assert.equal(normalized[0].domain, 'dantri.com.vn', 'Major news outlet should rank highest');
    assert.equal(normalized[0].sourceTier, 'major_news');
    assert.equal(normalized[0].outletScope, 'major_news');
    assert.equal(normalized[0].publicationDate, '2024-09-12');
    assert.equal(normalized[1].domain, 'nytimes.com');
    assert.equal(normalized[1].outletScope, 'major_news');
    assert.equal(normalized[1].publicationDate, null, 'Missing date must remain null');
    assert.equal(normalized[2].domain, 'random-blog.example');
    assert.equal(normalized[2].outletScope, 'independent_outlet');

    // major_only mode strictly filters out non-major sources
    const strictMajorOnly = validateAndNormalizeTavilyResults(
      [
        {
          angle: 'supporting',
          payload: {
            results: [
              { title: 'CNN Article', url: 'https://www.cnn.com/2025/ai-study', content: 'CNN report', score: 0.85 },
              { title: 'Random Blog', url: 'https://small-indie-blog.example/post', content: 'Indie view', score: 0.95 },
            ],
          },
        },
      ],
      10,
      'major_only'
    );
    assert.equal(strictMajorOnly.length, 1);
    assert.equal(strictMajorOnly[0].domain, 'cnn.com');
  }

  // 5. searchEvidenceWithTavily verifies auth header, official request schema, error handling (503, 401, 429, 432, 433, 504), and avoids unnecessary extra calls
  {
    const prevKey = process.env.TAVILY_API_KEY;
    try {
      delete process.env.TAVILY_API_KEY;
      await assert.rejects(
        () => searchEvidenceWithTavily({ topic: 'Giáo dục STEM', apiKey: '' }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 503 &&
          err.code === 'MISSING_API_KEY'
      );

      // 401 Unauthorized
      await assert.rejects(
        () =>
          searchEvidenceWithTavily({
            topic: 'Giáo dục STEM',
            apiKey: 'tvly-bad-key',
            fetchFn: async () =>
              new Response(JSON.stringify({ detail: 'Unauthorized' }), { status: 401 }),
          }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 401 &&
          err.code === 'UNAUTHORIZED'
      );

      // 429 Rate Limited with Retry-After
      await assert.rejects(
        () =>
          searchEvidenceWithTavily({
            topic: 'Giáo dục STEM',
            apiKey: 'tvly-test-key',
            fetchFn: async () =>
              new Response(JSON.stringify({ detail: 'Rate limit exceeded' }), {
                status: 429,
                headers: { 'Retry-After': '45' },
              }),
          }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 429 &&
          err.code === 'RATE_LIMITED' &&
          err.retryAfterSeconds === 45
      );

      // 432 Plan Limit Exceeded
      await assert.rejects(
        () =>
          searchEvidenceWithTavily({
            topic: 'Giáo dục STEM',
            apiKey: 'tvly-test-key',
            fetchFn: async () =>
              new Response(JSON.stringify({ detail: 'Plan limit exceeded' }), { status: 432 }),
          }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 429 &&
          err.code === 'PLAN_LIMIT_EXCEEDED' &&
          err.canRetry === false
      );

      // 433 Pay-As-You-Go Limit Exceeded
      await assert.rejects(
        () =>
          searchEvidenceWithTavily({
            topic: 'Giáo dục STEM',
            apiKey: 'tvly-test-key',
            fetchFn: async () =>
              new Response(JSON.stringify({ detail: 'PAYGO limit exceeded' }), { status: 433 }),
          }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 429 &&
          err.code === 'PAYGO_LIMIT_EXCEEDED'
      );

      // Timeout / AbortError -> 504
      await assert.rejects(
        () =>
          searchEvidenceWithTavily({
            topic: 'Giáo dục STEM',
            apiKey: 'tvly-test-key',
            timeoutMs: 50,
            fetchFn: async () => {
              const abortErr = new Error('The operation was aborted');
              abortErr.name = 'AbortError';
              throw abortErr;
            },
          }),
        (err: unknown) =>
          err instanceof TavilyServiceError &&
          err.statusCode === 504 &&
          err.code === 'TIMEOUT'
      );

      // Valid response with >= 4 sources should make ONLY 2 calls (no unnecessary 3rd call)
      let callCount = 0;
      const capturedBodies: Array<Record<string, unknown>> = [];
      let capturedUrl = '';
      let capturedAuth = '';

      const out = await searchEvidenceWithTavily({
        topic: 'Ảnh hưởng của mạng xã hội đến sức khỏe tâm lý tuổi vị thành niên',
        recencyFilter: 'year',
        apiKey: 'tvly-secret-test',
        fetchFn: async (input, init) => {
          callCount += 1;
          capturedUrl = String(input);
          const headers = init?.headers as Record<string, string>;
          capturedAuth = headers?.Authorization || '';
          const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          capturedBodies.push(body);
          const idx = callCount;
          return new Response(
            JSON.stringify({
              query: body.query,
              results: [
                {
                  title: `WHO Youth Mental Health Report ${idx}-A`,
                  url: `https://www.who.int/news-room/youth-social-media-${idx}-a`,
                  content: 'WHO reports growing concern over problematic social media use.',
                  score: 0.91,
                  published_date: 'Wed, 25 Sep 2024 10:00:00 GMT',
                },
                {
                  title: `UNICEF Digital Literacy Study ${idx}-B`,
                  url: `https://www.unicef.org/digital-literacy-${idx}-b`,
                  content: 'Digital literacy education improves critical evaluation skills.',
                  score: 0.87,
                  published_date: null,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
      });

      assert.equal(callCount, 2, 'Should run exactly 2 primary Tavily requests when >= 4 sources found');
      assert.equal(capturedUrl, 'https://api.tavily.com/search');
      assert.equal(capturedAuth, 'Bearer tvly-secret-test');
      assert.equal(capturedBodies[0].search_depth, 'basic');
      assert.equal(capturedBodies[0].time_range, 'year');
      assert.equal(capturedBodies[0].include_published_date, true);
      assert.equal(capturedBodies[0].include_answer, false);
      assert.ok(
        Array.isArray(capturedBodies[0].include_domains) &&
          (capturedBodies[0].include_domains as string[]).includes('dantri.com.vn') &&
          (capturedBodies[0].include_domains as string[]).includes('cnn.com'),
        'Primary major-news query must pass include_domains with major VN and US outlets'
      );
      assert.equal(
        capturedBodies[1].include_domains,
        undefined,
        'Second query in major_plus_filtered_niche mode should allow open-web discovery for niche perspective filtering'
      );
      assert.equal(out.provider, 'tavily');
      assert.equal(out.sources.length, 4);

      // Verify major_only passes include_domains on BOTH queries
      const majorOnlyBodies: Array<Record<string, unknown>> = [];
      await searchEvidenceWithTavily({
        topic: 'Chuyển đổi số giáo dục',
        sourceFilter: 'major_only',
        apiKey: 'tvly-secret-test',
        fetchFn: async (_input, init) => {
          const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          majorOnlyBodies.push(body);
          return new Response(
            JSON.stringify({
              results: [
                { title: 'Tuổi Trẻ 1', url: `https://tuoitre.vn/a-${majorOnlyBodies.length}`, content: 'A', score: 0.9 },
                { title: 'CNN 2', url: `https://www.cnn.com/b-${majorOnlyBodies.length}`, content: 'B', score: 0.85 },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
      });
      assert.equal(majorOnlyBodies.length, 2);
      assert.ok(Array.isArray(majorOnlyBodies[0].include_domains));
      assert.ok(Array.isArray(majorOnlyBodies[1].include_domains));

      // When primary calls return < 4 unique sources, supplementary 3rd query runs
      let lowCountCalls = 0;
      const outLow = await searchEvidenceWithTavily({
        topic: 'Chủ đề hẹp ít nguồn',
        apiKey: 'tvly-secret-test',
        fetchFn: async () => {
          lowCountCalls += 1;
          return new Response(
            JSON.stringify({
              results:
                lowCountCalls === 3
                  ? [
                      {
                        title: 'Extra Official Survey',
                        url: 'https://moet.gov.vn/extra-survey',
                        content: 'Supplementary statistical report.',
                        score: 0.85,
                      },
                    ]
                  : [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
      });
      assert.equal(lowCountCalls, 3, 'Should invoke supplementary 3rd query when primary results < 4');
      assert.equal(outLow.sources.length, 1);
      assert.equal(outLow.sources[0].domain, 'moet.gov.vn');
    } finally {
      if (prevKey !== undefined) process.env.TAVILY_API_KEY = prevKey;
    }
  }

  // 6. TavilyRateLimiter enforces per-minute limit and isolates users
  {
    const limiter = new TavilyRateLimiter({ perMinLimit: 2, dailyLimit: 10 });
    const t0 = 1_700_000_000_000;
    limiter.checkAndRecord('student-1', t0);
    limiter.checkAndRecord('student-1', t0 + 1000);
    assert.throws(
      () => limiter.checkAndRecord('student-1', t0 + 2000),
      (err: unknown) =>
        err instanceof TavilyServiceError &&
        err.statusCode === 429 &&
        err.code === 'RATE_LIMITED'
    );
    limiter.checkAndRecord('student-2', t0 + 2000);
    limiter.checkAndRecord('student-1', t0 + 61_000);
  }

  // 7. mergeAndValidateGeminiEvidenceCards drops hallucinated sourceIds and binds verbatim citations + sourceTier
  {
    const retrievedSources: EvidenceRawSource[] = [
      {
        id: 'SRC-1',
        title: 'WHO Report on Youth Social Media',
        url: 'https://www.who.int/news-room/youth-social-media',
        domain: 'who.int',
        snippet: '11% of adolescents showed signs of problematic social media behaviour in 2022.',
        publicationDate: '2024-09-25',
        lastUpdated: null,
        queryAngle: 'opposing',
        score: 0.92,
        sourceTier: 'government_official',
      },
      {
        id: 'SRC-2',
        title: 'UNICEF Digital Literacy Guide',
        url: 'https://www.unicef.org/digital-literacy',
        domain: 'unicef.org',
        snippet: 'Guided digital skills programs help adolescents evaluate online information.',
        publicationDate: null,
        lastUpdated: null,
        queryAngle: 'supporting',
        score: 0.88,
        sourceTier: 'government_official',
      },
    ];

    const geminiDrafts = [
      {
        sourceId: 'SRC-1',
        title: 'Báo cáo WHO về sử dụng mạng xã hội ở thanh thiếu niên',
        summary: 'Theo báo cáo của WHO, 11% thanh thiếu niên có dấu hiệu sử dụng mạng xã hội gây ảnh hưởng tiêu cực.',
        perspective: 'opposing',
        category: 'statistics',
        originalUrl: 'https://fake-hallucinated.example/evil',
        publisher: 'fake.org',
        publicationDate: '2026-01-01',
        relevanceToTopic: 'Cung cấp số liệu cụ thể về rủi ro của mạng xã hội.',
        argumentConnection: 'Dùng để minh họa cho luận điểm về tác động tiêu cực khi thiếu kiểm soát.',
        limitationsAndCounterarguments: 'Số liệu khảo sát chủ yếu theo khu vực châu Âu, cần cân nhắc bối cảnh Việt Nam.',
        extractedHighlight: '11% thanh thiếu niên có dấu hiệu sử dụng mạng xã hội có vấn đề.',
      },
      {
        sourceId: 'SRC-999', // Hallucinated source ID — MUST BE DROPPED
        title: 'Nguồn bịa đặt không tồn tại',
        summary: '99% học sinh đạt điểm cao nhờ bịa đặt.',
        perspective: 'supporting',
        category: 'statistics',
      },
      {
        sourceId: 'SRC-2',
        title: 'Hướng dẫn năng lực số cho thanh thiếu niên của UNICEF',
        summary: 'Các chương trình giáo dục kỹ năng số có định hướng giúp học sinh biết chọn lọc thông tin.',
        perspective: 'supporting',
        category: 'research_finding',
        relevanceToTopic: 'Cho thấy hướng tiếp cận giáo dục thay vì cấm đoán.',
        argumentConnection: 'Dùng cho nhánh giải pháp hoặc mặt tích cực có điều kiện.',
        limitationsAndCounterarguments: 'Hiệu quả phụ thuộc vào vai trò đồng hành của nhà trường và gia đình.',
      },
    ];

    const merged = mergeAndValidateGeminiEvidenceCards(geminiDrafts, retrievedSources);
    assert.equal(merged.length, 2, 'Must drop hallucinated SRC-999 and keep only verified sources');
    assert.equal(merged[0].originalUrl, 'https://www.who.int/news-room/youth-social-media');
    assert.equal(merged[0].publisher, 'who.int');
    assert.equal(merged[0].publicationDate, '2024-09-25');
    assert.equal(merged[0].sourceTier, 'government_official');
    assert.equal(merged[1].publicationDate, null, 'Unknown date must remain null');

    const fallbackCards = buildRawFallbackEvidenceCards(retrievedSources);
    assert.equal(fallbackCards.length, 2);
    assert.equal(fallbackCards[0].originalUrl, retrievedSources[0].url);
    assert.equal(fallbackCards[1].publicationDate, null);

    // 7b. Independent/smaller outlet opinion filter enforcement (unique_opinion, similar_opinion, low_value, major_only)
    const mixedSources: EvidenceRawSource[] = [
      {
        id: 'SRC-1',
        title: 'Tuổi Trẻ: Học sinh dùng AI',
        url: 'https://tuoitre.vn/hoc-sinh-dung-ai',
        domain: 'tuoitre.vn',
        snippet: 'Bài viết từ Báo Tuổi Trẻ.',
        publicationDate: '2025-05-01',
        lastUpdated: null,
        queryAngle: 'supporting',
        sourceTier: 'major_news',
        outletScope: 'major_news',
      },
      {
        id: 'SRC-2',
        title: 'Small Indie Journal: Unique Rural Perspective',
        url: 'https://small-indie-journal.example/rural-ai',
        domain: 'small-indie-journal.example',
        snippet: 'A distinctive counter-angle from rural teachers.',
        publicationDate: null,
        lastUpdated: null,
        queryAngle: 'opposing',
        sourceTier: 'general_web',
        outletScope: 'independent_outlet',
      },
      {
        id: 'SRC-3',
        title: 'Local Blog: Echoes Major News with School Case',
        url: 'https://local-ed-blog.example/case-study',
        domain: 'local-ed-blog.example',
        snippet: 'Corroborates major outlets with a concrete high-school example.',
        publicationDate: null,
        lastUpdated: null,
        queryAngle: 'supporting',
        sourceTier: 'general_web',
        outletScope: 'independent_outlet',
      },
      {
        id: 'SRC-4',
        title: 'Clickbait Site',
        url: 'https://clickbait-news.example/ai',
        domain: 'clickbait-news.example',
        snippet: 'Superficial clickbait with no real viewpoint.',
        publicationDate: null,
        lastUpdated: null,
        queryAngle: 'opposing',
        sourceTier: 'general_web',
        outletScope: 'independent_outlet',
      },
    ];

    const mixedDrafts = [
      { sourceId: 'SRC-1', title: 'Báo Tuổi Trẻ', summary: 'Tóm tắt', perspective: 'supporting', category: 'real_world_case', opinionAlignment: 'major_outlet' },
      { sourceId: 'SRC-2', title: 'Góc nhìn độc đáo từ giáo viên vùng cao', summary: 'Góc nhìn mới', perspective: 'opposing', category: 'example', opinionAlignment: 'unique_opinion', opinionAlignmentNote: 'Đem lại góc nhìn vùng sâu ít thấy trên báo lớn.' },
      { sourceId: 'SRC-3', title: 'Trường hợp cụ thể đồng thuận báo lớn', summary: 'Ví dụ củng cố', perspective: 'supporting', category: 'example', opinionAlignment: 'similar_opinion', opinionAlignmentNote: 'Củng cố cùng quan điểm với Tuổi Trẻ bằng ví dụ trường học.' },
      { sourceId: 'SRC-4', title: 'Tin câu view', summary: 'Mờ nhạt', perspective: 'opposing', category: 'example', opinionAlignment: 'low_value' },
    ];

    const filteredBoth = mergeAndValidateGeminiEvidenceCards(mixedDrafts, mixedSources, 'major_plus_filtered_niche');
    assert.deepEqual(filteredBoth.map((c) => c.sourceId), ['SRC-1', 'SRC-2', 'SRC-3'], 'Should drop low_value niche item');

    const filteredUniqueOnly = mergeAndValidateGeminiEvidenceCards(mixedDrafts, mixedSources, 'major_plus_unique');
    assert.deepEqual(filteredUniqueOnly.map((c) => c.sourceId), ['SRC-1', 'SRC-2'], 'Should keep major + unique_opinion only');

    const filteredSimilarOnly = mergeAndValidateGeminiEvidenceCards(mixedDrafts, mixedSources, 'major_plus_similar');
    assert.deepEqual(filteredSimilarOnly.map((c) => c.sourceId), ['SRC-1', 'SRC-3'], 'Should keep major + similar_opinion only');

    const filteredMajorOnly = mergeAndValidateGeminiEvidenceCards(mixedDrafts, mixedSources, 'major_only');
    assert.deepEqual(filteredMajorOnly.map((c) => c.sourceId), ['SRC-1'], 'Should keep major news only');

    // 8. End-to-end evidenceService orchestration: normal Gemini synthesis + graceful fallback when Gemini errors
    const mockProvider: EvidenceSearchProvider = {
      name: 'tavily',
      checkRateLimit() {},
      async search() {
        return {
          provider: 'tavily',
          generatedQueries: [
            { angle: 'supporting', label: 'Nghiên cứu', query: 'mock q1' },
            { angle: 'opposing', label: 'Phản biện', query: 'mock q2' },
          ],
          sources: retrievedSources,
        };
      },
    };

    const fullResult = await exploreEvidenceForTopic(
      { userId: 'u1', topic: 'Mạng xã hội và tuổi vị thành niên', recencyFilter: 'all' },
      {
        searchProvider: mockProvider,
        synthesizeWithGemini: async () => ({
          overviewNote: 'Tóm lược cân bằng hai chiều.',
          reflectionQuestions: ['Nguồn này khảo sát nhóm đối tượng nào?'],
          cards: merged,
        }),
      }
    );
    assert.equal(fullResult.provider, 'tavily');
    assert.equal(fullResult.processedByGemini, true);
    assert.equal(fullResult.cards.length, 2);
    assert.equal(fullResult.geminiWarning, undefined);

    const degradedResult = await exploreEvidenceForTopic(
      { userId: 'u1', topic: 'Mạng xã hội và tuổi vị thành niên', recencyFilter: 'all' },
      {
        searchProvider: mockProvider,
        synthesizeWithGemini: async () => {
          throw new Error('Simulated Gemini 429');
        },
      }
    );
    assert.equal(degradedResult.provider, 'tavily');
    assert.equal(degradedResult.processedByGemini, false);
    assert.ok(degradedResult.geminiWarning?.includes('Tavily'));
    assert.equal(degradedResult.cards.length, 2, 'Should gracefully fall back to raw Tavily cards');
  }

  console.log('ALL_EVIDENCE_EXPLORER_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error('EVIDENCE_EXPLORER_TEST_FAILED:', err);
  process.exit(1);
});
