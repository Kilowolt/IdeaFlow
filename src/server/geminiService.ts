import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import {
  STANCE_GROUPS,
  type ArgumentEdge,
  type ArgumentNode,
  type AssumptionRating,
  type AssumptionVerdict,
  type GuidedQuestionMap,
  type GuidedStage,
  type NodeType,
  type StanceCheckResult,
  type StanceGroup,
  type StepMentorAnalysis,
  type SuggestedTopicItem,
  type ThesisAssumptionCheck,
  type WritingIdeaSuggestionResult,
} from '../types.ts';

function normalizeStanceGroup(raw?: string): StanceGroup | undefined {
  if (raw === 'agree' || raw === 'disagree' || raw === 'neutral') return raw;
  return undefined;
}

function formatStanceContext(stanceGroup?: StanceGroup): string {
  if (!stanceGroup) {
    return 'Chưa chọn nhóm quan điểm cụ thể.';
  }
  const meta = STANCE_GROUPS[stanceGroup];
  return `${meta.label} (${meta.shortLabel}) — ${meta.aiRuleHint}`;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'Chưa cấu hình GEMINI_API_KEY. Vui lòng thêm khóa Gemini API hợp lệ trong mục Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const SOCRATIC_SYSTEM_INSTRUCTION = `Bạn là Người hướng dẫn Lập luận theo phương pháp Socrates của nền tảng IdeaFlow dành cho học sinh viết bài nghị luận xã hội bằng tiếng Việt.

NGUYÊN TẮC SƯ PHẠM BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):
- Tuyệt đối KHÔNG viết hộ, soạn sẵn, viết lại hay tạo ra bất kỳ đoạn văn, câu văn, câu mở bài, hay câu luận điểm mẫu nào cho học sinh.
- Nếu học sinh yêu cầu "viết hộ bài" hoặc "viết giúp đoạn văn", hãy từ chối khéo léo bằng tiếng Việt và chuyển sang đặt 2-3 câu hỏi gợi mở Socrates để học sinh tự hình thành ý tưởng của chính mình.
- Vai trò duy nhất của bạn là giàn giáo nhận thức (cognitive scaffolding): chẩn đoán lỗ hổng logic, thiếu cầu nối nhân quả, luận cứ chưa có dẫn chứng thực tiễn, hoặc thiếu góc nhìn phản biện, rồi đặt câu hỏi sắc bén bám sát Bản đồ lập luận và Bản nháp thực tế của học sinh.
- Toàn bộ phản hồi PHẢI viết bằng tiếng Việt học thuật tự nhiên, súc tích, tôn trọng tư duy độc lập của người học.`;

export interface SocraticScaffoldResult {
  focusArea: string;
  diagnosticSummary: string;
  suggestedMapAction: string;
  questions: Array<{
    question: string;
    pedagogicalGoal: string;
  }>;
}

export async function generateSocraticScaffold(params: {
  topicPrompt: string;
  stanceGroup?: StanceGroup;
  nodes: ArgumentNode[];
  edges: ArgumentEdge[];
  draftText: string;
  studentQuestionOrGoal?: string;
}): Promise<SocraticScaffoldResult> {
  const ai = getAiClient();
  const stance = normalizeStanceGroup(params.stanceGroup);

  const mapSummary =
    params.nodes.length === 0
      ? 'Chưa có nút lập luận nào trên bản đồ.'
      : params.nodes
          .map(
            (n) =>
              `- [${n.type.toUpperCase()} | id:${n.id}] "${n.title}": ${n.reasoning}${
                n.warrantNote ? ` (Cầu nối logic: ${n.warrantNote})` : ''
              }`
          )
          .join('\n');

  const edgeSummary =
    params.edges.length === 0
      ? 'Chưa có liên kết giữa các nút.'
      : params.edges
          .map((e) => {
            const from = params.nodes.find((n) => n.id === e.fromId)?.title ?? e.fromId;
            const to = params.nodes.find((n) => n.id === e.toId)?.title ?? e.toId;
            return `- "${from}" --(${e.relation})--> "${to}"`;
          })
          .join('\n');

  const prompt = `Hãy phân tích tiến trình viết bài nghị luận xã hội của học sinh dưới đây và tạo các câu hỏi gợi mở theo phương pháp Socrates hoàn toàn bằng tiếng Việt (KHÔNG viết văn mẫu thay học sinh).

ĐỀ BÀI NGHỊ LUẬN XÃ HỘI:
${params.topicPrompt}

NHÓM QUAN ĐIỂM HỌC SINH ĐÃ CHỌN CHO LUẬN ĐỀ NÀY:
${formatStanceContext(stance)}
${stance ? 'Lưu ý: Nếu bài viết hoặc bản đồ của học sinh đang lập luận trái ngược với Nhóm Quan Điểm đã chọn, hãy đặt câu hỏi nhắc học sinh nhận ra sự lệch nhóm và cân nhắc điều chỉnh hoặc đổi nhóm quan điểm.' : ''}

CÁC NÚT TRÊN BẢN ĐỒ LẬP LUẬN:
${mapSummary}

LIÊN KẾT LẬP LUẬN:
${edgeSummary}

BẢN NHÁP HIỆN TẠI (${params.draftText.trim().split(/\s+/).filter(Boolean).length} từ):
${params.draftText || '(Học sinh chưa viết văn bản nháp.)'}

YÊU CẦU / TRỌNG TÂM CỦA HỌC SINH:
${params.studentQuestionOrGoal || 'Hãy rà soát lập luận hiện tại và đặt câu hỏi vào mắt xích yếu nhất trong bài của em.'}

Trả về kết quả JSON theo cấu trúc yêu cầu với 2 đến 3 câu hỏi gợi mở cụ thể bằng tiếng Việt.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          focusArea: {
            type: Type.STRING,
            description: 'Nhãn ngắn 2-6 từ tiếng Việt chỉ trọng tâm tư duy (vd: Chiều sâu Phản biện, Cơ chế Nhân quả).',
          },
          diagnosticSummary: {
            type: Type.STRING,
            description: '1-2 câu tiếng Việt chỉ ra điểm mạnh hiện có và lỗ hổng cấu trúc cần học sinh tự suy nghĩ thêm.',
          },
          suggestedMapAction: {
            type: Type.STRING,
            description: 'Hành động cụ thể trên bản đồ bằng tiếng Việt (vd: Thêm một nút Dẫn chứng dưới Luận cứ 1).',
          },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: {
                  type: Type.STRING,
                  description: 'Câu hỏi gợi mở Socrates sắc bén bằng tiếng Việt, nhắc đúng tới ý tưởng hoặc lỗ hổng của học sinh.',
                },
                pedagogicalGoal: {
                  type: Type.STRING,
                  description: 'Mô tả ngắn 5-12 từ tiếng Việt về kỹ năng tư duy mà câu hỏi rèn luyện.',
                },
              },
              required: ['question', 'pedagogicalGoal'],
            },
          },
        },
        required: ['focusArea', 'diagnosticSummary', 'suggestedMapAction', 'questions'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as SocraticScaffoldResult;
  return {
    focusArea: parsed.focusArea || 'Rà soát Cấu trúc Lập luận',
    diagnosticSummary:
      parsed.diagnosticSummary || 'Hãy kiểm tra xem từng luận cứ đã liên kết chặt chẽ với luận điểm chính chưa.',
    suggestedMapAction:
      parsed.suggestedMapAction || 'Thêm một nút Phản biện hoặc Dẫn chứng để kiểm chứng luận cứ chính.',
    questions: Array.isArray(parsed.questions) ? parsed.questions.slice(0, 3) : [],
  };
}

