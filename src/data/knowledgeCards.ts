import type { KnowledgeBranch, KnowledgeCard } from '../types.ts';

export interface KnowledgeBranchMeta {
  id: KnowledgeBranch;
  label: string;
  shortLabel: string;
  skillPrefix: string;
  description: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
}

export const KNOWLEDGE_BRANCH_ORDER: KnowledgeBranch[] = [
  'khai_niem',
  'dang_bai',
  'cau_truc',
  'yeu_cau',
  'thao_tac',
  'bo_tro',
];

export const KNOWLEDGE_BRANCH_META: Record<KnowledgeBranch, KnowledgeBranchMeta> = {
  khai_niem: {
    id: 'khai_niem',
    label: '1. Khái niệm & Luận đề',
    shortLabel: 'Khái niệm',
    skillPrefix: 'KN-01',
    description: 'Phân biệt luận đề, luận điểm và luận cứ.',
    accentBg: 'bg-[#E8F4F7]',
    accentBorder: 'border-[#7FB7C8]',
    accentText: 'text-[#144B5E]',
  },
  dang_bai: {
    id: 'dang_bai',
    label: '2. Dạng bài Nghị luận',
    shortLabel: 'Dạng bài',
    skillPrefix: 'KN-02',
    description: 'Tư tưởng đạo lí và hiện tượng đời sống.',
    accentBg: 'bg-[#EFF8F2]',
    accentBorder: 'border-[#8FC4A3]',
    accentText: 'text-[#1F5E3B]',
  },
  cau_truc: {
    id: 'cau_truc',
    label: '3. Cấu trúc & Dàn ý',
    shortLabel: 'Cấu trúc',
    skillPrefix: 'KN-03',
    description: '4 bước: Giải thích → Luận cứ → Phản biện → Kết luận.',
    accentBg: 'bg-[#F3F8FA]',
    accentBorder: 'border-[#9CC7D4]',
    accentText: 'text-[#1C5D73]',
  },
  yeu_cau: {
    id: 'yeu_cau',
    label: '4. Yêu cầu Triển khai',
    shortLabel: 'Yêu cầu',
    skillPrefix: 'KN-04',
    description: 'Giữ vững lập trường, mạch lạc và đúng phạm vi.',
    accentBg: 'bg-[#FCF9F2]',
    accentBorder: 'border-[#D9B67D]',
    accentText: 'text-[#8A561E]',
  },
  thao_tac: {
    id: 'thao_tac',
    label: '5. Thao tác Lập luận',
    shortLabel: 'Thao tác',
    skillPrefix: 'KN-05',
    description: 'Giải thích, phân tích, chứng minh, bình luận, bác bỏ.',
    accentBg: 'bg-[#F2FAF6]',
    accentBorder: 'border-[#7CB894]',
    accentText: 'text-[#245C3E]',
  },
  bo_tro: {
    id: 'bo_tro',
    label: '6. Dẫn chứng & Bổ trợ',
    shortLabel: 'Bổ trợ',
    skillPrefix: 'KN-06',
    description: 'Chọn dẫn chứng tin cậy, phản biện và bài học.',
    accentBg: 'bg-[#F6F4FA]',
    accentBorder: 'border-[#B9B0D6]',
    accentText: 'text-[#4B3F72]',
  },
};

