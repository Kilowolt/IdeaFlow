import {
  GUIDED_SECTIONS,
  type GuidedQuestionMap,
  type GuidedStage,
  type PracticeAdaptiveQuestion,
  type PracticeDiagnosticQuestion,
  type PracticeProblemAnalysis,
  type PracticeThinkingBranch,
  type TopicEvidenceSuggestion,
} from '../types.ts';

export const YOUTH_OPPORTUNITY_TOPIC_TITLE =
  'Cần trao cơ hội cho người trẻ trong thời đại hội nhập ngày nay';

export const YOUTH_OPPORTUNITY_TOPIC_PROMPT =
  'Cần trao cơ hội cho người trẻ trong thời đại hội nhập ngày nay.';

function normalizeVietnameseForMatch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isYouthOpportunityTopic(text: string): boolean {
  const norm = normalizeVietnameseForMatch(text || '');
  return (
    norm.includes('trao co hoi') &&
    (norm.includes('nguoi tre') || norm.includes('gioi tre') || norm.includes('hoi nhap'))
  );
}

export interface CuratedPracticePreset {
  topicTitle: string;
  topicPrompt: string;
  problemAnalysis: PracticeProblemAnalysis;
  diagnosticQuiz: PracticeDiagnosticQuestion[];
  suggestedBranches: PracticeThinkingBranch[];
}

/**
 * Curated Stage 1 (3 crisp MCQs) + Stage 2 (Nhánh | Câu hỏi gợi mở) + pre-seeded Stage 3 questions
 * incorporating ALL 10 teacher-authored Socratic questions for
 * "Cần trao cơ hội cho người trẻ trong thời đại hội nhập ngày nay" with ZERO Gemini API calls.
 */