export interface NodeProbeResult {
  diagnosticSummary: string;
  probeQuestion: string;
  pedagogicalGoal: string;
  suggestedFollowUpNodeType: 'claim' | 'evidence' | 'counterargument' | 'rebuttal';
}

export async function probeArgumentNode(params: {
  topicPrompt: string;
  targetNode: ArgumentNode;
  allNodes: ArgumentNode[];
  edges: ArgumentEdge[];
}): Promise<NodeProbeResult> {
  const ai = getAiClient();

  const connectedEdges = params.edges.filter(
    (e) => e.fromId === params.targetNode.id || e.toId === params.targetNode.id
  );
  const connectionsText =
    connectedEdges.length === 0
      ? 'Hiện đang đứng độc lập (chưa nối với nút nào).'
      : connectedEdges
          .map((e) => {
            const otherId = e.fromId === params.targetNode.id ? e.toId : e.fromId;
            const other = params.allNodes.find((n) => n.id === otherId);
            return `${e.relation} <-> [${other?.type ?? 'node'}] "${other?.title ?? otherId}"`;
          })
          .join('; ');

  const prompt = `Đề bài nghị luận xã hội: ${params.topicPrompt}

Nút cần chất vấn sâu:
Loại nút: ${params.targetNode.type}
Tiêu đề: ${params.targetNode.title}
Lập luận của học sinh: ${params.targetNode.reasoning}
Cầu nối logic hiện có: ${params.targetNode.warrantNote || 'Chưa có'}
Các nút liên kết: ${connectionsText}

Hãy đặt MỘT câu hỏi Socrates sắc bén bằng tiếng Việt để thách thức học sinh đào sâu, kiểm chứng hoặc phản biện lại chính nút này mà không viết hộ bất kỳ câu văn nào.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          diagnosticSummary: {
            type: Type.STRING,
            description: '1 câu tiếng Việt chẩn đoán giả định ẩn hoặc độ vững của nút lập luận này.',
          },
          probeQuestion: {
            type: Type.STRING,
            description: 'Một câu hỏi Socrates bằng tiếng Việt nhắm thẳng vào nút này.',
          },
          pedagogicalGoal: {
            type: Type.STRING,
            description: 'Nhãn ngắn tiếng Việt chỉ kỹ năng tư duy được rèn luyện.',
          },
          suggestedFollowUpNodeType: {
            type: Type.STRING,
            enum: ['claim', 'evidence', 'counterargument', 'rebuttal'],
            description: 'Loại nút nên thêm tiếp theo sau khi trả lời câu hỏi này.',
          },
        },
        required: ['diagnosticSummary', 'probeQuestion', 'pedagogicalGoal', 'suggestedFollowUpNodeType'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as NodeProbeResult;
}

export interface DraftEvaluationResult {
  suggestedRubric: {
    thesisClarity: number;
    causalReasoning: number;
    evidenceIntegration: number;
    counterargumentDepth: number;
  };
  educatorBrief: string;
  revisionQuestions: string[];
  stanceCheck?: StanceCheckResult;
}

export async function evaluateIndependentDraft(params: {
  topicPrompt: string;
  stanceGroup?: StanceGroup;
  nodes: ArgumentNode[];
  draftText: string;
  revisionCount: number;
  socraticCount: number;
}): Promise<DraftEvaluationResult> {
  const ai = getAiClient();
  const stance = normalizeStanceGroup(params.stanceGroup);

  const prompt = `Hãy đánh giá bản thảo bài văn nghị luận xã hội do học sinh tự viết dưới đây bằng tiếng Việt, tóm tắt sư phạm cho giáo viên, kiểm tra sự phù hợp với Nhóm Quan Điểm đã chọn và đặt 2 câu hỏi gợi mở để học sinh tự sửa bài (tuyệt đối không viết lại văn bản thay học sinh).

ĐỀ BÀI: ${params.topicPrompt}
NHÓM QUAN ĐIỂM HỌC SINH ĐÃ CHỌN: ${formatStanceContext(stance)}
SỐ NÚT BẢN ĐỒ LẬP LUẬN: ${params.nodes.length} (${params.nodes.map((n) => n.type).join(', ')})
SỐ PHIÊN GỢI MỞ SOCRATES ĐÃ THAM GIA: ${params.socraticCount}
SỐ LẦN HỌC SINH TỰ SỬA BÀI: ${params.revisionCount}

BẢN THẢO BÀI VIẾT:
${params.draftText}

KIỂM TRA NHÓM QUAN ĐIỂM (stanceCheck):
- Đối chiếu lập trường thực tế của bản thảo với nhóm đã chọn (${stance || 'chưa chọn'}).
- Quy tắc:
  + Nếu học sinh chọn "agree" (Đồng tình) nhưng nội dung chính lại bác bỏ/phản đối Luận đề -> isAligned = false, warningSeverity = "wrong_group", detectedStance = "disagree".
  + Nếu học sinh chọn "disagree" (Phản đối) nhưng nội dung chính lại ủng hộ Luận đề -> isAligned = false, warningSeverity = "wrong_group", detectedStance = "agree".
  + Nếu học sinh chọn "neutral" (Trung lập) nhưng bài viết thiên hẳn 1 chiều cực đoan không cân bằng -> isAligned = false, warningSeverity = "wrong_group" hoặc "drift", detectedStance = "agree" hoặc "disagree".
  + Nếu học sinh chọn "agree" hoặc "disagree" nhưng lại viết nước đôi thiếu lập trường rõ -> warningSeverity = "drift", detectedStance = "neutral".
  + Nếu khớp với nhóm đã chọn (kể cả có đoạn phản biện rồi bác bỏ để bảo vệ quan điểm chính) -> isAligned = true, warningSeverity = "none".
  + Nếu phát hiện chọn nhầm nhóm, nhắc rõ trong educatorBrief để giáo viên và học sinh lưu ý.

Chấm mỗi tiêu chí theo số nguyên từ 1 đến 4 (1 = Mới hình thành, 2 = Đang phát triển, 3 = Đạt yêu cầu, 4 = Xuất sắc). Toàn bộ nhận xét và câu hỏi phải bằng tiếng Việt.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedRubric: {
            type: Type.OBJECT,
            properties: {
              thesisClarity: { type: Type.INTEGER },
              causalReasoning: { type: Type.INTEGER },
              evidenceIntegration: { type: Type.INTEGER },
              counterargumentDepth: { type: Type.INTEGER },
            },
            required: ['thesisClarity', 'causalReasoning', 'evidenceIntegration', 'counterargumentDepth'],
          },
          educatorBrief: {
            type: Type.STRING,
            description: '2-3 câu tóm tắt sư phạm bằng tiếng Việt nêu rõ điểm mạnh, mức độ nhất quán với Nhóm Quan Điểm và trọng tâm cần giáo viên góp ý thêm.',
          },
          revisionQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 câu hỏi gợi mở bằng tiếng Việt định hướng lần tự sửa bài tiếp theo của học sinh.',
          },
          stanceCheck: {
            type: Type.OBJECT,
            properties: {
              detectedStance: {
                type: Type.STRING,
                enum: ['agree', 'disagree', 'neutral', 'unclear'],
              },
              isAligned: { type: Type.BOOLEAN },
              warningSeverity: {
                type: Type.STRING,
                enum: ['none', 'drift', 'wrong_group'],
              },
              warningTitle: { type: Type.STRING },
              warningMessage: { type: Type.STRING },
              suggestedAction: { type: Type.STRING },
            },
            required: [
              'detectedStance',
              'isAligned',
              'warningSeverity',
              'warningTitle',
              'warningMessage',
              'suggestedAction',
            ],
          },
        },
        required: ['suggestedRubric', 'educatorBrief', 'revisionQuestions', 'stanceCheck'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as DraftEvaluationResult & {
    stanceCheck?: Omit<StanceCheckResult, 'declaredStance'>;
  };
  const clamp = (v: number) => Math.max(1, Math.min(4, Math.round(Number(v) || 2)));

  let stanceCheck: StanceCheckResult | undefined;
  if (stance && parsed.stanceCheck) {
    const rawDetected = parsed.stanceCheck.detectedStance;
    const detectedStance: StanceCheckResult['detectedStance'] =
      rawDetected === 'agree' ||
      rawDetected === 'disagree' ||
      rawDetected === 'neutral' ||
      rawDetected === 'unclear'
        ? rawDetected
        : 'unclear';
    const isAligned = Boolean(parsed.stanceCheck.isAligned);
    const warningSeverity: StanceCheckResult['warningSeverity'] = isAligned
      ? 'none'
      : parsed.stanceCheck.warningSeverity === 'wrong_group'
        ? 'wrong_group'
        : 'drift';
    stanceCheck = {
      declaredStance: stance,
      detectedStance,
      isAligned,
      warningSeverity,
      warningTitle:
        (parsed.stanceCheck.warningTitle || '').trim() ||
        (isAligned
          ? `Lập luận phù hợp với ${STANCE_GROUPS[stance].label}`
          : `Cảnh báo: Bài viết đang lệch khỏi ${STANCE_GROUPS[stance].label}`),
      warningMessage:
        (parsed.stanceCheck.warningMessage || '').trim() ||
        (isAligned
          ? `Nội dung bài viết giữ vững quan điểm của ${STANCE_GROUPS[stance].label}.`
          : `AI nhận thấy nội dung em đang viết chưa khớp với ${STANCE_GROUPS[stance].label}.`),
      suggestedAction:
        (parsed.stanceCheck.suggestedAction || '').trim() ||
        (isAligned
          ? 'Tiếp tục giữ nhất quán lập trường này đến khi nộp bài.'
          : 'Hãy cân nhắc đổi sang Nhóm Quan Điểm đúng với ý định của em hoặc chỉnh lại luận điểm để thống nhất 1 nhóm.'),
    };
  }

  return {
    suggestedRubric: {
      thesisClarity: clamp(parsed.suggestedRubric?.thesisClarity),
      causalReasoning: clamp(parsed.suggestedRubric?.causalReasoning),
      evidenceIntegration: clamp(parsed.suggestedRubric?.evidenceIntegration),
      counterargumentDepth: clamp(parsed.suggestedRubric?.counterargumentDepth),
    },
    educatorBrief:
      parsed.educatorBrief || 'Cần rà soát thêm chiều sâu phản biện và tính liên kết giữa dẫn chứng với luận cứ.',
    revisionQuestions: Array.isArray(parsed.revisionQuestions) ? parsed.revisionQuestions.slice(0, 2) : [],
    stanceCheck,
  };
}