export const STARTER_KNOWLEDGE_CARDS: KnowledgeCard[] = [
  {
    id: 'kn-card-01',
    skillCode: 'KN-01',
    branch: 'khai_niem',
    title: 'Xác định Luận đề & Từ khóa cốt lõi',
    summary: 'Nhận diện đúng vấn đề trung tâm và giải thích từ khóa trước khi nêu quan điểm.',
    coreRule:
      'Luận đề là câu hỏi/vấn đề bao trùm cả bài. Trước khi tranh luận, hãy tách 1–2 từ khóa cốt lõi và định nghĩa bằng ngôn ngữ đời sống (tránh lặp lại y nguyên đề bài).',
    example:
      'Đề về "học trực tuyến": cần làm rõ học trực tuyến là hình thức học qua nền tảng số có tương tác hay tự học không đồng bộ, tác động tới học sinh THPT ra sao.',
    commonMistake:
      'Chưa giải thích vấn đề đã vội kết luận đúng/sai, hoặc giải thích lan man quá 1 đoạn khiến bài thiếu chỗ cho chứng minh.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
  {
    id: 'kn-card-02',
    skillCode: 'KN-02',
    branch: 'dang_bai',
    title: 'Phân biệt Dạng bài Hiện tượng đời sống & Tư tưởng đạo lí',
    summary: 'Chọn đúng trọng tâm triển khai theo loại đề nghị luận xã hội.',
    coreRule:
      'Với hiện tượng đời sống: đi từ Thực trạng → Nguyên nhân → Hậu quả/Tác động → Giải pháp. Với tư tưởng đạo lí: đi từ Giải thích → Biểu hiện & Ý nghĩa → Mở rộng/Phản biện → Bài học nhận thức.',
    example:
      '"Giới trẻ lệ thuộc mạng xã hội" là hiện tượng đời sống (cần số liệu thực trạng và nguyên nhân); "Lòng trắc ẩn" là tư tưởng đạo lí (cần làm sâu giá trị nhân văn).',
    commonMistake:
      'Viết bài hiện tượng đời sống mà không nêu nguyên nhân cụ thể, hoặc viết bài tư tưởng đạo lí nhưng lại kể lể sự vụ bề nổi.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
  {
    id: 'kn-card-03',
    skillCode: 'KN-03',
    branch: 'cau_truc',
    title: 'Khung 4 Chặng Mạch lạc (Mở – Luận cứ – Phản biện – Kết)',
    summary: 'Tổ chức bố cục bài văn theo chuỗi câu hỏi dẫn dắt để không bị bí ý.',
    coreRule:
      'Mỗi đoạn thân bài chỉ nên mang 1 luận cứ trung tâm theo mô hình P-E-E-L: Câu chủ đề (Point) → Lý lẽ phân tích (Explain) → Dẫn chứng cụ thể (Evidence) → Liên kết về luận đề (Link).',
    example:
      'Đoạn 1 nêu lý do kinh tế – xã hội; Đoạn 2 nêu tác động tới người học; Đoạn 3 đối thoại với ý kiến trái chiều; Kết bài khẳng định lại thông điệp hành động.',
    commonMistake:
      'Gộp 3–4 ý rời rạc vào cùng một đoạn văn dài, hoặc nhảy sang kết luận mà chưa liên kết lại với luận đề ban đầu.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
  {
    id: 'kn-card-04',
    skillCode: 'KN-04',
    branch: 'yeu_cau',
    title: 'Xác lập Lập trường Nhất quán & Điều kiện biên',
    summary: 'Giữ vững Nhóm Quan Điểm (Đồng tình / Phản đối / Trung lập) và tránh khẳng định tuyệt đối.',
    coreRule:
      'Một luận điểm sắc bén luôn nêu rõ lập trường VÀ phạm vi/điều kiện áp dụng (VD: "cần thiết khi đi kèm quy định minh bạch", thay vì "luôn luôn đúng với mọi người").',
    example:
      'Thay vì viết "AI hoàn toàn có hại cho học sinh", hãy viết "AI làm suy yếu tư duy độc lập khi học sinh dùng nó để viết hộ thay vì kiểm chứng ý tưởng".',
    commonMistake:
      'Mở bài chọn Đồng tình nhưng cuối thân bài lại quay sang Phản đối mà không có bước bác bỏ rõ ràng, gây tự mâu thuẫn.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
  {
    id: 'kn-card-05',
    skillCode: 'KN-05',
    branch: 'thao_tac',
    title: 'Thao tác Nhân quả & Phản biện – Bác bỏ',
    summary: 'Giải thích cơ chế "vì sao dẫn đến kết quả" và đối thoại công tâm với góc nhìn ngược lại.',
    coreRule:
      'Khi lập luận nhân quả, hãy hỏi "Tại sao?" ít nhất 2 lần để chạm tới gốc rễ. Khi phản biện, hãy tóm tắt ý kiến trái chiều một cách công bằng trước khi chỉ ra giới hạn hoặc điều kiện bác bỏ.',
    example:
      '"Nhiều ý kiến lo ngại quy định mới gây tốn kém ban đầu. Điều này có cơ sở ngắn hạn, tuy nhiên về dài hạn chi phí khắc phục hậu quả còn lớn gấp nhiều lần..."',
    commonMistake:
      'Nêu ý kiến trái chiều rồi bỏ lửng không bác bỏ, hoặc công kích cảm tính ("ý kiến đó hoàn toàn sai lầm") mà không có lý lẽ.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
  {
    id: 'kn-card-06',
    skillCode: 'KN-06',
    branch: 'bo_tro',
    title: 'Chọn Dẫn chứng Kiểm chứng & Rút ra Thông điệp Hành động',
    summary: 'Gắn dẫn chứng với nguồn tin cậy, phân tích ý nghĩa và khép bài bằng hành động cụ thể.',
    coreRule:
      'Dẫn chứng tốt gồm 3 phần: Nguồn/Sự kiện xác thực (ai, ở đâu, năm nào) + Chi tiết tiêu biểu + Câu phân tích nối về luận cứ. Kết bài tránh khẩu hiệu chung chung, hãy nêu 1 hành động khả thi.',
    example:
      'Thay vì "theo thống kê ai cũng biết", hãy nêu tên báo cáo, địa phương hoặc mô hình thực tế cụ thể và giải thích nó chứng minh điều gì.',
    commonMistake:
      'Dẫn chứng quá cũ, không rõ nguồn gốc, hoặc chỉ kể lại câu chuyện mà quên phân tích mối liên hệ với luận điểm.',
    status: 'approved',
    approvedBy: 'system-canonical',
    approvedByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    approvedAt: '2026-01-15T00:00:00.000Z',
    createdBy: 'system-canonical',
    createdByName: 'Ban Chuyên môn Ngữ văn IdeaFlow',
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    isStarterLocal: true,
  },
];

export function normalizeSkillCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const match = cleaned.match(/^KN-?(\d{1,3})$/);
  if (!match) return cleaned;
  const num = match[1].padStart(2, '0');
  return `KN-${num}`;
}

export function isValidSkillCodeFormat(code: string): boolean {
  return /^KN-[0-9]{2,3}$/.test(code.trim().toUpperCase());
}

/**
 * Deterministic read-only fallback selector over APPROVED cards only.
 * Never mutates card content; selects the most relevant approved card based on stage/context/text.
 */
export function pickFallbackApprovedCard(
  approvedCards: KnowledgeCard[],
  context: {
    stageLabel?: string;
    currentQuestion?: string;
    currentText: string;
    workspaceContext: 'guided_mindmap' | 'draft_editor';
  }
): { card: KnowledgeCard; detectedDifficulty: string; reason: string } | null {
  const approvedOnly = approvedCards.filter((c) => c.status === 'approved');
  if (approvedOnly.length === 0) return null;

  const combined = `${context.stageLabel || ''} ${context.currentQuestion || ''}`.toLowerCase();
  const wordCount = context.currentText.trim().split(/\s+/).filter(Boolean).length;

  const findByBranchOrCode = (branches: KnowledgeBranch[], codePrefix?: string) => {
    if (codePrefix) {
      const byCode = approvedOnly.find((c) => c.skillCode === codePrefix);
      if (byCode) return byCode;
    }
    for (const b of branches) {
      const byBranch = approvedOnly.find((c) => c.branch === b);
      if (byBranch) return byBranch;
    }
    return approvedOnly[0];
  };

  if (combined.includes('phản biện') || combined.includes('bác bỏ') || combined.includes('trái chiều')) {
    const card = findByBranchOrCode(['thao_tac', 'yeu_cau'], 'KN-05');
    return {
      card,
      detectedDifficulty: 'Đang chững lại ở bước triển khai phản biện / bác bỏ',
      reason: `Thẻ ${card.skillCode} giúp em đặt góc nhìn trái chiều công tâm và bác bỏ có cơ sở mà không làm lệch lập trường.`,
    };
  }

  if (combined.includes('dẫn chứng') || combined.includes('số liệu') || combined.includes('kết luận') || combined.includes('thông điệp')) {
    const card = findByBranchOrCode(['bo_tro', 'thao_tac'], 'KN-06');
    return {
      card,
      detectedDifficulty: 'Đang cần định hướng chọn dẫn chứng hoặc đúc kết thông điệp',
      reason: `Thẻ ${card.skillCode} hướng dẫn cách chọn dẫn chứng kiểm chứng và nối ý vào luận điểm hoặc kết bài cụ thể.`,
    };
  }

  if (combined.includes('giải thích') || combined.includes('bản chất') || wordCount < 12) {
    const card = findByBranchOrCode(['khai_niem', 'yeu_cau'], 'KN-01');
    return {
      card,
      detectedDifficulty: 'Đang ngập ngừng ở bước khởi đầu / giải thích vấn đề',
      reason: `Thẻ ${card.skillCode} giúp em tách từ khóa cốt lõi và xác định điểm xuất phát rõ ràng để viết tiếp ngay.`,
    };
  }

  if (combined.includes('lập trường') || combined.includes('quan điểm')) {
    const card = findByBranchOrCode(['yeu_cau', 'khai_niem'], 'KN-04');
    return {
      card,
      detectedDifficulty: 'Đang cân nhắc cách diễn đạt lập trường nhất quán',
      reason: `Thẻ ${card.skillCode} giúp em chốt câu lập trường có điều kiện biên rõ ràng, tránh khẳng định cực đoan.`,
    };
  }

  const card =
    context.workspaceContext === 'draft_editor' && wordCount >= 40
      ? findByBranchOrCode(['cau_truc', 'thao_tac'], 'KN-03')
      : findByBranchOrCode(['thao_tac', 'cau_truc'], 'KN-05');

  return {
    card,
    detectedDifficulty: 'Dừng viết 30 giây — có thể đang tìm hướng triển khai tiếp',
    reason: `Thẻ ${card.skillCode} gợi nhắc khung tổ chức đoạn và thao tác lập luận chuẩn để em nối mạch viết tự tin hơn.`,
  };
}
