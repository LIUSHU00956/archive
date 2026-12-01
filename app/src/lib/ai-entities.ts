/**
 * AI / 科技实体名单：热搜排序的加权依据。
 *
 * 三条设计原则，都是被「产品会改名」这件事逼出来的：
 *
 * 1) id 用不变量，names 放会变的词。
 *    改名时只往 names 里加一条，不新建实体 —— 否则「改名前一个词、改名后另一个词」
 *    会变成两个不相干的东西，热度断成两半。
 *
 * 2) 只放基础名，衍生名靠子串继承。
 *    中文产品习惯叫「基础名 + 后缀」，所以放「千问」自动覆盖「千问办公」「千问 App」；
 *    英文同理，放「Claude」自动覆盖「Claude Code」「Claude Cowork」「Claude Duet」。
 *    这也是为什么不需要把四种 Claude 写法都列成实体。
 *
 * 3) 名单只负责加分，不负责准入。
 *    准入永远是 hotRules 那四道闸门的活。所以名单过期最坏的结果是「新东西排得靠后」，
 *    而不是「新东西看不见」—— 这个退化是故意留的，因为我不可能认识所有新产品。
 */

export type Topic = "AI" | "机器人" | "硬件" | "互联网" | "前沿" | "产业";

type Kind = "product" | "exec" | "public";

interface Ent {
  /** 不变量：公司 + 产品线，改名不动它 */
  id: string;
  /** 会变的词都丢这里，含基础名与别名 */
  names: string[];
  topic: Topic;
  kind: Kind;
  /**
   * 语境约束：
   * - ai   必须同时出现 AI 语境（给「李飞飞」「巴黎希尔顿」这类）
   * - tech 必须同时出现任意科技信号（给「张鹏」「小豆」这类易混名）
   */
  needs?: "ai" | "tech";
}

/** 三档权重：产品/公司 > 科技高管 > 公共人物 */
const WEIGHT: Record<Kind, number> = { product: 0.6, exec: 0.4, public: 0.3 };