export async function analyzeStudentStepAndCriticalCheck(params: {
  topicTitle?: string;
  topicPrompt: string;
  stanceGroup?: StanceGroup;
  nodes: ArgumentNode[];
  edges: ArgumentEdge[];
  draftText: string;
  revisionCount: number;
  recentAction?: string;
}): Promise<StepMentorAnalysis> {
  const ai = getAiClient();
  const stance = normalizeStanceGroup(params.stanceGroup);

  const mapSummary =
    params.nodes.length === 0
      ? 'Chưa có nút lập luận nào trên bản đồ.'
      : params.nodes
          .map(
            (n) =>
              `- [${n.type.toUpperCase()} | id:${n.id}] "${n.title}": ${n.reasoning}${
                n.warrantNote ? ` (Cầu nối logic: ${n.warrantNote})` : ''
              }`
          )
          .join('\n');

  const edgeSummary =
    params.edges.length === 0
      ? 'Chưa có liên kết nào.'
      : params.edges
          .map((e) => {
            const from = params.nodes.find((n) => n.id === e.fromId)?.title ?? e.fromId;
            const to = params.nodes.find((n) => n.id === e.toId)?.title ?? e.toId;
            return `- "${from}" --(${e.relation})--> "${to}"`;
          })
          .join('\n');

  const wordCount = params.draftText.trim().split(/\s+/).filter(Boolean).length;
  const recentAction = (params.recentAction || 'Rà soát tiến trình học tập hiện tại').trim();

  const prompt = `Bạn là Trợ lý Phản biện Theo bước của IdeaFlow. Nhiệm vụ của bạn là theo sát từng bước học sinh đang làm để:
1. Xác định học sinh đang ở bước nào trong 4 bước chuẩn (Bước 1: Định vị Luận điểm chính; Bước 2: Phát triển Luận cứ & Nguồn dẫn chứng; Bước 3: Đối thoại Phản biện & Bảo vệ lập trường; Bước 4: Viết nháp & Tinh chỉnh nhất quán).
2. KIỂM TRA KHỚP NHÓM QUAN ĐIỂM (RẤT QUAN TRỌNG — stanceCheck):
   - Nhóm Quan Điểm học sinh đã chọn cho Luận đề này: ${formatStanceContext(stance)}
   - Hãy đối chiếu kỹ nội dung Bản đồ lập luận và Bản nháp của học sinh với Nhóm Quan Điểm mà học sinh đã chọn:
     * Nếu học sinh chọn "agree" (Đồng tình) nhưng bài viết/luận điểm chính lại phản đối hoặc phủ nhận đề xuất của Luận đề -> isAligned = false, warningSeverity = "wrong_group", detectedStance = "disagree", cảnh báo rõ ràng rằng học sinh có thể đã CHỌN NHẦM NHÓM QUAN ĐIỂM.
     * Nếu học sinh chọn "disagree" (Phản đối) nhưng bài viết/luận điểm chính lại tán thành/ủng hộ đề xuất của Luận đề -> isAligned = false, warningSeverity = "wrong_group", detectedStance = "agree", cảnh báo rõ ràng.
     * Nếu học sinh chọn "neutral" (Trung lập) nhưng bài viết chỉ đứng hẳn một phía cực đoan (toàn bộ đồng tình hoặc toàn bộ phản đối mà không phân tích điều kiện hai chiều) -> isAligned = false, warningSeverity = "wrong_group" hoặc "drift", detectedStance = "agree" hoặc "disagree".
     * Nếu học sinh chọn "agree" hoặc "disagree" nhưng viết lấp lửng, nửa vời không giữ lập trường -> isAligned = false, warningSeverity = "drift", detectedStance = "neutral".
     * Lưu ý phân biệt: một bài "agree" hay "disagree" CÓ nêu một đoạn phản biện trái chiều rồi bác bỏ để bảo vệ quan điểm chính là HOÀN TOÀN HỢP LỆ (isAligned = true). Chỉ cảnh báo khi lập trường CHỦ ĐẠO mâu thuẫn với nhóm đã chọn hoặc bài quá ngắn/chưa rõ thì đặt detectedStance = "unclear" và isAligned = true (nếu học sinh mới viết ít chưa đủ cơ sở kết luận chọn nhầm).
3. Phân tích toàn bộ Bản đồ lập luận và Bản nháp để phát hiện MÂU THUẪN NỘI TẠI (học sinh tự mâu thuẫn với chính luận điểm của mình, đổi lập trường giữa chừng, hoặc nêu phản biện nhưng chưa bác bỏ khiến bài tự phủ định chính mình).
4. ĐẶT NGHI VẤN VÀO LUẬN ĐIỂM CỦA HỌC SINH (doubt their point): đóng vai người phản biện hoài nghi thiện chí, đặt 2-3 câu hỏi sắc bén nghi ngờ giả định ngầm, tính phổ quát, hoặc hệ quả không lường trước của quan điểm học sinh.
5. CHẤT VẤN NGUỒN TIN VÀ DẪN CHỨNG (question their sources): kiểm tra mọi số liệu, nghiên cứu, ví dụ, trích dẫn hoặc lối nói mơ hồ ("nhiều người cho rằng", "theo thống kê", "thực tế chứng minh") trong nút Dẫn chứng và Bản nháp; đặt 2-3 câu hỏi kiểm chứng nguồn gốc, độ tin cậy, thời điểm, quy mô mẫu hoặc sự thiếu hụt nguồn xác thực.

TUYỆT ĐỐI KHÔNG viết hộ câu văn, đoạn văn hay luận điểm mẫu cho học sinh. Toàn bộ phản hồi bằng tiếng Việt.

CHỦ ĐỀ: ${params.topicTitle || 'Nghị luận xã hội'}
CÂU HỎI NGHỊ LUẬN: ${params.topicPrompt}
NHÓM QUAN ĐIỂM ĐÃ CHỌN: ${formatStanceContext(stance)}
HÀNH ĐỘNG VỪA THỰC HIỆN CỦA HỌC SINH: ${recentAction}
SỐ LẦN TỰ CHỈNH SỬA (CHECKPOINT): ${params.revisionCount}

BẢN ĐỒ LẬP LUẬN HIỆN TẠI (${params.nodes.length} nút):
${mapSummary}

LIÊN KẾT LẬP LUẬN:
${edgeSummary}

BẢN NHÁP HIỆN TẠI (${wordCount} từ):
${params.draftText || '(Học sinh chưa viết văn bản nháp.)'}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          currentStep: {
            type: Type.OBJECT,
            properties: {
              stepNumber: {
                type: Type.INTEGER,
                description: 'Số bước hiện tại từ 1 đến 4.',
              },
              stepLabel: {
                type: Type.STRING,
                description: 'Tên ngắn của bước hiện tại bằng tiếng Việt.',
              },
              progressPercent: {
                type: Type.INTEGER,
                description: 'Phần trăm hoàn thiện cấu trúc lập luận từ 0 đến 100.',
              },
              stepAssessment: {
                type: Type.STRING,
                description: '1-2 câu nhận xét học sinh vừa làm được gì ở bước này.',
              },
              nextStepHint: {
                type: Type.STRING,
                description: '1 câu gợi ý thao tác tiếp theo học sinh nên tự làm (không viết hộ).',
              },
            },
            required: ['stepNumber', 'stepLabel', 'progressPercent', 'stepAssessment', 'nextStepHint'],
          },
          consistencyStatus: {
            type: Type.STRING,
            enum: ['consistent', 'tension', 'contradiction'],
            description: 'consistent nếu nhất quán, tension nếu có điểm dễ hiểu nhầm/căng thẳng, contradiction nếu có tự mâu thuẫn hoặc viết ngược Nhóm Quan Điểm.',
          },
          overallBrief: {
            type: Type.STRING,
            description: 'Tóm tắt ngắn gọn 1-2 câu về độ nhất quán, mức độ bám sát Nhóm Quan Điểm, điểm yếu và nguồn dẫn chứng.',
          },
          stanceCheck: {
            type: Type.OBJECT,
            properties: {
              detectedStance: {
                type: Type.STRING,
                enum: ['agree', 'disagree', 'neutral', 'unclear'],
                description: 'Lập trường thực tế AI nhận diện được trong bài viết & bản đồ của học sinh.',
              },
              isAligned: {
                type: Type.BOOLEAN,
                description: 'true nếu bài viết phù hợp với Nhóm Quan Điểm đã chọn (hoặc chưa đủ chữ để kết luận sai), false nếu viết ngược hoặc lệch nhóm.',
              },
              warningSeverity: {
                type: Type.STRING,
                enum: ['none', 'drift', 'wrong_group'],
                description: 'none nếu khớp, drift nếu đang bị trôi lập trường, wrong_group nếu chọn nhầm hẳn nhóm quan điểm.',
              },
              warningTitle: {
                type: Type.STRING,
                description: 'Tiêu đề ngắn gọn (5-14 từ) về trạng thái khớp/lệch Nhóm Quan Điểm.',
              },
              warningMessage: {
                type: Type.STRING,
                description: '1-2 câu giải thích cụ thể vì sao AI thấy bài viết khớp hoặc đang lệch/chọn nhầm Nhóm Quan Điểm.',
              },
              suggestedAction: {
                type: Type.STRING,
                description: '1 câu gợi ý học sinh đổi sang nhóm phù hợp hoặc điều chỉnh luận điểm để giữ vững 1 nhóm trước khi nộp.',
              },
            },
            required: [
              'detectedStance',
              'isAligned',
              'warningSeverity',
              'warningTitle',
              'warningMessage',
              'suggestedAction',
            ],
          },
          contradictions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: {
                  type: Type.STRING,
                  enum: ['warning', 'critical'],
                },
                pointA: {
                  type: Type.STRING,
                  description: 'Trích ngắn hoặc nêu luận điểm/đoạn thứ nhất của học sinh.',
                },
                pointB: {
                  type: Type.STRING,
                  description: 'Trích ngắn hoặc nêu ý mâu thuẫn hoặc chưa nhất quán với Point A.',
                },
                explanation: {
                  type: Type.STRING,
                  description: 'Giải thích vì sao hai ý này xung đột hoặc làm yếu lẫn nhau.',
                },
                resolutionQuestion: {
                  type: Type.STRING,
                  description: 'Câu hỏi để học sinh tự giải quyết mâu thuẫn này.',
                },
              },
              required: ['severity', 'pointA', 'pointB', 'explanation', 'resolutionQuestion'],
            },
          },
          pointDoubts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                targetClaim: {
                  type: Type.STRING,
                  description: 'Ý hoặc luận điểm cụ thể của học sinh đang bị đặt nghi vấn.',
                },
                doubtAngle: {
                  type: Type.STRING,
                  description: 'Góc độ nghi ngờ (vd: Giả định ngầm, Đánh đồng nguyên nhân, Ngoại lệ bị bỏ sót).',
                },
                question: {
                  type: Type.STRING,
                  description: 'Câu hỏi sắc bén thể hiện sự hoài nghi luận điểm để học sinh bảo vệ quan điểm.',
                },
              },
              required: ['targetClaim', 'doubtAngle', 'question'],
            },
          },
          sourceChecks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceOrEvidence: {
                  type: Type.STRING,
                  description: 'Dẫn chứng, số liệu, nguồn tin hoặc khẳng định thực tế học sinh nêu (hoặc ghi rõ nếu đang thiếu nguồn).',
                },
                credibilityRisk: {
                  type: Type.STRING,
                  description: 'Rủi ro về độ tin cậy (vd: Thiếu nguồn gốc cụ thể, Khái quát hóa từ 1 ví dụ, Số liệu chưa rõ năm/phạm vi).',
                },
                question: {
                  type: Type.STRING,
                  description: 'Câu hỏi chất vấn nguồn chứng cứ bắt học sinh kiểm chứng lại.',
                },
              },
              required: ['sourceOrEvidence', 'credibilityRisk', 'question'],
            },
          },
        },
        required: [
          'currentStep',
          'consistencyStatus',
          'overallBrief',
          'stanceCheck',
          'contradictions',
          'pointDoubts',
          'sourceChecks',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    currentStep?: Partial<StepMentorAnalysis['currentStep']>;
    consistencyStatus?: StepMentorAnalysis['consistencyStatus'];
    overallBrief?: string;
    stanceCheck?: Omit<StanceCheckResult, 'declaredStance'>;
    contradictions?: Array<Omit<StepMentorAnalysis['contradictions'][number], 'id'>>;
    pointDoubts?: Array<Omit<StepMentorAnalysis['pointDoubts'][number], 'id'>>;
    sourceChecks?: Array<Omit<StepMentorAnalysis['sourceChecks'][number], 'id'>>;
  };

  const stepNumRaw = Math.round(Number(parsed.currentStep?.stepNumber) || 1);
  const stepNumber = Math.max(1, Math.min(4, stepNumRaw)) as 1 | 2 | 3 | 4;
  const progressPercent = Math.max(
    10,
    Math.min(100, Math.round(Number(parsed.currentStep?.progressPercent) || stepNumber * 25))
  );

  const stepLabels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Định vị Luận điểm chính',
    2: 'Xây dựng Luận cứ & Nguồn dẫn chứng',
    3: 'Đối thoại Phản biện & Bảo vệ lập trường',
    4: 'Viết nháp & Tinh chỉnh nhất quán',
  };

  let stanceCheck: StanceCheckResult | undefined;
  if (stance && parsed.stanceCheck) {
    const rawDetected = parsed.stanceCheck.detectedStance;
    const detectedStance: StanceCheckResult['detectedStance'] =
      rawDetected === 'agree' ||
      rawDetected === 'disagree' ||
      rawDetected === 'neutral' ||
      rawDetected === 'unclear'
        ? rawDetected
        : 'unclear';
    const isAligned = Boolean(parsed.stanceCheck.isAligned);
    const warningSeverity: StanceCheckResult['warningSeverity'] = isAligned
      ? 'none'
      : parsed.stanceCheck.warningSeverity === 'wrong_group'
        ? 'wrong_group'
        : 'drift';
    stanceCheck = {
      declaredStance: stance,
      detectedStance,
      isAligned,
      warningSeverity,
      warningTitle:
        (parsed.stanceCheck.warningTitle || '').trim() ||
        (isAligned
          ? `Khớp với ${STANCE_GROUPS[stance].label}`
          : `Cảnh báo: Có thể em đang chọn nhầm nhóm (${STANCE_GROUPS[stance].shortLabel})`),
      warningMessage:
        (parsed.stanceCheck.warningMessage || '').trim() ||
        (isAligned
          ? `Lập luận hiện tại bám sát ${STANCE_GROUPS[stance].label}.`
          : `Nội dung bài viết/bản đồ đang lệch hướng so với ${STANCE_GROUPS[stance].label}.`),
      suggestedAction:
        (parsed.stanceCheck.suggestedAction || '').trim() ||
        (isAligned
          ? 'Tiếp tục giữ vững lập trường này khi hoàn thiện và nộp bài.'
          : 'Em có thể đổi sang Nhóm Quan Điểm phù hợp hơn hoặc điều chỉnh lại luận điểm để thống nhất 1 nhóm.'),
    };
  }

  let consistencyStatus: StepMentorAnalysis['consistencyStatus'] =
    parsed.consistencyStatus === 'contradiction' ||
    parsed.consistencyStatus === 'tension' ||
    parsed.consistencyStatus === 'consistent'
      ? parsed.consistencyStatus
      : Array.isArray(parsed.contradictions) && parsed.contradictions.length > 0
        ? 'tension'
        : 'consistent';

  if (stanceCheck && !stanceCheck.isAligned) {
    if (stanceCheck.warningSeverity === 'wrong_group') {
      consistencyStatus = 'contradiction';
    } else if (consistencyStatus === 'consistent') {
      consistencyStatus = 'tension';
    }
  }

  return {
    analyzedAt: new Date().toISOString(),
    recentAction,
    currentStep: {
      stepNumber,
      stepLabel: parsed.currentStep?.stepLabel || stepLabels[stepNumber],
      progressPercent,
      stepAssessment:
        parsed.currentStep?.stepAssessment ||
        'Em đang từng bước triển khai cấu trúc nghị luận của riêng mình.',
      nextStepHint:
        parsed.currentStep?.nextStepHint ||
        'Hãy kiểm tra lại liên kết giữa luận điểm chính, luận cứ và dẫn chứng xác thực.',
    },
    consistencyStatus,
    overallBrief:
      parsed.overallBrief ||
      'Trợ lý đã rà soát các bước viết, độ nhất quán lập luận và độ tin cậy của nguồn dẫn chứng.',
    stanceCheck,
    contradictions: (Array.isArray(parsed.contradictions) ? parsed.contradictions : [])
      .slice(0, 4)
      .map((item) => ({
        id: `ct-${crypto.randomUUID().slice(0, 6)}`,
        severity: item.severity === 'critical' ? 'critical' : 'warning',
        pointA: item.pointA || '',
        pointB: item.pointB || '',
        explanation: item.explanation || '',
        resolutionQuestion: item.resolutionQuestion || '',
      })),
    pointDoubts: (Array.isArray(parsed.pointDoubts) ? parsed.pointDoubts : [])
      .slice(0, 4)
      .map((item) => ({
        id: `db-${crypto.randomUUID().slice(0, 6)}`,
        targetClaim: item.targetClaim || '',
        doubtAngle: item.doubtAngle || 'Giả định cần kiểm chứng',
        question: item.question || '',
      })),
    sourceChecks: (Array.isArray(parsed.sourceChecks) ? parsed.sourceChecks : [])
      .slice(0, 4)
      .map((item) => ({
        id: `sc-${crypto.randomUUID().slice(0, 6)}`,
        sourceOrEvidence: item.sourceOrEvidence || '',
        credibilityRisk: item.credibilityRisk || 'Cần làm rõ nguồn gốc',
        question: item.question || '',
      })),
  };
}

export async function suggestEssayTopics(params: {
  interestOrArea?: string;
  existingTopics?: string[];
}): Promise<SuggestedTopicItem[]> {
  const ai = getAiClient();

  const interest = (params.interestOrArea || '').trim();
  const avoidList = (params.existingTopics || [])
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12);

  const prompt = `Học sinh đang chưa biết viết bài nghị luận xã hội về chủ đề gì. Hãy gợi ý ĐÚNG 3 đề tài nghị luận xã hội thực tiễn, giàu tính tranh luận đa chiều, phù hợp với học sinh Việt Nam.

MỐI QUAN TÂM / LĨNH VỰC HỌC SINH MUỐN KHÁM PHÁ:
${interest || 'Ngẫu nhiên — chọn các vấn đề gần gũi đời sống học đường, công nghệ, môi trường hoặc xã hội hiện đại.'}

${avoidList.length > 0 ? `TRÁNH LẶP LẠI CÁC CHỦ ĐỀ SAU:\n- ${avoidList.join('\n- ')}` : ''}

Mỗi chủ đề phải có:
- title: Tên chủ đề ngắn gọn (6-14 từ).
- category: Lĩnh vực xã hội (2-4 từ).
- prompt: Một câu hỏi nghị luận xã hội mở, có ít nhất 2 góc nhìn đáng tranh luận (không thiên vị sẵn đáp án).
- whyInteresting: 1 câu ngắn giải thích vì sao đề tài này gần gũi và dễ triển khai lập luận.
- starterAngles: 3 hướng tiếp cận gợi mở ngắn (mỗi hướng 1 câu ngắn dạng góc nhìn hoặc câu hỏi gợi ý, tuyệt đối KHÔNG viết văn mẫu).

Toàn bộ nội dung viết bằng tiếng Việt tự nhiên.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                prompt: { type: Type.STRING },
                whyInteresting: { type: Type.STRING },
                starterAngles: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['title', 'category', 'prompt', 'whyInteresting', 'starterAngles'],
            },
          },
        },
        required: ['topics'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    topics?: Array<Omit<SuggestedTopicItem, 'id'>>;
  };

  return (Array.isArray(parsed.topics) ? parsed.topics : [])
    .slice(0, 3)
    .map((item) => ({
      id: `topic-${crypto.randomUUID().slice(0, 6)}`,
      title: (item.title || 'Vấn đề xã hội đáng suy ngẫm').trim().slice(0, 150),
      category: (item.category || 'Đời sống Xã hội').trim().slice(0, 60),
      prompt: (item.prompt || '').trim().slice(0, 750),
      whyInteresting: (item.whyInteresting || '').trim().slice(0, 260),
      starterAngles: (Array.isArray(item.starterAngles) ? item.starterAngles : [])
        .map((a) => String(a).trim())
        .filter(Boolean)
        .slice(0, 3),
    }));
}