export function buildYouthOpportunityPracticePreset(): CuratedPracticePreset {
  const problemAnalysis: PracticeProblemAnalysis = {
    argumentTarget:
      'Sự cần thiết, giá trị, rào cản và nguyên tắc của việc trao cơ hội phát triển cho người trẻ trong bối cảnh hội nhập hiện nay.',
    centralConcepts: [
      {
        term: 'Cơ hội phát triển',
        meaning:
          'Điều kiện công bằng để người trẻ được thử sức, học hỏi từ thực tế, phát huy năng lực và chịu trách nhiệm — khác với sự ưu ái hay hạ chuẩn.',
      },
      {
        term: 'Thời đại hội nhập',
        meaning:
          'Bối cảnh kết nối toàn cầu, đổi mới nhanh đòi hỏi tư duy linh hoạt, sức sáng tạo và khả năng thích ứng liên tục của thế hệ trẻ.',
      },
    ],
    conceptRelations:
      'Nhu cầu được thử sức của người trẻ giao thoa trực tiếp với đòi hỏi đổi mới của thời đại hội nhập; trao cơ hội đúng cách cần cân bằng giữa tin tưởng, định hướng và kiểm soát rủi ro.',
    scopeAndRequirements:
      'Tập trung bàn luận vì sao cần trao cơ hội cho người trẻ, nhận diện thuận lợi – rào cản, đối thoại với quan điểm ưu tiên kinh nghiệm, phân biệt trao cơ hội với bỏ mặc và rút ra nguyên tắc trao cơ hội công bằng.',
    offFocusTraps: [
      'Đồng nhất "trao cơ hội" với sự ưu ái đặc quyền hoặc hạ thấp tiêu chuẩn đánh giá.',
      'Phủ nhận hoàn toàn vai trò của người có kinh nghiệm khi đề cao người trẻ.',
      'Chỉ liệt kê kỹ năng người trẻ cần học mà không bàn về cơ chế và nguyên tắc trao cơ hội.',
    ],
    problemVsStanceNote:
      'Hiểu đúng đề là xác định rõ phạm vi bàn luận về việc trao cơ hội cho người trẻ trong hội nhập; còn lập trường của em có thể nhấn mạnh mạnh mẽ việc trao quyền sớm hoặc nhấn mạnh trao cơ hội có điều kiện và đồng hành.',
  };

  const diagnosticQuiz: PracticeDiagnosticQuestion[] = [
    {
      id: 'dq-youth-1',
      prompt: 'Bài viết cần tập trung làm rõ điều gì?',
      focusType: 'problem_identification',
      options: [
        {
          id: 'A',
          text: 'Những đặc quyền nên ưu ái riêng cho người trẻ hơn các thế hệ khác.',
        },
        {
          id: 'B',
          text: 'Ý nghĩa của việc trao cơ hội phát triển cho người trẻ trong hội nhập, cùng những rào cản và nguyên tắc trao cơ hội đúng đắn.',
        },
        {
          id: 'C',
          text: 'Những lý do khiến kinh nghiệm của thế hệ đi trước trở nên lỗi thời.',
        },
        {
          id: 'D',
          text: 'Danh sách các chương trình học bổng và cuộc thi khởi nghiệp hiện nay.',
        },
      ],
      correctOptionId: 'B',
      evaluationCriteria: 'Xác định đúng đối tượng và trọng tâm nghị luận của đề bài.',
      explanation:
        'Đề bài yêu cầu bàn về sự cần thiết và cách thức trao cơ hội phát triển cho người trẻ trong thời đại hội nhập, không phải cổ vũ sự ưu ái hay phủ nhận người có kinh nghiệm.',
      allowsOpenStance: false,
      submitted: false,
    },
    {
      id: 'dq-youth-2',
      prompt: 'Cách hiểu nào phù hợp nhất với "trao cơ hội phát triển cho người trẻ"?',
      focusType: 'concept_relation',
      options: [
        {
          id: 'A',
          text: 'Giao toàn bộ quyền quyết định quan trọng mà không cần hướng dẫn hay phản hồi.',
        },
        {
          id: 'B',
          text: 'Hạ thấp tiêu chuẩn đánh giá để người trẻ dễ đạt kết quả tốt hơn.',
        },
        {
          id: 'C',
          text: 'Tạo điều kiện công bằng để người trẻ được thử sức, phát huy năng lực và chịu trách nhiệm có định hướng.',
        },
        {
          id: 'D',
          text: 'Chỉ giao nhiệm vụ khi người trẻ đã có nhiều năm kinh nghiệm giống người đi trước.',
        },
      ],
      correctOptionId: 'C',
      evaluationCriteria: 'Phân biệt rạch ròi giữa cơ hội phát triển, sự ưu ái và sự bỏ mặc.',
      explanation:
        'Trao cơ hội là mở ra không gian thử sức công bằng đi kèm tiêu chuẩn và sự đồng hành hợp lí, khác với ưu ái (B) hay bỏ mặc (A).',
      allowsOpenStance: false,
      submitted: false,
    },
    {
      id: 'dq-youth-3',
      prompt: 'Hướng triển khai nào bám sát yêu cầu của đề nhất?',
      focusType: 'scope_boundary',
      options: [
        {
          id: 'A',
          text: 'Phân tích mối liên hệ giữa nhu cầu thử sức của người trẻ với hội nhập, chỉ ra giá trị, rào cản, góc nhìn trái chiều và nguyên tắc trao cơ hội.',
        },
        {
          id: 'B',
          text: 'Liệt kê các kỹ năng ngoại ngữ và công nghệ người trẻ nên tự học ở nhà.',
        },
        {
          id: 'C',
          text: 'Kể lại toàn bộ tiểu sử thành công của một vài doanh nhân trẻ nổi tiếng.',
        },
        {
          id: 'D',
          text: 'So sánh mức thu nhập giữa lao động trẻ và người đi làm lâu năm.',
        },
      ],
      correctOptionId: 'A',
      evaluationCriteria: 'Chọn hướng triển khai bao quát đúng yêu cầu nghị luận xã hội và đa chiều.',
      explanation:
        'Hướng A đi thẳng vào bản chất vấn đề, có chiều sâu phân tích, phản biện và giải pháp/nguyên tắc, đồng thời tôn trọng lập trường riêng của người viết.',
      allowsOpenStance: true,
      submitted: false,
    },
  ];

  const makeCuratedQuestion = (
    id: string,
    questionType: PracticeAdaptiveQuestion['questionType'],
    prompt: string,
    hint: string
  ): PracticeAdaptiveQuestion => ({
    id,
    questionType,
    format: 'short_answer',
    prompt,
    hint,
    supportLevel: 1,
    supportHistory: [],
    clarificationTurns: 0,
  });

  const suggestedBranches: PracticeThinkingBranch[] = [
    {
      id: 'br-youth-ban-chat',
      direction: 'ban_chat',
      branchLabel: 'Bản chất cơ hội & hội nhập',
      title:
        'Cơ hội phát triển khác với sự ưu ái dành riêng cho người trẻ ở điểm nào? Nhu cầu được thử sức của người trẻ liên quan thế nào đến yêu cầu của thời đại hội nhập?',
      whyRelevant:
        'Giúp làm rõ khái niệm cơ hội phát triển, đặc điểm người trẻ và mối liên kết với bối cảnh hội nhập.',
      guidingHint: 'So sánh giữa "mở cửa thử sức công bằng" và "thiên vị, hạ chuẩn".',
      isCustom: false,
      status: 'pending',
      targetQuestionCount: 3,
      questions: [
        makeCuratedQuestion(
          'pq-youth-1',
          'clarification',
          'Cơ hội phát triển khác với sự ưu ái dành riêng cho người trẻ ở điểm nào?',
          'Hãy so sánh về tiêu chuẩn đánh giá, trách nhiệm đi kèm và tác động dài hạn tới năng lực của người trẻ.'
        ),
        makeCuratedQuestion(
          'pq-youth-2',
          'idea_formation',
          'Những đặc điểm nào của người trẻ ảnh hưởng đến khả năng tiếp nhận cơ hội?',
          'Nghĩ đến cả điểm mạnh (nhạy bén công nghệ, dám thử) lẫn điểm cần rèn (kinh nghiệm, độ bền tâm lí).'
        ),
        makeCuratedQuestion(
          'pq-youth-3',
          'deepen_reasoning',
          'Nhu cầu được thử sức của người trẻ liên quan thế nào đến yêu cầu của thời đại hội nhập?',
          'Thời đại hội nhập thay đổi rất nhanh: điều gì khiến sự thử sức của người trẻ trở thành nguồn lực cần thiết?'
        ),
      ],
    },
    {
      id: 'br-youth-rao-can',
      direction: 'nguyen_nhan',
      branchLabel: 'Thuận lợi, khó khăn & rào cản',
      title:
        'Người trẻ có thể gặp những thuận lợi và khó khăn nào khi tiếp cận cơ hội phát triển? Những rào cản từ cộng đồng và bản thân hạn chế điều đó ra sao?',
      whyRelevant:
        'Phân tích bức tranh thực tế và gốc rễ rào cản từ hai phía: cộng đồng và chính người trẻ.',
      guidingHint: 'Tách rõ yếu tố bên ngoài (định kiến tuổi tác, thiếu mạng lưới) và bên trong (sợ sai, thiếu chuẩn bị).',
      isCustom: false,
      status: 'pending',
      targetQuestionCount: 2,
      questions: [
        makeCuratedQuestion(
          'pq-youth-4',
          'idea_formation',
          'Người trẻ có thể gặp những thuận lợi và khó khăn nào khi tiếp cận cơ hội phát triển?',
          'Nêu ít nhất 1 thuận lợi rõ nét của thời đại mở và 1 khó khăn thực tế khi cạnh tranh với người đi trước.'
        ),
        makeCuratedQuestion(
          'pq-youth-5',
          'causal_mechanism',
          'Những rào cản từ cộng đồng và từ bản thân người trẻ có thể hạn chế cơ hội phát triển như thế nào?',
          'Phân tích hai chiều: định kiến/sự thiếu tin tưởng từ cộng đồng và tâm lí e ngại/thiếu chủ động từ bản thân.'
        ),
      ],
    },
    {
      id: 'br-youth-nang-luc',
      direction: 'gia_tri',
      branchLabel: 'Phát huy năng lực trưởng thành',
      title:
        'Trong quá trình trưởng thành, việc được trao cơ hội có thể giúp người trẻ phát hiện và phát huy những năng lực nào của bản thân?',
      whyRelevant:
        'Làm rõ giá trị thiết thực của việc trao cơ hội đối với quá trình tự khám phá và trưởng thành.',
      guidingHint: 'Nghĩ đến các năng lực chỉ bộc lộ khi trực tiếp giải quyết vấn đề thật.',
      isCustom: false,
      status: 'pending',
      targetQuestionCount: 1,
      questions: [
        makeCuratedQuestion(
          'pq-youth-6',
          'deepen_reasoning',
          'Trong quá trình trưởng thành, việc được trao cơ hội có thể giúp người trẻ phát hiện và phát huy những năng lực nào của bản thân?',
          'Chỉ ra 2–3 năng lực cụ thể (tư duy giải quyết vấn đề, bản lĩnh chịu trách nhiệm, hợp tác...) và giải thích vì sao chỉ khi được thử sức mới lộ rõ.'
        ),
      ],
    },
    {
      id: 'br-youth-gioi-han',
      direction: 'goc_nhin_khac',
      branchLabel: 'Kinh nghiệm & ranh giới bỏ mặc',
      title:
        'Việc ưu tiên người đã có kinh nghiệm khi giao cơ hội quan trọng có cơ sở nào? Khi nào giao quyền quyết định cho người trẻ dễ trở thành bỏ mặc thay vì trao cơ hội?',
      whyRelevant:
        'Tạo chiều sâu phản biện và xác lập ranh giới tỉnh táo giữa trao cơ hội với buông lỏng trách nhiệm.',
      guidingHint: 'Công nhận điểm hợp lí của người có kinh nghiệm, rồi chỉ ra tiêu chí phân biệt trao quyền có đồng hành với bỏ mặc.',
      isCustom: false,
      status: 'pending',
      targetQuestionCount: 2,
      questions: [
        makeCuratedQuestion(
          'pq-youth-8',
          'counterargument',
          'Việc ưu tiên người đã có kinh nghiệm khi giao cơ hội quan trọng có cơ sở nào?',
          'Xét ở góc độ giảm thiểu rủi ro, tốc độ xử lí khủng hoảng và độ tin cậy trong các nhiệm vụ trọng yếu.'
        ),
        makeCuratedQuestion(
          'pq-youth-9',
          'condition_limit',
          'Khi nào giao quyền quyết định cho người trẻ dễ trở thành bỏ mặc thay vì trao cơ hội?',
          'Điều gì xảy ra nếu giao việc vượt xa năng lực mà không có mục tiêu rõ ràng, hướng dẫn hay cơ chế phản hồi?'
        ),
      ],
    },
    {
      id: 'br-youth-giai-phap',
      direction: 'giai_phap',
      branchLabel: 'Công bằng & nguyên tắc thử sức',
      title:
        'Gia đình, nhà trường và xã hội có thể thay đổi điều gì để cơ hội đến với người trẻ công bằng hơn? Em rút ra nguyên tắc nào để người mới có cơ hội thử sức?',
      whyRelevant:
        'Đề xuất thay đổi khả thi từ môi trường xung quanh và đúc kết nguyên tắc hành động của chính em.',
      guidingHint: 'Gắn giải pháp với từng chủ thể và chốt 1 nguyên tắc rõ ràng cho người mới thử sức.',
      isCustom: false,
      status: 'pending',
      targetQuestionCount: 2,
      questions: [
        makeCuratedQuestion(
          'pq-youth-7',
          'idea_formation',
          'Gia đình, nhà trường và xã hội có thể thay đổi điều gì để cơ hội đến với người trẻ công bằng hơn?',
          'Nêu ít nhất 1 thay đổi cụ thể cho mỗi môi trường (cách đánh giá minh bạch, cho phép thử và sửa sai an toàn...).'
        ),
        makeCuratedQuestion(
          'pq-youth-10',
          'condition_limit',
          'Từ điều em đã quan sát, đọc hoặc giả định, em rút ra nguyên tắc nào để người mới có cơ hội thử sức?',
          'Gợi ý cấu trúc nguyên tắc: bắt đầu từ phạm vi vừa sức, minh bạch tiêu chí, có người phản hồi và chịu trách nhiệm tương xứng.'
        ),
      ],
    },
  ];

  return {
    topicTitle: YOUTH_OPPORTUNITY_TOPIC_TITLE,
    topicPrompt: YOUTH_OPPORTUNITY_TOPIC_PROMPT,
    problemAnalysis,
    diagnosticQuiz,
    suggestedBranches,
  };
}