const ENTITIES: Ent[] = [
  /* ---------- 国内 AI 产品 ---------- */
  { id: "qwen", names: ["通义千问", "阿里千问", "通义", "千问", "Qwen"], topic: "AI", kind: "product" },
  { id: "doubao", names: ["豆包", "Doubao", "Seed"], topic: "AI", kind: "product" },
  { id: "wenxin", names: ["文心一言", "百度文心", "文心", "ERNIE"], topic: "AI", kind: "product" },
  { id: "hunyuan", names: ["腾讯混元", "混元"], topic: "AI", kind: "product" },
  { id: "glm", names: ["智谱", "GLM", "Zhipu"], topic: "AI", kind: "product" },
  { id: "kimi", names: ["月之暗面", "Kimi"], topic: "AI", kind: "product" },
  { id: "minimax", names: ["MiniMax", "稀宇科技"], topic: "AI", kind: "product" },
  { id: "deepseek", names: ["DeepSeek", "深度求索"], topic: "AI", kind: "product" },
  { id: "stepfun", names: ["阶跃星辰", "StepFun"], topic: "AI", kind: "product" },
  { id: "baichuan", names: ["百川智能", "百川大模型"], topic: "AI", kind: "product" },
  { id: "sensetime", names: ["商汤", "日日新", "SenseNova"], topic: "AI", kind: "product" },
  { id: "iflytek", names: ["讯飞星火", "星火大模型", "科大讯飞"], topic: "AI", kind: "product" },
  { id: "coze", names: ["扣子", "Coze"], topic: "AI", kind: "product" },
  { id: "manus", names: ["Manus"], topic: "AI", kind: "product" },
  { id: "trae", names: ["TRAE"], topic: "AI", kind: "product" },
  { id: "joyagent", names: ["JoyAgent"], topic: "AI", kind: "product" },
  { id: "skyagents", names: ["天工SkyAgents", "天工智能体", "昆仑万维"], topic: "AI", kind: "product" },
  { id: "autoclaw", names: ["AutoClaw"], topic: "AI", kind: "product" },
  { id: "workbuddy", names: ["WorkBuddy"], topic: "AI", kind: "product" },
  { id: "wps-lingxi", names: ["WPS灵犀", "灵犀办公"], topic: "AI", kind: "product" },
  { id: "baidu-dazi", names: ["百度搭子"], topic: "AI", kind: "product" },
  { id: "dingtalk", names: ["钉钉"], topic: "AI", kind: "product" },
  { id: "xiaoyi", names: ["小艺", "鸿蒙AI超级智能体"], topic: "AI", kind: "product" },
  { id: "mimo", names: ["小米MiMo", "MiMo"], topic: "AI", kind: "product" },
  { id: "lingguang", names: ["灵光"], topic: "AI", kind: "product", needs: "tech" },
  { id: "xiaodou", names: ["小豆"], topic: "AI", kind: "product", needs: "tech" },
  { id: "marvis", names: ["Marvis"], topic: "AI", kind: "product", needs: "tech" },
  { id: "dots", names: ["Dots"], topic: "AI", kind: "product", needs: "tech" },

  /* ---------- 海外 AI 产品 ---------- */
  { id: "claude", names: ["Anthropic", "Claude"], topic: "AI", kind: "product" },
  { id: "openai", names: ["OpenAI", "ChatGPT", "GPT-", "Sora"], topic: "AI", kind: "product" },
  { id: "gemini", names: ["Gemini", "DeepMind", "谷歌AI"], topic: "AI", kind: "product" },
  { id: "grok", names: ["xAI", "Grok"], topic: "AI", kind: "product" },
  { id: "copilot", names: ["Copilot", "Microsoft Autopilot"], topic: "AI", kind: "product" },
  { id: "meta-ai", names: ["Meta Muse", "Llama"], topic: "AI", kind: "product" },
  { id: "devin", names: ["Devin", "Cognition"], topic: "AI", kind: "product" },
  { id: "cursor", names: ["Cursor", "Anysphere"], topic: "AI", kind: "product", needs: "tech" },
  { id: "crewai", names: ["CrewAI"], topic: "AI", kind: "product" },
  { id: "langgraph", names: ["LangGraph", "LangChain"], topic: "AI", kind: "product" },
  { id: "n8n", names: ["n8n"], topic: "AI", kind: "product" },
  { id: "zapier", names: ["Zapier"], topic: "AI", kind: "product" },
  { id: "perplexity", names: ["Perplexity"], topic: "AI", kind: "product" },
  { id: "midjourney", names: ["Midjourney"], topic: "AI", kind: "product" },
  { id: "suno", names: ["Suno", "Udio"], topic: "AI", kind: "product" },
  { id: "runway", names: ["Runway", "可灵", "即梦"], topic: "AI", kind: "product" },

  /* ---------- 机器人 ---------- */
  { id: "unitree", names: ["宇树", "Unitree"], topic: "机器人", kind: "product" },
  { id: "galbot", names: ["银河通用", "Galbot"], topic: "机器人", kind: "product" },
  { id: "cloudminds", names: ["云深处", "云迹"], topic: "机器人", kind: "product" },
  { id: "ubtech", names: ["优必选", "UBTECH"], topic: "机器人", kind: "product" },
  { id: "figure", names: ["Figure AI", "Figure机器人"], topic: "机器人", kind: "product" },
  { id: "boston", names: ["波士顿动力", "Boston Dynamics"], topic: "机器人", kind: "product" },
  { id: "agibot", names: ["智元机器人", "稚晖君"], topic: "机器人", kind: "product" },
  { id: "cloid", names: ["CLOiD"], topic: "机器人", kind: "product" },
  { id: "horizon", names: ["地平线", "黑芝麻智能", "Mobileye", "Momenta", "文远知行", "小马智行"], topic: "机器人", kind: "product" },

  /* ---------- 硬件与芯片 ---------- */
  { id: "nvidia", names: ["英伟达", "NVIDIA"], topic: "硬件", kind: "product" },
  { id: "amd", names: ["AMD", "锐龙"], topic: "硬件", kind: "product" },
  { id: "huawei", names: ["华为", "鸿蒙", "HarmonyOS", "麒麟芯片"], topic: "硬件", kind: "product" },
  { id: "xiaomi", names: ["小米", "雷军"], topic: "硬件", kind: "product" },
  { id: "moore", names: ["摩尔线程", "沐曦", "壁仞", "燧原"], topic: "硬件", kind: "product" },
  { id: "cambricon", names: ["寒武纪"], topic: "硬件", kind: "product" },
  { id: "smic", names: ["中芯国际", "台积电", "ASML", "阿斯麦"], topic: "硬件", kind: "product" },
  { id: "broadcom", names: ["博通", "Broadcom"], topic: "硬件", kind: "product" },
  { id: "apple", names: ["苹果公司", "iPhone"], topic: "硬件", kind: "product" },
  { id: "samsung", names: ["三星电子", "SK海力士", "美光"], topic: "硬件", kind: "product" },
  { id: "cerebras", names: ["Cerebras"], topic: "硬件", kind: "product" },

  /* ---------- 互联网 ---------- */
  { id: "bytedance", names: ["字节跳动", "抖音", "TikTok"], topic: "互联网", kind: "product" },
  { id: "alibaba", names: ["阿里巴巴", "阿里云", "淘宝", "支付宝"], topic: "互联网", kind: "product" },
  { id: "tencent", names: ["腾讯", "微信"], topic: "互联网", kind: "product" },
  { id: "baidu", names: ["百度"], topic: "互联网", kind: "product" },
  { id: "meituan", names: ["美团", "京东", "拼多多"], topic: "互联网", kind: "product" },
  { id: "microsoft", names: ["微软", "Microsoft"], topic: "互联网", kind: "product" },
  { id: "google", names: ["谷歌", "Google"], topic: "互联网", kind: "product" },
  { id: "meta", names: ["Meta", "扎克伯格"], topic: "互联网", kind: "product" },
  { id: "aws", names: ["亚马逊", "Amazon", "AWS"], topic: "互联网", kind: "product" },
  { id: "ibm", names: ["IBM"], topic: "互联网", kind: "product" },
  { id: "databricks", names: ["Databricks"], topic: "互联网", kind: "product" },
  { id: "coreweave", names: ["CoreWeave"], topic: "互联网", kind: "product" },
  { id: "oracle", names: ["甲骨文", "Oracle"], topic: "互联网", kind: "product" },

  /* ---------- 前沿 ---------- */
  { id: "spacex", names: ["SpaceX", "星舰", "星链", "Starlink"], topic: "前沿", kind: "product" },
  { id: "fusion", names: ["核聚变", "可控聚变", "托卡马克"], topic: "前沿", kind: "product" },
  { id: "quantum", names: ["量子计算", "量子芯片", "量子加密"], topic: "前沿", kind: "product" },
  { id: "neuralink", names: ["Neuralink", "脑机接口"], topic: "前沿", kind: "product" },

  /* ---------- 科技高管（单独出现即科技属性） ---------- */
  { id: "p-wangxingxing", names: ["王兴兴"], topic: "机器人", kind: "exec" },
  { id: "p-zhuqiuguo", names: ["朱秋国"], topic: "机器人", kind: "exec" },
  { id: "p-yanjunjie", names: ["闫俊杰"], topic: "AI", kind: "exec" },
  { id: "p-shenyiichen", names: ["沈亦晨"], topic: "硬件", kind: "exec" },
  { id: "p-zhanglFeng", names: ["张林峰"], topic: "AI", kind: "exec" },
  { id: "p-zengguoyang", names: ["曾国洋"], topic: "AI", kind: "exec" },
  { id: "p-liangrubo", names: ["梁汝波"], topic: "互联网", kind: "exec" },
  { id: "p-hetingbo", names: ["何庭波"], topic: "硬件", kind: "exec" },
  { id: "p-wuyongming", names: ["吴泳铭"], topic: "互联网", kind: "exec" },
  { id: "p-liangmengsong", names: ["梁孟松"], topic: "硬件", kind: "exec" },
  { id: "p-yangzhilin", names: ["杨植麟"], topic: "AI", kind: "exec" },
  { id: "p-dengtaihua", names: ["邓泰华"], topic: "硬件", kind: "exec" },
  { id: "p-liangwenfeng", names: ["梁文锋"], topic: "AI", kind: "exec" },
  { id: "p-lifeifei", names: ["李飞飞"], topic: "AI", kind: "exec" },
  { id: "p-huangrenxun", names: ["黄仁勋"], topic: "硬件", kind: "exec" },
  { id: "p-suzifeng", names: ["苏姿丰"], topic: "硬件", kind: "exec" },
  { id: "p-altman", names: ["Sam Altman", "奥特曼"], topic: "AI", kind: "exec" },
  { id: "p-brockman", names: ["Greg Brockman"], topic: "AI", kind: "exec" },
  { id: "p-markchen", names: ["Mark Chen"], topic: "AI", kind: "exec" },
  { id: "p-dario", names: ["Dario Amodei"], topic: "AI", kind: "exec" },
  { id: "p-daniela", names: ["Daniela Amodei"], topic: "AI", kind: "exec" },
  { id: "p-murati", names: ["Mira Murati"], topic: "AI", kind: "exec" },
  { id: "p-sutskever", names: ["Ilya Sutskever"], topic: "AI", kind: "exec" },
  { id: "p-hinton", names: ["Geoffrey Hinton", "辛顿"], topic: "AI", kind: "exec" },
  { id: "p-lecun", names: ["Yann LeCun"], topic: "AI", kind: "exec" },
  { id: "p-zuckerberg", names: ["扎克伯格", "Mark Zuckerberg"], topic: "互联网", kind: "exec" },
  { id: "p-musk", names: ["马斯克", "Elon Musk"], topic: "互联网", kind: "exec" },
  { id: "p-ellison", names: ["Larry Ellison"], topic: "互联网", kind: "exec" },
  { id: "p-krishna", names: ["Arvind Krishna"], topic: "互联网", kind: "exec" },
  { id: "p-hocktan", names: ["Hock Tan"], topic: "硬件", kind: "exec" },
  { id: "p-garman", names: ["Matt Garman"], topic: "互联网", kind: "exec" },
  { id: "p-ghodsi", names: ["Ali Ghodsi"], topic: "互联网", kind: "exec" },
  { id: "p-intrator", names: ["Michael Intrator"], topic: "互联网", kind: "exec" },
  { id: "p-lila", names: ["Lila Ibrahim"], topic: "AI", kind: "exec" },
  { id: "p-nadler", names: ["Daniel Nadler"], topic: "AI", kind: "exec" },
  { id: "p-truell", names: ["Michael Truell"], topic: "AI", kind: "exec" },
  { id: "p-mirhoseini", names: ["Azalia Mirhoseini"], topic: "硬件", kind: "exec" },
  { id: "p-goldie", names: ["Anna Goldie"], topic: "硬件", kind: "exec" },
  { id: "p-anandkumar", names: ["Anima Anandkumar"], topic: "AI", kind: "exec" },
  { id: "p-shulman", names: ["Mikey Shulman"], topic: "AI", kind: "exec" },
  { id: "p-feldman", names: ["Andrew Feldman"], topic: "硬件", kind: "exec" },
  { id: "p-steinberger", names: ["Peter Steinberger"], topic: "AI", kind: "exec" },

  /* ---------- 常见名：必须搭配科技语境，否则会撞上同名的普通人 ---------- */
  { id: "p-wanghe", names: ["王鹤"], topic: "机器人", kind: "exec", needs: "tech" },
  { id: "p-zhangpeng", names: ["张鹏"], topic: "AI", kind: "exec", needs: "tech" },
  { id: "p-like", names: ["李柯"], topic: "硬件", kind: "exec", needs: "tech" },
  { id: "p-wangyu", names: ["汪玉"], topic: "硬件", kind: "exec", needs: "tech" },
  { id: "p-weishaojun", names: ["魏少军"], topic: "硬件", kind: "exec", needs: "tech" },

  /* ---------- 公共人物：他们进热搜基本是因为 AI 版权/立法争议 ---------- */
  { id: "p-paris", names: ["Paris Hilton"], topic: "AI", kind: "public", needs: "ai" },
  { id: "p-affleck", names: ["Ben Affleck"], topic: "AI", kind: "public", needs: "ai" },
  { id: "p-jgl", names: ["Joseph Gordon-Levitt"], topic: "AI", kind: "public", needs: "ai" },
  { id: "p-sanders", names: ["Bernie Sanders"], topic: "AI", kind: "public", needs: "ai" },
  { id: "p-bogdan", names: ["Doreen Bogdan-Martin"], topic: "AI", kind: "public", needs: "ai" },
];

