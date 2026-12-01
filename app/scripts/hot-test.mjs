import { createServer } from "vite";

const SP = "少数派";
const KR = "36氪";
const IT = "IT之家";

const rows = [
  [KR, "36氪AI Builder MeetUp杭州站：从AI硬件到产品落地，年轻Builder分享创业实践"],
  [KR, "恺望数据创始人&CEO 于旭：始于数据，用于场景，让物理AI落地量产 | 36氪 2026WISE商业之王大会"],
  [KR, "Synvas COO Ada殷丽娇：在浏览器里剪辑视频，体验从未如此流畅 | 36氪 2026WISE商业之王大会"],
  [KR, "万物聚合CTO  顾俊博士：具身机器人高能量密度PEEK关节模组 | 36氪 2026WISE商业之王大会"],
  [KR, "杭州谦贞数字科技有限公司创始人、CEO王金鹏：让每一个AI，成为它自己 | 36氪 2026WISE商业之王大会"],
  [KR, "华熙集团董事长、华熙生物董事长兼总裁赵燕：在细胞里重新创造，从被命名到主动改命 | 36氪 2026WISE商业之王大会"],
  [KR, "诺瓦聚变创始人、董事长兼CEO郭后扬：FRC-SMR：Fusion for AI & Beyond开启AI时代的终极能源引擎 | 36氪 2026WISE商业之王大会"],
  [KR, "萤石网络董事会秘书曹静文：扎根真实场景 让AI在万家生活中生长 | 36氪 2026WISE商业之王大会"],
  [KR, "擎天租 首席营销官李可为：让机器人形成生产力：Worken定义机器人服务新时代 | 36氪 2026WISE商业之王大会"],
  [KR, "可计算开店 Locxx.ai CEO 张虹：选址即计算，商圈里说不清的“氛围”，如何被AI计算？ | 36氪 2026WISE商业之王大会"],
  [KR, "SpaceX旗下AI编程工具Cursor更名为Grok Build"],
  [KR, "A股三大指数集体收跌，稀土板块走强"],
  [KR, "“太空起源”再获融资，分享投资、天使基石联合投资"],
  [KR, "泰国政府计划推出新车购置补贴"],
  [KR, "SK海力士拟斥资8746亿韩元用于产品测试工厂"],
  [KR, "Livo团队发布仿生心智推理模型MindMem"],
  [KR, "鸿蒙智行：11月交付38343台"],
  [KR, "荷兰10月零售额同比增长3.2%，非食品消费成为主要增长动力"],
  [KR, "摩尔线程张建中：预计年内推出基于“花港”架构的全功能GPU产品"],
  [KR, "中国石油、宇树科技等在雄安成立具身智能科技公司，注册资本4800万"],
  [KR, "韩国将向炼油商支付1.07万亿韩元，以补偿其因燃油价格上限而遭受的损失"],
  [KR, "机构：北美CSP追加订单驱动 Q3 DRAM产业营收季增24.5%"],
  [KR, "中金公司王曙光：将积极参与稳市及中长期资金入市相关工作"],
  [KR, "韩国与日本正式签署协议，将100亿美元货币互换协议延长三年"],
  [KR, "OpenAI 200亿美元融资遇阻，投资者担忧其估值及融资能力"],
  [KR, "创业板指跌超3%"],
  [KR, "加拿大政府在遭AI网络攻击后下线部分政府网站服务"],
  [KR, "科创50指数跌幅扩大至4%"],
  [KR, "考生利用AI作弊现象在韩国催生新商机"],
  [KR, "国内多家品牌金饰克价下跌"],

  [IT, "上海地铁就“乘客使用计次票出现卡顿等状况”致歉：将持续优化软件系统"],
  [IT, "广汽丰田 11 月销量 53,004 台，铂智品牌交付超 20 万台"],
  [IT, "Ulefone 推出 Atom 3 迷你主机，锐龙 3 7330U 处理器"],
  [IT, "曝 SpaceX 遭五角大楼淘汰，失去美国“金穹”天基导弹拦截器部分竞标资格"],
  [IT, "小米米家加湿空气净化器 6 上架：加湿量达 1011mL/h，支持甲醛数显，1645.8 元（国补后 1399 元）"],
  [IT, "《GTA6》游戏新增催泪细节：宠物狗会哀悼死去主人，玩家称“太真实”"],
  [IT, "小米米家落地灯、米家漫反射吊灯新品开售，799~1699 元"],
  [IT, "vivo X500 E 手机现身官网：骁龙 7 Gen 4 芯片、7200mAh 电池"],
  [IT, "达尔优 Cool68 V2 磁轴键盘发售：“创新 68.1 配列”、8KHz 回报率，349 元起"],
  [IT, "地平线创始人余凯回应 BIS 新规影响：备货可支撑 4 至 6 个月，IP 授权模式转型对冲风险"],
  [IT, "小鹏总裁顾宏地：在售车型全部搭载自研图灵芯片，计划对外向车企、机器人厂商供应该芯片"],
  [IT, "“词元”“手搓”“夯爆了”“不烧心”等入选《咬文嚼字》2026 年十大流行语"],
  [IT, "索尼 PS5《GT 赛车》30 周年纪念 DualSense 手柄控制器国行上架，639 元"],
  [IT, "谷歌 Antigravity 新条款：可运行 harness，违规不牵连谷歌账号"],
  [IT, "“本世代主机末日”：波兰店家称《GTA6》游戏发行后引发 PS5/XBOX 故障潮，维修订单爆满"],
  [IT, "消息称 2027 年国补将调整：家电 / 数码类消费品以旧换新补贴今年底结束，明年不再有"],
  [IT, "爱国者推出 YOGO K100 炫光版白色机箱发售：兼容 360mm 水冷，299 元"],
  [IT, "德国纯电动乘用车新车注册量 2027 年有望首破 100 万辆大关"],
  [IT, "微软亲手终结昔日“新风口”：“Windows 混合现实”将不再获得更新、修复或支持"],
  [IT, "上月全美航班停飞原因查明：路由器兼容故障导致"],
  [IT, "最高 35FPS 帧率：PS5 同源矿卡 BC-250 跑通《GTA 6》游戏"],
  [IT, "2026 年 11 月汽车销量 / 交付汇总（持续更新）：鸿蒙智行 38,343 辆"],
  [IT, "HKC 天启 27H180E 显示器上市：5K 180Hz 双模，HDR1400，5999 元"],
  [IT, "极狐汽车 11 月销量 38504 辆，同比增长 51.63%"],
  [IT, "宇树科技称正在评估“部分腿式机器人实施出口管制”影响，优必选称无直接影响"],
  [IT, "成交均价近 40 万元：鸿蒙智行官宣 2026 年 11 月交付 38,343 台"],
  [IT, "人类必须掌控方向盘：谷歌 DeepMind 哈萨比斯力挺英国首相，呼吁全球共管 AI 风险"],
  [IT, "LG 电子官宣 CES 2027 前夕首发双足版本 LG CLOiD 人形机器人"],
  [IT, "123 云盘宣布免费用户不再默认获得每月免费下载流量，需购买套餐或做任务拿权益"],
  [IT, "不惧此前两连败，曝印度计划明年 1 月再次发射主力运载火箭"],
  [IT, "松口气：21 位顶尖专家评估 Anthropic 量子加密研究，具有学术价值、尚无现实威胁"],

  [SP, "怀旧手记｜联想天玑 1000：一台试图「与世界同步」的国产 PDA"],
  [SP, "派早报：英伟达扩大国家安全与出口管制合规措施等"],
  [SP, "派评 | 近期值得关注的 App"],
  [SP, "秋冬的甜与糯：南瓜和栗子的 13 道食谱"],
  [SP, "从「存起来」到「跑起来」：如何用 AI 卡片工作台盘活你的旧笔记？"],
  [SP, "思维导图：要自己「画」，不要「读」别人的"],
  [SP, "派早报：Anthropic 否认 Claude 故意破坏行为"],
  [SP, "ArcZip：更关心「下一步」的解压工具"],
  [SP, "「黑五」值得买：不容错过的数码硬件优惠"],
  [SP, "本月玩什么｜GTA VI、塞尔达传说 时之笛、魔兽世界：无限"],
];

