/**
 * 热搜的四道闸门 + 六分类。
 *
 * 顺序不能调换，每道都在替下一道挡掉会让它判错的东西：
 *
 *   一 · 形态   —— 先看标题的长相，不看内容
 *   二 · 硬排除 —— 命中即砍，但强科技词可以豁免
 *   三 · 准入   —— 强信号命中即收；弱信号要累积，还得有个科技主体
 *   四 · 分类   —— 按命中词投票，不是按顺序第一个
 *
 * 规则全放在前端，是因为词表要经常调（新产品、新名字、新噪音）。
 * 放 Worker 就得每次重新部署，而这类改动恰恰是低频、高风险的手工活。
 */

import { matchEntities, type Topic } from "./ai-entities";

export type { Topic };

/* ============ 第一道：形态 ============ */

/**
 * 峰会演讲实录的识别。
 *
 * 实测 36氪 一天 30 条里有 10 条是同一个大会的演讲，都是
 * 「公司 职务 姓名：一句主张 | 36氪 2026WISE商业之王大会」这个格式。
 * 这不是新闻，是演讲稿，而且标题长、含人名、信息密度低。
 */
const ROLE =
  /(创始人|CEO|CTO|COO|CFO|首席[^，,：:]{0,4}|董事长|总裁|副总裁|合伙人|总经理|负责人|秘书|院长|教授|博士|主席|主管)/;

/** 「回应/表示/宣布」是新闻，不是演讲——这条救了「地平线创始人余凯回应 BIS 新规」 */
const VERB = /(回应|表示|称|透露|宣布|官宣|指出|认为|预计|强调|警告|质疑|否认|确认|呼吁|谈及)/;

/** 活动/峰会后缀：见到就整条砍，不管内容多硬 */
const EVENT = /(\|\s*(36氪|IT之家|少数派|钛媒体|极客公园)|WISE|峰会|大会|论坛|沙龙|MeetUp|发布会现场|年度盛典)/i;

/** 纯资讯栏目与合集，收藏价值低。不限位置——「2026 年 11 月汽车销量 / 交付汇总」这种词在尾部 */
const DIGEST = /(早报|晚报|日报|周报|周记|速递|播报|派评|值得买|看什么|盘点|榜单|汇总|合集)/;

function isSpeech(title: string): boolean {
  if (EVENT.test(title)) return true;
  const c = title.search(/[：:]/);
  if (c < 0 || c > 42) return false;
  const head = title.slice(0, c);
  if (!ROLE.test(head)) return false;
  // 「小鹏总裁顾宏地：在售车型全部搭载自研图灵芯片，向机器人厂商供货」和演讲格式一模一样，
  // 但它是芯片重大消息。内容是硬货就留下——演讲实录很少同时压中两个强信号。
  if (VERB.test(head)) return false;
  return countHard(title) < 2;
}

/* ============ 第二道：硬排除 ============ */

/**
 * 命中即砍，不设豁免。
 *
 * 这里最初给强信号留了个后门，结果第一天就漏了：「鸿蒙智行：11月交付38343台」
 * 因为命中「鸿蒙」被当成科技内容放行，还归进了互联网。销量报表就是销量报表，
 * 里面提到什么牌子都不改变性质，所以这一层必须无条件。
 */
const OFF = [
  /* 股市行情（含个股涨跌，跟指数是两类词） */
  /(A股|沪指|深指|创业板指|科创50|上证指数|恒生指数|纳指|道指|涨停|跌停|收跌|收涨|跌超|涨超|跌幅|涨幅|板块走强|板块领涨|成交额|股价|大涨|暴跌|崩盘)/,
  /* 宏观财经 */
  /(CPI|PPI|PMI|GDP|汇率|货币互换|零售额|社会消费品|进口额|出口额|降息|加息|关税|购置补贴|购车补贴)/i,
  /* 大宗商品 */
  /(金价|银价|金饰|克价|现货黄金|油价|原油|炼油|燃油|成品油|铜价|大宗商品)/,
  /* 汽车销量：报表格式一律不算科技新闻 */
  /(交付\s*[\d,.]+\s*[台辆]|销量\s*[\d,.]+\s*[台辆]|月销|交付量|上险量|新车注册量)/,
  /* 游戏：用具体词，别用「主机」——「迷你主机」会误伤 */
  /(GTA|PS5|XBOX|Xbox|任天堂|Switch|Steam|游戏主机|主机游戏|手游|网游|电竞|游戏发行)/,
  /* 娱乐与生活 */
  /(明星|综艺|影视|票房|演唱会|恋情|结婚|离婚|食谱|菜谱|养生|减肥|护肤|星座|穿搭|旅游攻略|彩票)/,
];