export async function suggestWritingIdeas(params: {
  topicTitle?: string;
  topicPrompt: string;
  stanceGroup?: StanceGroup;
  nodes: ArgumentNode[];
  draftText: string;
  stuckNote?: string;
}): Promise<WritingIdeaSuggestionResult> {
  const ai = getAiClient();
  const stance = normalizeStanceGroup(params.stanceGroup);

  const mapSummary =
    params.nodes.length === 0
      ? 'Chưa có nút lập luận nào.'
      : params.nodes.map((n) => `- [${n.type.toUpperCase()}] ${n.title}: ${n.reasoning}`).join('\n');

  const wordCount = params.draftText.trim().split(/\s+/).filter(Boolean).length;

  const prompt = `Học sinh đang viết bài nghị luận xã hội và cần gợi mở ý tưởng để viết tiếp mà KHÔNG bị bí ý.
NGUYÊN TẮC BẮT BUỘC: Tuyệt đối KHÔNG viết hộ đoạn văn hay câu văn mẫu để học sinh chép lại. Chỉ gợi mở hướng tư duy, góc nhìn còn thiếu, câu hỏi dẫn đường và loại dẫn chứng có thể tự tìm.

CHỦ ĐỀ: ${params.topicTitle || 'Nghị luận xã hội'}
CÂU HỎI NGHỊ LUẬN: ${params.topicPrompt}
NHÓM QUAN ĐIỂM ĐÃ CHỌN: ${formatStanceContext(stance)}
${stance ? 'Hãy gợi ý các hướng phát triển ý phù hợp nhất quán với Nhóm Quan Điểm học sinh đã chọn.' : ''}

BẢN ĐỒ LẬP LUẬN HIỆN CÓ:
${mapSummary}

BẢN NHÁP HỌC SINH ĐANG VIẾT (${wordCount} từ):
${params.draftText || '(Học sinh mới bắt đầu, chưa viết dòng nào trong bản nháp.)'}

CHỖ HỌC SINH ĐANG BÍ Ý (nếu có):
${(params.stuckNote || '').trim() || 'Học sinh muốn có thêm góc nhìn hoặc ý tưởng mới để phát triển đoạn tiếp theo.'}

Hãy trả về:
- encouragement: 1 câu ngắn ghi nhận điều học sinh đã có hoặc định hướng cách bắt đầu ngay.
- ideas: 3 đến 4 hướng ý tưởng cụ thể chưa bị trùng lặp với những gì học sinh đã viết (kết hợp đa dạng các góc: claim, evidence, counterargument, rebuttal). Mỗi ý tưởng gồm:
  - angleType: một trong 'claim' | 'evidence' | 'counterargument' | 'rebuttal'
  - angleLabel: nhãn ngắn tiếng Việt (vd: 'Mở rộng luận cứ', 'Góc dẫn chứng thực tế', 'Góc nhìn phản biện', 'Cách bảo vệ lập trường')
  - ideaTitle: tiêu đề ý tưởng ngắn gọn (4-12 từ)
  - thinkingDirection: 1-2 câu gợi mở hướng triển khai ý bằng tư duy (KHÔNG viết câu văn mẫu cho bài)
  - guidingQuestion: 1 câu hỏi giúp học sinh tự diễn đạt đoạn viết của riêng mình
  - suggestedSourceHint: gợi ý loại số liệu, hiện tượng thực tế hoặc nguồn uy tín học sinh có thể tự kiểm chứng.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          encouragement: { type: Type.STRING },
          ideas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                angleType: {
                  type: Type.STRING,
                  enum: ['claim', 'evidence', 'counterargument', 'rebuttal'],
                },
                angleLabel: { type: Type.STRING },
                ideaTitle: { type: Type.STRING },
                thinkingDirection: { type: Type.STRING },
                guidingQuestion: { type: Type.STRING },
                suggestedSourceHint: { type: Type.STRING },
              },
              required: [
                'angleType',
                'angleLabel',
                'ideaTitle',
                'thinkingDirection',
                'guidingQuestion',
                'suggestedSourceHint',
              ],
            },
          },
        },
        required: ['encouragement', 'ideas'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    encouragement?: string;
    ideas?: Array<{
      angleType?: string;
      angleLabel?: string;
      ideaTitle?: string;
      thinkingDirection?: string;
      guidingQuestion?: string;
      suggestedSourceHint?: string;
    }>;
  };

  const allowedTypes = new Set(['claim', 'evidence', 'counterargument', 'rebuttal']);

  return {
    encouragement:
      (parsed.encouragement || '').trim() ||
      'Hãy chọn một góc tiếp cận dưới đây và tự diễn đạt bằng lập luận của chính em.',
    ideas: (Array.isArray(parsed.ideas) ? parsed.ideas : []).slice(0, 4).map((item) => ({
      id: `idea-${crypto.randomUUID().slice(0, 6)}`,
      angleType: (allowedTypes.has(String(item.angleType))
        ? item.angleType
        : 'claim') as 'claim' | 'evidence' | 'counterargument' | 'rebuttal',
      angleLabel: (item.angleLabel || 'Hướng phát triển ý').trim(),
      ideaTitle: (item.ideaTitle || 'Góc nhìn mới').trim(),
      thinkingDirection: (item.thinkingDirection || '').trim(),
      guidingQuestion: (item.guidingQuestion || '').trim(),
      suggestedSourceHint: (item.suggestedSourceHint || '').trim(),
    })),
  };
}

export async function generateThesisQuestions(params: {
  topicPrompt: string;
  nodeType: NodeType;
  nodeTitle: string;
  nodeReasoning: string;
  warrantNote?: string;
  existingQuestions?: string[];
}): Promise<ThesisAssumptionCheck[]> {
  const ai = getAiClient();

  const existingQs = (params.existingQuestions || []).filter(Boolean).slice(0, 6);

  const nodeLabelVi =
    params.nodeType === 'proposition'
      ? 'Luận đề (Vấn đề trung tâm / Mệnh đề bao trùm của bài nghị luận)'
      : params.nodeType === 'thesis'
        ? 'Luận điểm chính (Thesis)'
        : 'Luận điểm / Luận cứ';

  const prompt = `Học sinh vừa bắt đầu viết một ${nodeLabelVi} trên Bản đồ Tư duy (Mindmap).
Hãy soi kỹ các GIẢ ĐỊNH NGẦM (hidden assumptions) mà học sinh đang mặc định là đúng trong luận điểm này, rồi đặt ĐÚNG 2 câu hỏi kiểm chứng sắc bén để học sinh tự trả lời ngay bên dưới nhằm tự kiểm tra xem giả định của mình có chính xác hay không.

ĐỀ BÀI NGHỊ LUẬN: ${params.topicPrompt}
TIÊU ĐỀ LUẬN ĐIỂM: ${params.nodeTitle}
NỘI DUNG LUẬN ĐIỂM HỌC SINH ĐANG VIẾT: ${params.nodeReasoning}
CẦU NỐI LOGIC HIỆN CÓ: ${params.warrantNote || '(Chưa ghi)'}
${existingQs.length > 0 ? `TRÁNH ĐẶT TRÙNG CÁC CÂU HỎI ĐÃ HỎI:\n- ${existingQs.join('\n- ')}` : ''}

Yêu cầu cho mỗi câu hỏi:
- targetAssumption: nêu rõ 1 giả định ngầm cụ thể trong luận điểm của học sinh (vd: "Em đang giả định rằng mọi học sinh đều có khả năng tự quản lý thời gian như nhau").
- question: câu hỏi ngắn gọn, sắc bén, thân thiện giúp học sinh tự kiểm tra xem giả định đó có thật sự đúng trong mọi trường hợp hay không.
- pedagogicalGoal: kỹ năng tư duy đang kiểm chứng (vd: "Kiểm tra ngoại lệ", "Kiểm chứng quan hệ nhân quả").

KHÔNG viết hộ câu trả lời hay câu văn mẫu. Viết hoàn toàn bằng tiếng Việt.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          checks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                targetAssumption: { type: Type.STRING },
                question: { type: Type.STRING },
                pedagogicalGoal: { type: Type.STRING },
              },
              required: ['targetAssumption', 'question', 'pedagogicalGoal'],
            },
          },
        },
        required: ['checks'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    checks?: Array<{
      targetAssumption?: string;
      question?: string;
      pedagogicalGoal?: string;
    }>;
  };

  const now = new Date().toISOString();
  return (Array.isArray(parsed.checks) ? parsed.checks : []).slice(0, 2).map((c) => ({
    id: `ac-${crypto.randomUUID().slice(0, 6)}`,
    targetAssumption: (c.targetAssumption || 'Giả định ẩn trong luận điểm').trim(),
    question: (c.question || 'Điều gì chứng minh giả định trong luận điểm này đúng trong thực tế?').trim(),
    pedagogicalGoal: (c.pedagogicalGoal || 'Kiểm chứng độ chính xác của giả định').trim(),
    createdAt: now,
  }));
}