const AI_CTX =
  /(AI|人工智能|大模型|模型|Agent|智能体|算法|算力|生成式|机器学习|推理|训练|版权|监管|诉讼|立法)/i;

const TECH_CTX =
  /(AI|人工智能|大模型|芯片|半导体|机器人|智能|科技|数码|硬件|算法|软件|发布|开源|算力|平台|产品)/i;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 单个别名的命中判定。
 *
 * 中文直接子串——这正是「千问」自动覆盖「千问办公」的地方。
 * 英文必须卡词边界，否则 Kimi 会命中 Kimiko、Dot 会命中 Dotnet。
 * 「GPT-」这种带连字符的写法按前缀处理。
 */
function hitIn(title: string, name: string): boolean {
  if (/^[\u4e00-\u9fa5]+$/.test(name)) return title.includes(name);
  if (name.endsWith("-")) return title.toLowerCase().includes(name.toLowerCase());
  return new RegExp(`(^|[^a-z0-9])${esc(name)}([^a-z0-9]|$)`, "i").test(title);
}

export interface Hit {
  id: string;
  name: string;
  topic: Topic;
  weight: number;
}

/**
 * 找出标题里命中的所有实体，按权重降序。
 * 一个标题可能同时命中多个（「英伟达投资 OpenAI」），全都要返回，
 * 排序时取最高的那个，分类时按 topic 的先后决定。
 */
export function matchEntities(title: string): Hit[] {
  const out: Hit[] = [];
  const hasAi = AI_CTX.test(title);
  const hasTech = TECH_CTX.test(title);

  for (const e of ENTITIES) {
    if (e.needs === "ai" && !hasAi) continue;
    if (e.needs === "tech" && !hasTech) continue;
    const name = e.names.find((n) => hitIn(title, n));
    if (!name) continue;
    out.push({ id: e.id, name, topic: e.topic, weight: WEIGHT[e.kind] });
  }

  return out.sort((a, b) => b.weight - a.weight);
}

/** 标题是否命中名单——给排序用的快捷判断 */
export function topHit(title: string): Hit | null {
  return matchEntities(title)[0] ?? null;
}