function isOffTopic(title: string): boolean {
  return OFF.some((re) => re.test(title));
}

/* ============ 第三道：准入 ============ */

/**
 * 强信号：命中一个就算科技内容，同时决定分类。
 * 每类都列得比较全，因为这是召回的主力——宁可多认，靠后面排序区分轻重。
 */
const STRONG: Record<Exclude<Topic, "产业">, RegExp> = {
  机器人:
    /(机器人|具身|人形|机械臂|灵巧手|四足|双足|无人机|自动驾驶|智驾|无人车|激光雷达|关节模组|谐波减速器)/,
  前沿:
    /(量子|核聚变|聚变|托卡马克|航天|火箭|卫星|星舰|6G|5G基带|脑机|超导|纳米|光子|光刻|固态电池|光伏|氢能|钙钛矿)/,
  硬件:
    /(芯片|半导体|晶圆|制程|SoC|处理器|显卡|GPU|CPU|NPU|DRAM|HBM|内存|闪存|固态硬盘|屏幕|OLED|MiniLED|传感器|电池|快充|主板|机箱|键盘|鼠标|显示器|手机|平板|笔记本|耳机|手表|相机|投影|路由器|扩展坞|散热器|iPhone|iPad|MacBook|折叠屏|蓝牙|音箱|摄像头|镜头|NFC)/,
  AI: /(大模型|人工智能|(?:^|[^A-Za-z])AI(?:[^A-Za-z]|$)|智能体|Agent|推理|微调|RAG|多模态|算力|AIGC|生成式|Transformer|扩散模型|机器学习|深度学习|语音合成|TTS|语音模型|文生图|文生视频)/,
  互联网:
    /(开源|GitHub|API|云服务|数据中心|CDN|浏览器|操作系统|鸿蒙|HarmonyOS|安卓|iOS|小程序|算法推荐|电商|短视频|直播带货|社交平台)/,
};

const INDUSTRY =
  /(融资|并购|收购|IPO|估值|营收|订单|供应链|产能|量产|出货量|专利|裁员|上市募资)/;

/** 弱信号：单独出现不算，要有第二个，或者搭一个科技主体 */
const WEAK =
  /(发布|推出|上新|上架|开售|发售|上市|上线|更新|升级|评测|拆解|曝光|泄露|涨价|降价|限免|首发|亮相|官宣|调整|下架|停服|量产|交付)/g;

/**
 * 硬信号 = 真正的技术词，不含「融资、订单、营收」这类产业词。
 * 分家和演讲规则共用它：产业词太泛，「引发 PS5 故障潮，维修订单爆满」也能凑出一个，
 * 拿它当豁免依据会把游戏新闻放进来。
 */
function countHard(title: string): number {
  let n = 0;
  for (const re of Object.values(STRONG)) if (re.test(title)) n++;
  return n;
}

/** 分类用：硬信号 + 产业 */
function countStrong(title: string): number {
  return countHard(title) + (INDUSTRY.test(title) ? 1 : 0);
}

function countWeak(title: string): number {
  return (title.match(WEAK) ?? []).length;
}

function isTechEnough(title: string): boolean {
  if (countHard(title) > 0) return true;
  // 名单里的产品/公司出现，本身就是科技内容。
  // 「曝 SpaceX 遭五角大楼淘汰」「SK海力士斥资建测试厂」都没有技术词，但显然是新闻。
  const ent = matchEntities(title)[0];
  if (ent && ent.weight >= 0.6) return true;
  const weak = countWeak(title);
  if (weak >= 2) return true;
  // 只有一个弱信号时，必须能认出一个主体
  return weak >= 1 && Boolean(ent);
}

/* ============ 第四道：分类 ============ */

/**
 * 按「命中的类别数」投票，不是按词表顺序第一个命中。
 * 平票时按下面这个顺序：机器人 > 前沿 > 硬件 > AI > 互联网 > 产业。
 */