const server = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

const { judge, pickBest, scoreOf } = await server.ssrLoadModule("/src/lib/hotRules.ts");

const bySource = {};
const judged = [];
const dropped = [];

rows.forEach(([source, title], i) => {
  bySource[source] ??= { all: 0, keep: 0 };
  bySource[source].all++;
  const v = judge(title);
  if (v.keep) {
    bySource[source].keep++;
    // 模拟时间：越靠前的越新，每条差 40 分钟
    const at = new Date(Date.now() - i * 40 * 60e3).toISOString();
    judged.push({ source, topic: v.topic, title, publishedAt: at, score: scoreOf(title, at) });
  } else {
    dropped.push({ source, reason: v.reason, title });
  }
});

console.log("=== 过筛统计 ===");
for (const [s, n] of Object.entries(bySource)) {
  const pct = Math.round((n.keep / n.all) * 100);
  console.log(`${s}: ${n.keep}/${n.all} (${pct}%)`);
}
console.log(`合计: ${judged.length}/${rows.length}\n`);

const picked = pickBest(judged);
console.log(`=== 最终展示 ${picked.length} 条 ===`);
picked.forEach((p, i) => {
  console.log(`${String(i + 1).padStart(2, "0")} [${p.topic}] {${p.score.toFixed(2)}} (${p.source}) ${p.title}`);
});

const srcCount = {};
const topCount = {};
for (const p of picked) {
  srcCount[p.source] = (srcCount[p.source] ?? 0) + 1;
  topCount[p.topic] = (topCount[p.topic] ?? 0) + 1;
}
console.log("\n源分布:", JSON.stringify(srcCount));
console.log("分类分布:", JSON.stringify(topCount));

console.log("\n=== 丢弃（按原因）===");
for (const d of dropped) console.log(`${d.reason.padEnd(8)} (${d.source}) ${d.title}`);

await server.close();