/**
 * Curated 3-section, 8-stage Sơ đồ dẫn dắt containing ALL 10 exact questions for
 * "Cần trao cơ hội cho người trẻ trong thời đại hội nhập ngày nay".
 */
export function buildYouthOpportunityGuidedMap(): GuidedQuestionMap {
  const stages: GuidedStage[] = [
    // PHẦN 1: HIỂU VẤN ĐỀ
    {
      id: 'gs-hieu_khai_niem',
      stepIndex: 1,
      sectionId: 'hieu_van_de',
      sectionLabel: GUIDED_SECTIONS.hieu_van_de.shortLabel,
      focusId: 'hieu_khai_niem',
      stageLabel: 'Hiểu khái niệm',
      bigQuestion:
        'Cơ hội phát triển khác với sự ưu ái dành riêng cho người trẻ ở điểm nào?',
      writingDirection:
        'Phân biệt rõ "cơ hội phát triển" với "sự ưu ái" và chỉ ra đặc điểm người trẻ ảnh hưởng tới việc tiếp nhận cơ hội.',
      subQuestions: [
        {
          id: 'gsq-y-1-1',
          question:
            'Cơ hội phát triển khác với sự ưu ái dành riêng cho người trẻ ở điểm nào?',
          writingHint: 'So sánh tiêu chuẩn đánh giá và trách nhiệm đi kèm',
          answer: '',
        },
        {
          id: 'gsq-y-1-2',
          question:
            'Những đặc điểm nào của người trẻ ảnh hưởng đến khả năng tiếp nhận cơ hội?',
          writingHint: 'Nêu cả điểm mạnh (linh hoạt, sáng tạo) và hạn chế cần rèn',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-hieu_van_de_dat_ra',
      stepIndex: 2,
      sectionId: 'hieu_van_de',
      sectionLabel: GUIDED_SECTIONS.hieu_van_de.shortLabel,
      focusId: 'hieu_van_de_dat_ra',
      stageLabel: 'Hiểu vấn đề đặt ra',
      bigQuestion:
        'Nhu cầu được thử sức của người trẻ liên quan thế nào đến yêu cầu của thời đại hội nhập?',
      writingDirection:
        'Làm rõ vì sao vấn đề trao cơ hội cho người trẻ lại cấp thiết trong bối cảnh hội nhập và chốt lập trường của em.',
      subQuestions: [
        {
          id: 'gsq-y-2-1',
          question:
            'Nhu cầu được thử sức của người trẻ liên quan thế nào đến yêu cầu của thời đại hội nhập?',
          writingHint: 'Chỉ ra đòi hỏi đổi mới, thích ứng của thời đại hội nhập',
          answer: '',
        },
        {
          id: 'gsq-y-2-2',
          question:
            'Từ mối liên hệ đó, em khẳng định lập trường của mình về việc trao cơ hội cho người trẻ như thế nào?',
          writingHint: 'Chốt 1 câu luận điểm rõ ràng, có thể kèm điều kiện',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },

    // PHẦN 2: BÀN LUẬN VẤN ĐỀ
    {
      id: 'gs-thuc_trang',
      stepIndex: 3,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'thuc_trang',
      stageLabel: 'Thực trạng',
      bigQuestion:
        'Người trẻ có thể gặp những thuận lợi và khó khăn nào khi tiếp cận cơ hội phát triển?',
      writingDirection:
        'Khắc họa bức tranh thực tế hai mặt (thuận lợi và khó khăn) khi người trẻ tìm kiếm cơ hội hiện nay.',
      subQuestions: [
        {
          id: 'gsq-y-3-1',
          question:
            'Người trẻ hiện nay có những thuận lợi nổi bật nào khi tiếp cận cơ hội phát triển?',
          writingHint: 'Công nghệ mở, học liệu toàn cầu, môi trường khởi nghiệp...',
          answer: '',
        },
        {
          id: 'gsq-y-3-2',
          question:
            'Ngược lại, đâu là những khó khăn phổ biến nhất khiến người trẻ khó bước vào cơ hội thật?',
          writingHint: 'Yêu cầu kinh nghiệm sẵn có, cạnh tranh gay gắt, thiếu kết nối...',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-nguyen_nhan',
      stepIndex: 4,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'nguyen_nhan',
      stageLabel: 'Nguyên nhân',
      bigQuestion:
        'Những rào cản từ cộng đồng và từ bản thân người trẻ có thể hạn chế cơ hội phát triển như thế nào?',
      writingDirection:
        'Phân tích nguyên nhân từ hai phía: định kiến/rào cản bên ngoài và tâm lí/năng lực tự thân.',
      subQuestions: [
        {
          id: 'gsq-y-4-1',
          question:
            'Những rào cản nào từ cộng đồng, tổ chức hoặc định kiến tuổi tác đang thu hẹp cơ hội của người trẻ?',
          writingHint: 'Tâm lí e ngại rủi ro, đánh giá bằng thâm niên hơn năng lực...',
          answer: '',
        },
        {
          id: 'gsq-y-4-2',
          question:
            'Từ chính bản thân người trẻ, thói quen hay nỗi sợ nào khiến họ tự đánh mất cơ hội?',
          writingHint: 'Sợ thất bại, thiếu chủ động chuẩn bị, dễ nản khi gặp áp lực...',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-hau_qua',
      stepIndex: 5,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'hau_qua',
      stageLabel: 'Hậu quả',
      bigQuestion:
        'Trong quá trình trưởng thành, việc được trao cơ hội có thể giúp người trẻ phát hiện và phát huy những năng lực nào của bản thân?',
      writingDirection:
        'Làm rõ tác động tích cực khi được trao cơ hội (và hệ quả nếu người trẻ bị tước mất không gian thử sức).',
      subQuestions: [
        {
          id: 'gsq-y-5-1',
          question:
            'Việc được trao cơ hội giúp người trẻ phát hiện và phát huy những năng lực nào trong quá trình trưởng thành?',
          writingHint: 'Giải quyết vấn đề, bản lĩnh chịu trách nhiệm, sáng tạo, hợp tác...',
          answer: '',
        },
        {
          id: 'gsq-y-5-2',
          question:
            'Nếu người trẻ không được trao cơ hội thử sức, cá nhân họ và xã hội hội nhập sẽ chịu hệ quả gì?',
          writingHint: 'Lãng phí nguồn lực trẻ, thui chột sự chủ động và sức đổi mới',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-giai_phap',
      stepIndex: 6,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'giai_phap',
      stageLabel: 'Giải pháp',
      bigQuestion:
        'Gia đình, nhà trường và xã hội có thể thay đổi điều gì để cơ hội đến với người trẻ công bằng hơn?',
      writingDirection:
        'Đề xuất giải pháp cụ thể cho từng môi trường để mở rộng cơ hội minh bạch và công bằng.',
      subQuestions: [
        {
          id: 'gsq-y-6-1',
          question:
            'Gia đình và nhà trường cần thay đổi cách tin tưởng, giao việc và đánh giá học sinh – người trẻ ra sao?',
          writingHint: 'Tạo không gian thử nghiệm an toàn, khuyến khích tự chủ',
          answer: '',
        },
        {
          id: 'gsq-y-6-2',
          question:
            'Doanh nghiệp và xã hội cần cơ chế minh bạch nào để người trẻ có cơ hội cạnh tranh công bằng?',
          writingHint: 'Tuyển chọn theo năng lực thực chất, chương trình cố vấn cho người mới',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },

    // PHẦN 3: MỞ RỘNG VẤN ĐỀ
    {
      id: 'gs-quan_diem_trai_chieu',
      stepIndex: 7,
      sectionId: 'mo_rong_van_de',
      sectionLabel: GUIDED_SECTIONS.mo_rong_van_de.shortLabel,
      focusId: 'quan_diem_trai_chieu',
      stageLabel: 'Quan điểm trái chiều',
      bigQuestion:
        'Việc ưu tiên người đã có kinh nghiệm khi giao cơ hội quan trọng có cơ sở nào? Khi nào giao quyền quyết định cho người trẻ dễ trở thành bỏ mặc thay vì trao cơ hội?',
      writingDirection:
        'Đối thoại công tâm với quan điểm ưu tiên người có kinh nghiệm và chỉ rõ ranh giới giữa trao cơ hội với bỏ mặc.',
      subQuestions: [
        {
          id: 'gsq-y-7-1',
          question:
            'Việc ưu tiên người đã có kinh nghiệm khi giao cơ hội quan trọng có cơ sở nào?',
          writingHint: 'Xét tính an toàn, khả năng kiểm soát rủi ro ở việc hệ trọng',
          answer: '',
        },
        {
          id: 'gsq-y-7-2',
          question:
            'Khi nào giao quyền quyết định cho người trẻ dễ trở thành bỏ mặc thay vì trao cơ hội?',
          writingHint: 'Thiếu hướng dẫn, thiếu giới hạn an toàn, thiếu phản hồi đồng hành',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-mo_rong_lien_he',
      stepIndex: 8,
      sectionId: 'mo_rong_van_de',
      sectionLabel: GUIDED_SECTIONS.mo_rong_van_de.shortLabel,
      focusId: 'mo_rong_lien_he',
      stageLabel: 'Mở rộng & Liên hệ bản thân',
      bigQuestion:
        'Từ điều em đã quan sát, đọc hoặc giả định, em rút ra nguyên tắc nào để người mới có cơ hội thử sức?',
      writingDirection:
        'Mở rộng sang nguyên tắc trao cơ hội bền vững cho người mới và liên hệ chuẩn bị của chính bản thân em.',
      subQuestions: [
        {
          id: 'gsq-y-8-1',
          question:
            'Từ điều em đã quan sát, đọc hoặc giả định, em rút ra nguyên tắc nào để người mới có cơ hội thử sức?',
          writingHint: 'VD: Thử sức theo nấc thang, minh bạch tiêu chí, có cố vấn phản hồi',
          answer: '',
        },
        {
          id: 'gsq-y-8-2',
          question:
            'Với tư cách người trẻ, em cần tự chuẩn bị năng lực và thái độ nào để xứng đáng khi cơ hội đến?',
          writingHint: 'Gắn với hành động cụ thể của bản thân trong học tập và đời sống',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
  ];

  return {
    schemaVersion: 2,
    activeStageIndex: 0,
    generatedByAi: false,
    updatedAt: new Date().toISOString(),
    stages,
  };
}

/**
 * Curated, concrete, verifiable evidence packs tailored to each specific topic.
 * Returns [] for arbitrary custom topics so the client knows it can fetch AI evidence on demand.
 */
export function getCuratedEvidenceForTopic(
  topicTitle: string,
  topicPrompt: string
): TopicEvidenceSuggestion[] {
  const norm = normalizeVietnameseForMatch(`${topicTitle || ''} ${topicPrompt || ''}`);

  if (isYouthOpportunityTopic(norm)) {
    return [
      {
        id: 'ev-youth-1',
        title: 'Học sinh – sinh viên Việt Nam khẳng định năng lực tại sân chơi khoa học quốc tế (ISEF, Robocon)',
        category: 'nhan_vat',
        summary:
          'Khi được nhà trường và các viện nghiên cứu trao phòng thí nghiệm, kinh phí thử nghiệm và người hướng dẫn, nhiều nhóm học sinh THPT Việt Nam đã đạt giải tại Hội thi Khoa học Kỹ thuật Quốc tế (Regeneron ISEF) và cuộc thi Robocon châu Á – Thái Bình Dương.',
        sourceHint: 'Bộ GD&ĐT, thông cáo các mùa Regeneron ISEF và ABU Robocon (nên kiểm tra năm và tên dự án cụ thể).',
        howToUse:
          'Dùng để chứng minh khi có không gian thử sức và định hướng, người trẻ bộc lộ năng lực sáng tạo và giải quyết vấn đề vượt mong đợi.',
        suggestedAngle: 'Giá trị & phát huy năng lực',
      },
      {
        id: 'ev-youth-2',
        title: 'Mô hình Quản trị viên tập sự (Management Trainee) và Thực tập có cố vấn tại doanh nghiệp',
        category: 'thuc_te',
        summary:
          'Nhiều tập đoàn đa quốc gia và doanh nghiệp công nghệ tại Việt Nam xây dựng lộ trình luân chuyển phòng ban 12–24 tháng, giao dự án thật ở quy mô kiểm soát kèm quản lý cố vấn trực tiếp cho sinh viên mới ra trường.',
        sourceHint: 'Quan sát thực tế tuyển dụng sinh viên mới ra trường tại các tập đoàn công nghệ, FMCG, ngân hàng.',
        howToUse:
          'Minh họa rõ ranh giới giữa "trao cơ hội có đồng hành và tiêu chuẩn" với "bỏ mặc" hay "ưu ái không tiêu chí".',
        suggestedAngle: 'Giải pháp & nguyên tắc thử sức',
      },
      {
        id: 'ev-youth-3',
        title: 'Nghịch lý tuyển dụng "yêu cầu kinh nghiệm ngay ở vị trí đầu vào"',
        category: 'so_lieu',
        summary:
          'Trên nhiều nền tảng tuyển dụng, không ít vị trí dành cho nhân sự mới vẫn đòi hỏi 1–2 năm kinh nghiệm sẵn có, tạo vòng luẩn quẩn: không được trao việc thì không có kinh nghiệm, không có kinh nghiệm lại khó được trao việc.',
        sourceHint: 'Các báo cáo thị trường lao động trẻ hằng năm của ILO, Tổng cục Thống kê hoặc khảo sát tuyển dụng sinh viên.',
        howToUse:
          'Làm bằng chứng thực trạng cho rào cản từ phía tổ chức và tâm lí ưu tiên người đã có thâm niên.',
        suggestedAngle: 'Thực trạng & rào cản',
      },
      {
        id: 'ev-youth-4',
        title: 'Đội ngũ kỹ sư, nhà sáng lập trẻ trong lĩnh vực chuyển đổi số và sản phẩm sáng tạo',
        category: 'thuc_te',
        summary:
          'Trong các lĩnh vực mới như trí tuệ nhân tạo, giáo dục số, thương mại điện tử hay truyền thông đa phương tiện, chính người trẻ thường là nhóm cập nhật công cụ nhanh nhất và tạo ra sản phẩm đáp ứng thói quen thời đại hội nhập.',
        sourceHint: 'Quan sát các cuộc thi khởi nghiệp sinh viên quốc gia (SV-STARTUP) và hệ sinh thái công nghệ trẻ Việt Nam.',
        howToUse:
          'Nối trực tiếp nhu cầu thử sức của người trẻ với đòi hỏi đổi mới liên tục của thời đại hội nhập.',
        suggestedAngle: 'Hiểu vấn đề & hội nhập',
      },
      {
        id: 'ev-youth-5',
        title: 'Rủi ro ở các dự án trọng yếu đòi hỏi kinh nghiệm xử lý khủng hoảng',
        category: 'nghien_cuu',
        summary:
          'Trong những lĩnh vực có biên độ sai sót thấp như y khoa chuyên sâu, vận hành hạ tầng hoặc tài chính quy mô lớn, việc giao quyết định cuối cùng cho người có kinh nghiệm dày dặn nhằm bảo vệ an toàn chung là có cơ sở thực tiễn.',
        sourceHint: 'Quy trình phân cấp trách nhiệm nghề nghiệp trong y tế, hàng không, kỹ thuật công trình.',
        howToUse:
          'Dùng ở phần phản biện để thừa nhận cơ sở hợp lí của việc ưu tiên người có kinh nghiệm, từ đó đề xuất nguyên tắc trao cơ hội theo nấc thang.',
        suggestedAngle: 'Quan điểm trái chiều',
      },
    ];
  }

  if (norm.includes('tri tue nhan tao') || norm.includes('dung ai') || norm.includes('bang ai')) {
    return [
      {
        id: 'ev-ai-1',
        title: 'Khuyến nghị của UNESCO về sử dụng AI tạo sinh trong giáo dục (2023)',
        category: 'nghien_cuu',
        summary:
          'UNESCO nhấn mạnh AI chỉ nên đóng vai trò hỗ trợ cá nhân hóa học tập và phản hồi, tuyệt đối không thay thế năng lực tư duy phản biện và tự diễn đạt của học sinh.',
        sourceHint: 'Báo cáo "Guidance for generative AI in education and research" — UNESCO.',
        howToUse: 'Củng cố luận cứ về ranh giới giữa khai phóng tư duy và sự lệ thuộc công cụ.',
        suggestedAngle: 'Nguyên tắc & giải pháp',
      },
      {
        id: 'ev-ai-2',
        title: 'Hiện tượng "ảo giác thông tin" (hallucination) khi tra cứu không kiểm chứng',
        category: 'thuc_te',
        summary:
          'Nhiều học sinh sao chép nguyên văn câu trả lời của chatbot gặp phải dẫn chứng bịa đặt hoặc số liệu sai lệch do thiếu kỹ năng đọc phản biện và kiểm chứng nguồn.',
        sourceHint: 'Trải nghiệm thực tế học đường và các nghiên cứu về độ tin cậy của mô hình ngôn ngữ.',
        howToUse: 'Chứng minh tác hại trực tiếp khi giao phó hoàn toàn tư duy cho AI.',
        suggestedAngle: 'Hậu quả & phản biện',
      },
      {
        id: 'ev-ai-3',
        title: 'Ứng dụng AI hỗ trợ dịch thuật, luyện ngoại ngữ và giải thích khái niệm khó',
        category: 'thuc_te',
        summary:
          'Học sinh vùng xa có thể tiếp cận kho tri thức mở, luyện phản xạ ngoại ngữ và tự kiểm tra lỗi ngữ pháp nhanh hơn nhờ công cụ AI nếu biết đặt câu hỏi đúng.',
        sourceHint: 'Quan sát thực tế tự học của học sinh THPT và sinh viên hiện nay.',
        howToUse: 'Làm rõ mặt tích cực khi người học giữ vai trò chủ động.',
        suggestedAngle: 'Thực trạng & mặt tích cực',
      },
    ];
  }

  if (norm.includes('ap luc dong trang lua') || norm.includes('peer pressure')) {
    return [
      {
        id: 'ev-peer-1',
        title: 'Hiệu ứng "so sánh hướng lên" trên mạng xã hội',
        category: 'nghien_cuu',
        summary:
          'Các nghiên cứu tâm lí học truyền thông chỉ ra người dùng thường đăng tải khoảnh khắc thành công nổi bật nhất, khiến người xem trẻ dễ ngộ nhận mình tụt hậu dù đang tiến bộ bình thường.',
        sourceHint: 'Lí thuyết so sánh xã hội (Leon Festinger) và khảo sát sức khỏe tâm thần thanh thiếu niên.',
        howToUse: 'Giải thích cơ chế nguyên nhân vì sao áp lực đồng trang lứa ngày càng nặng trong kỷ nguyên số.',
        suggestedAngle: 'Nguyên nhân',
      },
      {
        id: 'ev-peer-2',
        title: 'Nhóm học tập cùng tiến trong lớp học và câu lạc bộ học thuật',
        category: 'thuc_te',
        summary:
          'Khi bạn bè chia sẻ phương pháp học thay vì khoe thành tích, áp lực đồng trang lứa chuyển hóa thành động lực tự giác rèn kỷ luật và cải thiện kỹ năng.',
        sourceHint: 'Trải nghiệm thực tế tại các nhóm ôn thi, CLB tranh biện, nghiên cứu khoa học học đường.',
        howToUse: 'Chứng minh áp lực đồng trang lứa có thể mang giá trị tích cực khi có môi trường lành mạnh.',
        suggestedAngle: 'Phản biện & mặt tích cực',
      },
    ];
  }

  if (norm.includes('doc sau') || norm.includes('video ngan')) {
    return [
      {
        id: 'ev-read-1',
        title: 'Khái niệm "đọc lướt bề mặt" và suy giảm sức bền tập trung',
        category: 'nghien_cuu',
        summary:
          'Nhà khoa học thần kinh ngôn ngữ Maryanne Wolf cảnh báo thói quen tiêu thụ nội dung cực ngắn liên tục khiến não bộ quen với kích thích nhanh và giảm khả năng phân tích văn bản dài.',
        sourceHint: 'Tác phẩm "Reader, Come Home" của GS. Maryanne Wolf.',
        howToUse: 'Củng cố luận cứ về giá trị không thể thay thế của đọc sâu đối với tư duy phân tích.',
        suggestedAngle: 'Hậu quả & giá trị đọc sâu',
      },
      {
        id: 'ev-read-2',
        title: 'Video ngắn tóm tắt kiến thức làm cầu nối khơi gợi hứng thú đọc sách',
        category: 'thuc_te',
        summary:
          'Nhiều kênh giới thiệu sách ngắn trên mạng giúp học sinh tìm đúng cuốn sách phù hợp trước khi dành thời gian đọc trọn vẹn tác phẩm gốc.',
        sourceHint: 'Các cộng đồng BookTok / giới thiệu sách học đường hiện nay.',
        howToUse: 'Dùng cho góc nhìn cân bằng: kết hợp tiếp nhận nhanh để chọn lọc và đọc sâu để hiểu bản chất.',
        suggestedAngle: 'Quan điểm trái chiều & giải pháp',
      },
    ];
  }

  if (norm.includes('song xanh') || norm.includes('moi truong')) {
    return [
      {
        id: 'ev-green-1',
        title: 'Các chiến dịch thu gom rác thải nhựa và tái chế do sinh viên khởi xướng',
        category: 'thuc_te',
        summary:
          'Nhiều câu lạc bộ môi trường học đường duy trì hoạt động đổi rác tái chế lấy cây xanh, giảm ly nhựa dùng một lần tại căng-tin trường học.',
        sourceHint: 'Các hoạt động Đoàn – Hội, nhóm Sài Gòn Xanh, Hà Nội Xanh và CLB môi trường trường học.',
        howToUse: 'Chứng minh sức lan tỏa thực tế khi người trẻ hành động bền bỉ.',
        suggestedAngle: 'Thực trạng & mặt tích cực',
      },
      {
        id: 'ev-green-2',
        title: 'Khoảng cách giữa khẩu hiệu "sống xanh" và thói quen tiêu dùng nhanh',
        category: 'thuc_te',
        summary:
          'Một bộ phận người trẻ hưởng ứng chụp ảnh check-in trào lưu xanh nhưng vẫn mua sắm thời trang nhanh hoặc đặt đồ ăn dùng nhiều bao bì nhựa mỗi ngày.',
        sourceHint: 'Quan sát đời sống tiêu dùng đô thị và các bài phân tích về "tẩy xanh" (greenwashing).',
        howToUse: 'Làm rõ ranh giới giữa trách nhiệm thực chất và trào lưu hình thức.',
        suggestedAngle: 'Phản biện & thực trạng',
      },
    ];
  }

  if (norm.includes('ban sac van hoa') || norm.includes('toan cau hoa')) {
    return [
      {
        id: 'ev-culture-1',
        title: 'Người trẻ làm mới chất liệu văn hóa dân gian trong âm nhạc, mỹ thuật và điện ảnh',
        category: 'nhan_vat',
        summary:
          'Nhiều nghệ sĩ và nhóm sáng tạo trẻ Việt Nam kết hợp âm nhạc dân gian, cổ phục, văn học truyền thống với công nghệ sản xuất hiện đại, đưa bản sắc Việt tiếp cận khán giả quốc tế.',
        sourceHint: 'Các dự án cổ phục Việt, sản phẩm âm nhạc kết hợp chất liệu dân gian của nghệ sĩ trẻ Việt Nam.',
        howToUse: 'Chứng minh hội nhập có bản lĩnh giúp văn hóa truyền thống sống động hơn thay vì bảo thủ khép kín.',
        suggestedAngle: 'Hội nhập & sáng tạo',
      },
    ];
  }

  return [];
}