const TOPIC_ORDER: Array<Exclude<Topic, "产业">> = ["机器人", "前沿", "硬件", "AI", "互联网"];

export function topicOf(title: string): Topic {
  const hits = TOPIC_ORDER.filter((t) => STRONG[t].test(title));
  if (hits.length) return hits[0];
  if (INDUSTRY.test(title)) return "产业";
  // 标题里认出了实体但没有强信号词，用实体自带的分类兜底
  const ent = matchEntities(title)[0];
  return ent?.topic ?? "产业";
}

/* ============ 对外：一次判定 ============ */

export interface Verdict {
  keep: boolean;
  /** 被砍的原因，调试用；不留日志时也不影响 */
  reason?: "speech" | "digest" | "offtopic" | "weak";
  topic: Topic | null;
}

export function judge(title: string): Verdict {
  if (DIGEST.test(title)) return { keep: false, reason: "digest", topic: null };
  if (isSpeech(title)) return { keep: false, reason: "speech", topic: null };
  if (isOffTopic(title)) return { keep: false, reason: "offtopic", topic: null };
  if (!isTechEnough(title)) return { keep: false, reason: "weak", topic: null };
  return { keep: true, topic: topicOf(title) };
}

/**
 * 分类权重。用户要的「优先级」是有方向的：AI 和机器人排前面，消费电子排后面。
 * 没有这层的话，名单里命中「小米」的加湿器会压过没进名单的新模型发布。
 */
const TOPIC_W: Record<Topic, number> = {
  AI: 0.45,
  机器人: 0.45,
  前沿: 0.4,
  互联网: 0.25,
  硬件: 0.2,
  产业: 0.1,
};

/**
 * 排序分：名单权重 + 技术密度 + 分类 + 新鲜度，四项相加。
 *
 * 刻意没有让名单一家独大 —— 名单只认得我认识的东西，
 * 「Livo 发布推理模型」这种没人知道的新模型靠技术密度和分类也能排上来。
 * 新鲜度用连续衰减而不是三档，否则同一档里 1 小时前和 20 小时前完全同分。
 */
export function scoreOf(title: string, publishedAt: string | null): number {
  const ent = matchEntities(title)[0];
  const base = ent ? ent.weight : 0;
  const tech = Math.min(0.4, countHard(title) * 0.2);
  const topic = TOPIC_W[topicOf(title)] ?? 0.2;
  const ageH = publishedAt ? (Date.now() - new Date(publishedAt).getTime()) / 3600e3 : 999;
  const fresh = ageH < 48 ? 0.4 * (1 - ageH / 48) : 0;
  return base + tech + topic + fresh;
}

/* ============ 配额分配 ============ */

/** 每源配额按过筛纯度给，不是平均主义。量子位只有 10 条，给多了也用不上 */
const QUOTA: Record<string, number> = { IT之家: 7, 极客公园: 5, 量子位: 4, 少数派: 2 };

export const HOT_TOTAL = 18;

/** 单类最多几条，避免一整晚全是手机发布会 */
const TOPIC_CAP = 8;

/**
 * 两轮分配。第一轮按源配额填；填不满的把名额让给别的源 ——
 * 少数派一天只有一条时，硬留四个位置就是浪费。
 * 第二轮只受单类上限约束，总数不够也不硬凑（宁少）。
 */
export function pickBest<T extends { source: string; topic: Topic; score: number }>(
  items: T[],
  total = HOT_TOTAL,
): T[] {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const bySource = new Map<string, number>();
  const byTopic = new Map<string, number>();
  const out: T[] = [];
  const rest: T[] = [];

  for (const it of sorted) {
    const cap = QUOTA[it.source] ?? 6;
    const used = bySource.get(it.source) ?? 0;
    const sameTopic = byTopic.get(it.topic) ?? 0;
    if (used >= cap || sameTopic >= TOPIC_CAP) {
      rest.push(it);
      continue;
    }
    out.push(it);
    bySource.set(it.source, used + 1);
    byTopic.set(it.topic, sameTopic + 1);
    if (out.length >= total) return out;
  }

  for (const it of rest) {
    if (out.length >= total) break;
    const sameTopic = byTopic.get(it.topic) ?? 0;
    if (sameTopic >= TOPIC_CAP) continue;
    out.push(it);
    byTopic.set(it.topic, sameTopic + 1);
  }

  return out.sort((a, b) => b.score - a.score);
}