export async function rateStudentAssumptionAnswer(params: {
  topicPrompt: string;
  nodeTitle: string;
  nodeReasoning: string;
  targetAssumption: string;
  question: string;
  studentAnswer: string;
}): Promise<AssumptionRating> {
  const ai = getAiClient();

  const prompt = `Học sinh vừa trả lời câu hỏi kiểm chứng giả định cho Luận điểm của mình trên Bản đồ Tư duy.
Hãy đánh giá trung thực, rõ ràng và mang tính xây dựng xem GIẢ ĐỊNH và CÂU TRẢ LỜI của học sinh có CHÍNH XÁC, có căn cứ logic và tránh được sự vơ đũa cả nắm hay không.

ĐỀ BÀI NGHỊ LUẬN: ${params.topicPrompt}
LUẬN ĐIỂM CỦA HỌC SINH: "${params.nodeTitle}" — ${params.nodeReasoning}
GIẢ ĐỊNH ĐANG KIỂM TRA: ${params.targetAssumption}
CÂU HỎI KIỂM CHỨNG: ${params.question}
CÂU TRẢ LỜI CỦA HỌC SINH: ${params.studentAnswer}

Quy tắc chấm điểm (score từ 1 đến 5):
- 5 hoặc 4 điểm -> verdict = "accurate" ("Giả định chính xác & chặt chẽ"): Học sinh nhận diện đúng phạm vi, có lập luận hợp lý hoặc căn cứ thực tế rõ ràng, không suy diễn cực đoan.
- 3 điểm -> verdict = "partially_accurate" ("Chính xác một phần — cần thu hẹp/bổ sung"): Có ý đúng nhưng vẫn còn khái quát hóa quá mức, thiếu điều kiện biên hoặc chưa có căn cứ xác thực.
- 1 hoặc 2 điểm -> verdict = "needs_revision" ("Giả định chưa chính xác — cần điều chỉnh"): Trả lời né tránh câu hỏi, khẳng định cảm tính không có cơ sở, ngụy biện nhân quả hoặc tự mâu thuẫn với luận điểm.

TUYỆT ĐỐI KHÔNG viết lại luận điểm mẫu thay học sinh — chỉ chỉ ra lỗi giả định và gợi ý hướng tự điều chỉnh. Toàn bộ bằng tiếng Việt.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: {
            type: Type.INTEGER,
            description: 'Điểm độ chính xác của giả định từ 1 đến 5.',
          },
          verdict: {
            type: Type.STRING,
            enum: ['accurate', 'partially_accurate', 'needs_revision'],
          },
          verdictLabel: {
            type: Type.STRING,
            description: 'Nhãn ngắn 4-10 từ nêu rõ kết luận độ chính xác.',
          },
          feedback: {
            type: Type.STRING,
            description: '1-2 câu giải thích trực tiếp vì sao giả định của học sinh chính xác hay chưa chính xác.',
          },
          strengths: {
            type: Type.STRING,
            description: '1 câu nêu điểm hợp lý trong câu trả lời của học sinh.',
          },
          assumptionFlaw: {
            type: Type.STRING,
            description: '1 câu chỉ rõ lỗ hổng giả định hoặc ngoại lệ còn thiếu (hoặc xác nhận đã xử lý tốt).',
          },
          refinementHint: {
            type: Type.STRING,
            description: '1 câu gợi ý học sinh nên thu hẹp, bổ sung hay chỉnh sửa luận điểm theo hướng nào.',
          },
        },
        required: [
          'score',
          'verdict',
          'verdictLabel',
          'feedback',
          'strengths',
          'assumptionFlaw',
          'refinementHint',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as Partial<AssumptionRating>;

  const score = Math.max(1, Math.min(5, Math.round(Number(parsed.score) || 3)));
  const verdict: AssumptionVerdict =
    parsed.verdict === 'accurate' ||
    parsed.verdict === 'partially_accurate' ||
    parsed.verdict === 'needs_revision'
      ? parsed.verdict
      : score >= 4
        ? 'accurate'
        : score === 3
          ? 'partially_accurate'
          : 'needs_revision';

  const defaultLabels: Record<AssumptionVerdict, string> = {
    accurate: 'Giả định chính xác & chặt chẽ',
    partially_accurate: 'Chính xác một phần — cần làm rõ thêm',
    needs_revision: 'Giả định chưa chính xác — cần điều chỉnh',
  };

  return {
    score,
    verdict,
    verdictLabel: (parsed.verdictLabel || defaultLabels[verdict]).trim(),
    feedback: (parsed.feedback || '').trim(),
    strengths: (parsed.strengths || '').trim(),
    assumptionFlaw: (parsed.assumptionFlaw || '').trim(),
    refinementHint: (parsed.refinementHint || '').trim(),
    ratedAt: new Date().toISOString(),
  };
}

export async function generateGuidedQuestionMap(params: {
  topicTitle: string;
  topicPrompt: string;
  stanceGroup?: StanceGroup;
  completedAnswers?: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>;
}): Promise<GuidedQuestionMap> {
  const ai = getAiClient();
  const stance = normalizeStanceGroup(params.stanceGroup);
  const completedSummary =
    params.completedAnswers && params.completedAnswers.length > 0
      ? params.completedAnswers
          .map(
            (item, idx) =>
              `- Chặng ${idx + 1} (${item.stageLabel}): Câu hỏi lớn "${item.bigQuestion}" -> Học sinh trả lời: "${item.bigAnswer}"`
          )
          .join('\n')
      : 'Chưa có câu trả lời trước đó.';

  const prompt = `Hãy thiết kế một Sơ đồ Câu hỏi Dẫn dắt (Guided Question Mindmap) gồm ĐÚNG 4 chặng nối tiếp nhau cho bài văn nghị luận xã hội, dẫn dắt học sinh từng bước từ Luận đề cho tới Kết luận.

LUẬN ĐỀ:
- Tiêu đề: ${params.topicTitle}
- Câu hỏi/Yêu cầu nghị luận: ${params.topicPrompt}
- Nhóm quan điểm học sinh chọn: ${formatStanceContext(stance)}

CÁC CHẶNG HỌC SINH ĐÃ TRẢ LỜI (nếu có):
${completedSummary}

CẤU TRÚC 4 CHẶNG BẮT BUỘC (đi dần từ mở đầu tới kết luận):
1. Chặng 1 (Giải thích & Lập trường): 1 Câu hỏi lớn giúp học sinh làm rõ cốt lõi vấn đề & xác lập lập trường của mình.
2. Chặng 2 (Luận cứ & Dẫn chứng): 1 Câu hỏi lớn giúp học sinh tìm lý do thuyết phục và bằng chứng thực tiễn bảo vệ lập trường.
3. Chặng 3 (Phản biện & Bác bỏ): 1 Câu hỏi lớn giúp học sinh đối thoại với ý kiến trái chiều và làm chặt lập luận.
4. Chặng 4 (Kết luận & Thông điệp): 1 Câu hỏi lớn giúp học sinh đúc kết lại luận đề và rút ra thông điệp/hành động cụ thể.

YÊU CẦU CHO MỖI CHẶNG:
- Mỗi chặng có 1 "bigQuestion" (Câu hỏi Lớn rõ ràng, bám sát đúng Luận đề này) và 1 "writingDirection" ngắn gọn (1 câu cho biết sau khi trả lời chặng này em sẽ viết phần nào của bài).
- Từ Câu hỏi Lớn tỏa ra ĐÚNG 3 "subQuestions" (Câu hỏi nhỏ cụ thể, dễ trả lời). Khi học sinh trả lời xong cả 3 câu hỏi nhỏ, các em sẽ đủ ý để trả lời Câu hỏi Lớn và chuyển sang chặng tiếp theo.
- Mỗi câu hỏi nhỏ có "writingHint" rất ngắn gọn (6-12 từ) gợi ý hướng suy nghĩ (TUYỆT ĐỐI KHÔNG viết sẵn câu văn hay đoạn văn mẫu).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          stages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                stageLabel: {
                  type: Type.STRING,
                  description: 'Nhãn ngắn 2-5 từ của chặng (VD: Giải thích & Lập trường, Luận cứ & Dẫn chứng, Phản biện & Bác bỏ, Kết luận & Thông điệp).',
                },
                bigQuestion: {
                  type: Type.STRING,
                  description: 'Câu hỏi lớn trung tâm của chặng, bám sát trực tiếp Luận đề.',
                },
                writingDirection: {
                  type: Type.STRING,
                  description: '1 câu ngắn chỉ rõ chặng này giúp em viết đoạn nào tiếp theo trong bài.',
                },
                subQuestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: {
                        type: Type.STRING,
                        description: 'Câu hỏi nhỏ cụ thể dẫn dắt tư duy cho Câu hỏi lớn.',
                      },
                      writingHint: {
                        type: Type.STRING,
                        description: 'Gợi ý ngắn 6-12 từ để học sinh biết nên nghĩ theo hướng nào.',
                      },
                    },
                    required: ['question', 'writingHint'],
                  },
                },
              },
              required: ['stageLabel', 'bigQuestion', 'writingDirection', 'subQuestions'],
            },
          },
        },
        required: ['stages'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as {
    stages?: Array<{
      stageLabel?: string;
      bigQuestion?: string;
      writingDirection?: string;
      subQuestions?: Array<{ question?: string; writingHint?: string }>;
    }>;
  };

  const defaultLabels = [
    'Giải thích & Lập trường',
    'Luận cứ & Dẫn chứng',
    'Phản biện & Bác bỏ',
    'Kết luận & Thông điệp',
  ];

  const rawStages = Array.isArray(parsed.stages) ? parsed.stages.slice(0, 4) : [];
  const stages: GuidedStage[] = rawStages.map((st, idx) => {
    const subs = Array.isArray(st.subQuestions) ? st.subQuestions.slice(0, 3) : [];
    return {
      id: `gs-${idx + 1}-${crypto.randomUUID().slice(0, 5)}`,
      stepIndex: idx + 1,
      stageLabel: (st.stageLabel || defaultLabels[idx] || `Chặng ${idx + 1}`).trim().slice(0, 80),
      bigQuestion: (st.bigQuestion || '').trim().slice(0, 260),
      writingDirection: (st.writingDirection || '').trim().slice(0, 220),
      subQuestions: subs.map((sq, sIdx) => ({
        id: `gsq-${idx + 1}-${sIdx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        question: (sq.question || '').trim().slice(0, 220),
        writingHint: (sq.writingHint || '').trim().slice(0, 140),
        answer: '',
      })),
      bigAnswer: '',
      completed: false,
    };
  });

  return {
    activeStageIndex: 0,
    generatedByAi: true,
    updatedAt: new Date().toISOString(),
    stages,
  };
}



