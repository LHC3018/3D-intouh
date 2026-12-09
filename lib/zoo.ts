/**
 * 100 类产品本体库（Product Zoo）
 *
 * 训练集不是靠人工拍 100 种产品，而是"定义 100 种产品 + 用程序渲染它们的样本"：
 * 每个产品记录形态原型（archetype）、配色、核心规格、特色部件；
 * scripts/train-zoo.ts 用 34 个形态原型的参数化光栅化器批量生成样本，
 * 再提取 18+12 维特征训练分类器。这样这套识别能力不依赖任何外部数据集或模型文件。
 *
 * 3 个产品（phone / earbuds / watch）同时具备 Three.js 拆解模型，其余 97 个只有
 * 本体信息 + 部件清单（识别后仍然可以看规格、看部件、导出代码）。
 */

import type { Category, PartSpec, ProductSpec } from "./catalog";

export type ZooGroup =
  | "mobile"
  | "audio"
  | "wear"
  | "compute"
  | "imaging"
  | "power"
  | "kitchen"
  | "home"
  | "care"
  | "tool";

export type ArchetypeId =
  | "slate"
  | "fold"
  | "buds-case"
  | "buds-pair"
  | "headband"
  | "neckband"
  | "cylinder"
  | "bar"
  | "watch-round"
  | "watch-square"
  | "ring"
  | "goggles"
  | "glasses"
  | "clamshell"
  | "tower"
  | "minibox"
  | "panel"
  | "mouse"
  | "camera"
  | "drone"
  | "gimbal"
  | "projector"
  | "puck"
  | "pot"
  | "kettle"
  | "oven"
  | "fan"
  | "robotvac"
  | "bulb"
  | "lockbody"
  | "stick"
  | "gun"
  | "handle-body"
  | "scooter";

export type Trait =
  | "screen"
  | "lens"
  | "pins"
  | "antenna"
  | "keys"
  | "grips"
  | "handle"
  | "wheels"
  | "grill"
  | "strap"
  | "slim"
  | "cuff";

export interface ZooPart {
  id: string;
  name: string;
  en: string;
  category: Category;
  summary: string;
  params: [string, string][];
}

export interface ZooProduct {
  id: string;
  name: string;
  en: string;
  group: ZooGroup;
  archetype: ArchetypeId;
  /** 主体色 / 点缀色（训练样本的配色先验，也是产品库卡片色） */
  body: string;
  accent: string;
  tagline: string;
  /** 核心规格，展示用 */
  specs: [string, string][];
  /** 特色部件（与形态原型的基础部件合并成部件清单） */
  parts: ZooPart[];
  /** 宽高比覆盖（默认取形态原型） */
  aspect: number;
  traits: Trait[];
  /** 是否有 Three.js 拆解模型 */
  model3d: boolean;
}

export const ZOO_GROUPS: { id: ZooGroup; label: string; en: string; desc: string }[] = [
  { id: "mobile", label: "移动终端", en: "Mobile & Tablet", desc: "手机、平板、阅读器与掌机" },
  { id: "audio", label: "音频设备", en: "Audio", desc: "耳机、音箱、回音壁与扩音" },
  { id: "wear", label: "穿戴设备", en: "Wearables", desc: "手表、手环、戒指与 XR 眼镜" },
  { id: "compute", label: "计算与外设", en: "Computing & Peripherals", desc: "笔电、主机、显示器与输入设备" },
  { id: "imaging", label: "影像设备", en: "Imaging", desc: "相机、镜头、无人机与投影" },
  { id: "power", label: "电源配件", en: "Power", desc: "充电宝、充电器、储能与插排" },
  { id: "kitchen", label: "厨房电器", en: "Kitchen", desc: "电饭煲、炸锅、咖啡机与烟机" },
  { id: "home", label: "家居环境", en: "Home", desc: "清洁、净化、温控与门锁照明" },
  { id: "care", label: "个护健康", en: "Personal Care", desc: "口腔、美发、理容与健康监测" },
  { id: "tool", label: "工具与户外", en: "Tools & Outdoor", desc: "电动工具、出行与测量仪器" },
];

/** 形态原型的默认宽高比（宽 / 高） */
export const ARCHETYPE_ASPECT: Record<ArchetypeId, number> = {
  slate: 0.5,
  fold: 0.9,
  "buds-case": 1.4,
  "buds-pair": 1.5,
  headband: 1.02,
  neckband: 1.35,
  cylinder: 0.78,
  bar: 3.1,
  "watch-round": 0.72,
  "watch-square": 0.78,
  ring: 1,
  goggles: 1.5,
  glasses: 2.1,
  clamshell: 1.45,
  tower: 0.46,
  minibox: 1.6,
  panel: 1.55,
  mouse: 0.62,
  camera: 1.22,
  drone: 1,
  gimbal: 0.55,
  projector: 1.5,
  puck: 1,
  pot: 1.05,
  kettle: 0.95,
  oven: 1.18,
  fan: 0.62,
  robotvac: 1,
  bulb: 0.6,
  lockbody: 0.42,
  stick: 0.2,
  gun: 1.3,
  "handle-body": 0.42,
  scooter: 0.78,
};

/** 形态原型的基础部件，产品可追加特色部件 */
const BASE_PARTS: Record<ArchetypeId, [string, string][]> = {
  slate: [
    ["屏幕总成", "盖板玻璃 + 触控 + 显示面板"],
    ["中框结构件", "铝合金 / 钛合金 CNC 中框"],
    ["主板", "SoC + 存储 + 射频"],
    ["电池", "锂聚合物电芯"],
    ["后盖", "玻璃 / 复合板材"],
  ],
  fold: [
    ["内屏总成", "UTG 超薄玻璃 + 折叠 OLED"],
    ["水滴铰链", "多连杆精密铰链"],
    ["主板", "双主板 + 转接排线"],
    ["双电池", "左右分体电芯"],
    ["外屏", "外屏盖板 + 面板"],
  ],
  "buds-case": [
    ["充电仓上盖", "磁吸开合上盖"],
    ["充电仓下壳", "电池仓 + 充电触点"],
    ["左耳塞", "发声单元 + 降噪麦克风"],
    ["右耳塞", "发声单元 + 降噪麦克风"],
    ["仓内电池", "锂聚合物电芯"],
  ],
  "buds-pair": [
    ["左耳塞", "动圈 / 动铁发声单元"],
    ["右耳塞", "动圈 / 动铁发声单元"],
    ["耳塞套", "硅胶 / 海绵耳塞套"],
    ["线材与分线器", "无氧铜线 + 分线器"],
    ["音频插头", "3.5mm / Type-C"],
  ],
  headband: [
    ["头梁", "伸缩头梁 + 缓冲垫"],
    ["左耳罩", "耳罩 + 驱动单元"],
    ["右耳罩", "耳罩 + 驱动单元"],
    ["降噪麦克风阵列", "前馈 + 反馈麦克风"],
    ["内置电池", "快充电芯"],
  ],
  neckband: [
    ["颈带主体", "记忆金属颈带"],
    ["左发声单元", "动圈单元"],
    ["右发声单元", "动圈单元"],
    ["线控模块", "按键 + 麦克风"],
    ["电池", "双端电芯"],
  ],
  cylinder: [
    ["网罩", "声学透声网罩"],
    ["驱动单元", "全频 / 同轴单元"],
    ["主板与功放", "D 类功放 + 无线模组"],
    ["电池组", "圆柱电芯组"],
    ["底盖与脚垫", "减震脚垫 + 接口"],
  ],
  bar: [
    ["面板", "阳极氧化面板"],
    ["发声单元阵列", "多单元线阵"],
    ["主板", "解码 + 功放"],
    ["接口背板", "HDMI / 电源 / 网口"],
  ],
  "watch-round": [
    ["圆形表壳", "不锈钢 / 钛表壳"],
    ["表盘总成", "AMOLED + 蓝宝石盖板"],
    ["主板", "SoC + 定位 + 无线"],
    ["电池", "异形电芯"],
    ["表带", "氟橡胶 / 尼龙表带"],
  ],
  "watch-square": [
    ["方形表壳", "铝合金表壳"],
    ["表盘总成", "LTPO AMOLED"],
    ["主板", "SoC + 双频定位"],
    ["电池", "叠片电芯"],
    ["表带", "快拆表带"],
  ],
  ring: [
    ["外环", "钛合金 / 陶瓷外环"],
    ["内芯", "树脂封装内芯"],
    ["光学传感器", "PPG 心率血氧"],
    ["微型电池", "微型锂电 + 无线充"],
  ],
  goggles: [
    ["面罩外壳", "PC 面罩 + 缓冲面贴"],
    ["光学模组", "Pancake 光学"],
    ["显示面板", "Micro-OLED 双目"],
    ["主板", "XR 芯片 + 6DoF"],
    ["电池", "后置配重电池"],
  ],
  glasses: [
    ["镜架", "TR90 / 钛镜架"],
    ["光机模组", "Micro-LED 光机"],
    ["镜片", "波导 / 变色镜片"],
    ["主板", "低功耗 SoC"],
    ["电池", "镜腿双电池"],
  ],
  clamshell: [
    ["屏幕总成", "IPS / OLED 面板"],
    ["键盘面", "键盘 + 触控板"],
    ["转轴", "金属转轴"],
    ["主板", "CPU + 内存 + 存储"],
    ["电池", "多芯锂电"],
    ["散热模组", "热管 + 风扇"],
  ],
  tower: [
    ["机箱", "钢化玻璃 / 钢板机箱"],
    ["主板", "ATX / ITX 主板"],
    ["电源", "开关电源"],
    ["散热器", "风冷 / 水冷"],
    ["存储", "SSD + 内存"],
  ],
  minibox: [
    ["外壳", "阳极氧化铝外壳"],
    ["主板", "核心板 + 接口板"],
    ["存储", "eMMC / SSD"],
    ["接口模组", "USB / HDMI / 网口"],
  ],
  panel: [
    ["面板", "LCD / OLED 面板"],
    ["背光模组", "直下式 / 侧入式背光"],
    ["驱动主板", "时序控制 + 电源"],
    ["支架", "升降 / 壁挂支架"],
  ],
  mouse: [
    ["上盖", "UV 涂层上盖"],
    ["按键微动", "欧姆龙微动"],
    ["光学传感器", "光学 / 激光传感器"],
    ["电池", "内置锂电 / 干电池"],
    ["滚轮编码器", "金属滚轮 + 编码器"],
  ],
  camera: [
    ["机身", "镁合金机身"],
    ["卡口", "金属卡口 + 触点"],
    ["图像传感器", "CMOS / BSI CMOS"],
    ["主板", "图像处理器 + 存储"],
    ["电池", "可换锂电池"],
  ],
  drone: [
    ["机身", "折叠机身"],
    ["机臂", "碳纤维 / 塑料机臂"],
    ["电机与桨叶", "无刷电机 + 快拆桨"],
    ["云台相机", "三轴云台 + CMOS"],
    ["电池", "高倍率锂电"],
  ],
  gimbal: [
    ["手柄", "握持手柄 + 摇杆"],
    ["云台电机", "三轴无刷电机"],
    ["相机模组", "CMOS + 定焦镜头"],
    ["电池", "手柄内置电池"],
    ["控制板", "增稳算法板"],
  ],
  projector: [
    ["光机", "LED / 激光光机"],
    ["投影镜头", "玻璃 / 树脂镜头"],
    ["主板", "解码 + 梯形校正"],
    ["散热系统", "涡轮风扇 + 风道"],
    ["音箱", "全频扬声器"],
  ],
  puck: [
    ["上壳", "PC / 金属上壳"],
    ["底壳", "防滑底壳"],
    ["电路板", "主控 + 传感"],
    ["电池", "锂电 / 纽扣电芯"],
    ["传感模组", "称重 / 磁吸 / 温湿度"],
  ],
  pot: [
    ["锅体 / 内胆", "不粘涂层内胆"],
    ["加热盘", "IH 线圈 / 发热盘"],
    ["温控组件", "NTC + 熔断保护"],
    ["上盖", "可拆洗上盖"],
    ["控制面板", "触控 / 旋钮面板"],
  ],
  kettle: [
    ["壶身", "304 不锈钢壶身"],
    ["加热底盘", "铸铝发热盘"],
    ["温控器", "双金属温控"],
    ["手柄与壶盖", "防烫手柄 + 壶盖"],
  ],
  oven: [
    ["腔体", "搪瓷内腔"],
    ["门体", "双层玻璃门"],
    ["加热元件", "加热管 / 磁控管"],
    ["控制板", "触控 + 变频板"],
    ["风扇与风道", "热风循环"],
  ],
  fan: [
    ["网罩", "细密金属网罩"],
    ["扇叶", "七叶 / 九叶扇叶"],
    ["电机", "直流无刷电机"],
    ["立柱与底座", "伸缩立柱 + 配重底座"],
  ],
  robotvac: [
    ["上盖", "IMD 上盖"],
    ["激光雷达", "DTOF / LDS 雷达"],
    ["边刷与滚刷", "双边刷 + 胶刷"],
    ["尘盒", "可水洗尘盒"],
    ["电池组", "高倍率锂电"],
  ],
  bulb: [
    ["灯罩", "PC 乳白灯罩"],
    ["LED 模组", "COB / SMD 灯珠板"],
    ["驱动电源", "恒流驱动"],
    ["螺口灯头", "E27 / E14 灯头"],
  ],
  lockbody: [
    ["外面板", "锌合金面板"],
    ["锁体", "天地钩锁体"],
    ["指纹模组", "半导体指纹头"],
    ["电池仓", "干电池 / 锂电"],
    ["离合器", "电机离合器"],
  ],
  stick: [
    ["手柄", "防滑手柄"],
    ["电池", "内置锂电"],
    ["电机", "高速电机"],
    ["头部件", "功能头 / 刷头"],
  ],
  gun: [
    ["机身", "工程塑料机身"],
    ["电机", "高速无刷电机"],
    ["开关与调速", "扳机 + 调速板"],
    ["电池包", "可换电池包"],
  ],
  "handle-body": [
    ["手柄", "人体工学手柄"],
    ["刀头 / 刷头", "可换功能头"],
    ["电机", "低噪电机"],
    ["电池", "内置锂电"],
  ],
  scooter: [
    ["踏板", "铝合金踏板"],
    ["立杆", "折叠立杆"],
    ["轮组", "充气 / 实心胎"],
    ["电池与控制器", "电池包 + FOC 控制器"],
  ],
};

const CATEGORY_RULES: [RegExp, Category][] = [
  [/电池|电源|充电|线圈|供电|电芯/, "power"],
  [/屏|显示|外壳|机箱|中框|后盖|盖板|镜架|镜片|灯罩|面板|表壳|表带|网罩|腔体|门体|壶身|锅体|内胆|踏板|立杆|手柄|头梁|耳罩|镜筒|机身|外套|支架|底座/i, "exterior"],
  [/主板|芯片|SoC|处理器|传感器|雷达|模组|光机|镜头|驱动单元|电机|风扇|功放|散热|编码器|微动|铰链|转轴|控制|主控|传感|电源管理/, "core"],
];

function categoryOf(name: string): Category {
  for (const [re, cat] of CATEGORY_RULES) if (re.test(name)) return cat;
  return "support";
}

interface RawProduct {
  id: string;
  name: string;
  en: string;
  group: ZooGroup;
  archetype: ArchetypeId;
  body: string;
  accent: string;
  tagline: string;
  specs: [string, string][];
  sig: [string, string][];
  aspect?: number;
  traits?: Trait[];
  model3d?: boolean;
}

function p(
  id: string,
  name: string,
  en: string,
  group: ZooGroup,
  archetype: ArchetypeId,
  body: string,
  accent: string,
  tagline: string,
  specs: [string, string][],
  sig: [string, string][],
  opt: { aspect?: number; traits?: Trait[]; model3d?: boolean } = {},
): RawProduct {
  return { id, name, en, group, archetype, body, accent, tagline, specs, sig, ...opt };
}

const RAW: RawProduct[] = [
  // ---------------- 移动终端 ----------------
  p("phone", "旗舰智能手机", "Flagship Smartphone", "mobile", "slate", "#9aa6b8", "#1b2230",
    "钛合金一体中框 · 三摄模组 · 100W 快充",
    [["屏幕", '6.7" LTPO OLED'], ["电池", "4850 mAh"], ["重量", "199 g"]],
    [["超视网膜显示屏", "LTPO OLED 120Hz"], ["后置三摄模组", '1/1.3" 主摄 + 潜望'], ["钛合金中框", "航空级钛合金"]],
    { traits: ["screen", "lens"], model3d: true }),
  p("fold-phone", "折叠屏手机", "Foldable Phone", "mobile", "fold", "#c9c3b8", "#2a2f3a",
    "水滴铰链 · 内外双屏 · 大折叠",
    [["内屏", '7.9" 折叠 OLED'], ["厚度", "展开 5.3 mm"], ["铰链", "40 万次折叠"]],
    [["内折柔性屏", "UTG 超薄玻璃"], ["水滴铰链", "多连杆无痕折叠"], ["外屏总成", '6.4" 直板外屏']],
    { traits: ["screen"] }),
  p("rugged-phone", "三防手机", "Rugged Phone", "mobile", "slate", "#3c4149", "#f59e0b",
    "IP68 防水 · 抗跌落 1.8 m · 大电池",
    [["防护", "IP68 / MIL-STD-810H"], ["电池", "6800 mAh"], ["重量", "312 g"]],
    [["加固中框", "橡胶包边 + 金属骨架"], ["大容量电池", "6800 mAh"], ["防护盖板", "防水胶塞"]],
    { traits: ["screen", "grips"] }),
  p("game-phone", "游戏手机", "Gaming Phone", "mobile", "slate", "#22262e", "#22d3ee",
    "肩键 · 主动散热 · 高刷屏",
    [["屏幕", '6.8" 165Hz'], ["散热", "离心风扇"], ["肩键", "双超声波肩键"]],
    [["均热板", "大面积 VC 均热板"], ["离心风扇", "主动风冷模组"], ["肩键模组", "超声波触控肩键"]],
    { traits: ["screen", "grill"] }),
  p("tablet", "平板电脑", "Tablet", "mobile", "slate", "#a8b0bd", "#20242c",
    "12.9 英寸 · 键盘手写双支持",
    [["屏幕", '12.9" mini-LED'], ["厚度", "6.4 mm"], ["电池", "10 000 mAh"]],
    [["大尺寸屏幕", "mini-LED 背光"], ["四扬声器", "四声道扬声器"], ["磁吸键盘接口", "Pogo Pin 接口"]],
    { aspect: 0.72, traits: ["screen"] }),
  p("e-reader", "电子书阅读器", "E-Reader", "mobile", "slate", "#e6e2d8", "#1a1a1a",
    "电子墨水屏 · 30 天续航",
    [["屏幕", '7" E-Ink Carta'], ["续航", "约 30 天"], ["重量", "195 g"]],
    [["电子墨水屏", "300 ppi 墨水屏"], ["前光灯组", "暖光导光层"], ["翻页键", "实体按键"]],
    { aspect: 0.7, traits: ["screen"] }),
  p("handheld", "掌上游戏机", "Handheld Console", "mobile", "slate", "#2b3038", "#ef4444",
    "7 英寸屏 · 一体式手柄",
    [["屏幕", '7" 120Hz LCD'], ["性能", "定制 APU"], ["重量", "609 g"]],
    [["一体式握把", "人体工学握把"], ["摇杆模组", "霍尔摇杆"], ["主动散热", "涡轮风扇"]],
    { aspect: 1.7, traits: ["screen", "grips"] }),
  p("portable-monitor", "便携显示器", "Portable Monitor", "mobile", "panel", "#2a2f36", "#38bdf8",
    '15.6 英寸 · 双 Type-C 供电',
    [["屏幕", '15.6" 1080p'], ["接口", "双 Type-C + mini HDMI"], ["重量", "780 g"]],
    [["面板总成", "IPS 全高清面板"], ["保护皮套", "磁吸折叠皮套"], ["驱动板", "一线通驱动板"]],
    { aspect: 1.7 }),
  p("translator", "翻译机", "Translator", "mobile", "slate", "#dfe3e8", "#2563eb",
    "离线翻译 · 双屏对话",
    [["语种", "离线 18 语种"], ["屏幕", '3.1" 双屏'], ["电池", "2000 mAh"]],
    [["主屏幕", "触控主屏"], ["麦克风阵列", "双麦降噪"], ["翻译按键", "对讲按键"]],
    { aspect: 0.62, traits: ["screen"] }),
  p("learning-pad", "学习机", "Learning Tablet", "mobile", "slate", "#cfd8e3", "#0ea5e9",
    "护眼屏 · 指尖点读",
    [["屏幕", '11" 类纸屏'], ["摄像头", "升降式 1300 万"], ["电池", "8000 mAh"]],
    [["类纸护眼屏", "防眩光类纸膜"], ["升降摄像头", "翻转式摄像头"], ["点读笔槽", "磁吸收纳"]],
    { aspect: 0.75, traits: ["screen", "lens"] }),

  // ---------------- 音频设备 ----------------
  p("earbuds", "TWS 降噪耳机", "TWS Earbuds", "audio", "buds-case", "#eef1f6", "#94a3b8",
    "双馈降噪 · 空间音频 · 无线充电",
    [["降噪深度", "-48 dB"], ["续航", "6 h + 24 h"], ["蓝牙", "5.4 / LE Audio"]],
    [["动圈发声单元", "11 mm 复合振膜"], ["降噪麦克风", "三麦双馈"], ["充电仓电池", "500 mAh"]],
    { traits: ["lens"], model3d: true }),
  p("headphone", "头戴式降噪耳机", "Over-Ear Headphones", "audio", "headband", "#2f333a", "#a3a3a3",
    "40 mm 单元 · 混合降噪 · 40 h",
    [["单元", "40 mm 动圈"], ["续航", "40 h"], ["重量", "254 g"]],
    [["40 mm 驱动单元", "镀铍振膜"], ["记忆棉耳罩", "蛋白皮记忆棉"], ["折叠头梁", "金属伸缩头梁"]],
    { traits: ["cuff"] }),
  p("neckband", "颈挂式耳机", "Neckband Earbuds", "audio", "neckband", "#1f2937", "#f97316",
    "颈挂防丢 · 18 h 续航",
    [["续航", "18 h"], ["防护", "IPX5"], ["重量", "34 g"]],
    [["记忆颈带", "钛合金记忆丝"], ["磁吸耳塞", "磁吸收纳"], ["线控模块", "三键线控"]],
    {}),
  p("bone-conduction", "骨传导耳机", "Bone Conduction", "audio", "neckband", "#374151", "#22c55e",
    "不入耳 · 开放聆听",
    [["续航", "10 h"], ["防护", "IP67"], ["重量", "28 g"]],
    [["骨传导振子", "大尺寸振子"], ["后挂钛丝", "柔性钛丝"], ["麦克风", "双麦降噪"]],
    { aspect: 1.5 }),
  p("bluetooth-speaker", "便携蓝牙音箱", "Portable Speaker", "audio", "cylinder", "#1e293b", "#f59e0b",
    "IPX7 防水 · 20 W 输出",
    [["功率", "20 W"], ["续航", "16 h"], ["防护", "IPX7"]],
    [["全频单元", "52 mm 单元 + 双被动振膜"], ["防水网罩", "编织防水网布"], ["提手", "硅胶提手"]],
    { traits: ["grill"] }),
  p("smart-speaker", "智能音箱", "Smart Speaker", "audio", "cylinder", "#dbe0e6", "#3b82f6",
    "远场语音 · 智能家居中枢",
    [["麦克风", "六麦环形阵列"], ["功率", "30 W"], ["协议", "Wi-Fi 6 / 蓝牙 Mesh"]],
    [["麦克风阵列", "六麦远场拾音"], ["低音单元", "3 英寸低音"], ["LED 灯环", "环形指示灯"]],
    { traits: ["grill", "screen"], aspect: 0.85 }),
  p("soundbar", "回音壁", "Soundbar", "audio", "bar", "#23262b", "#64748b",
    "5.1.2 声道 · 杜比全景声",
    [["声道", "5.1.2"], ["功率", "320 W"], ["接口", "HDMI eARC"]],
    [["天空声道单元", "上射全频单元"], ["低音炮接口", "无线低音炮"], ["声学网罩", "金属网罩"]],
    { traits: ["grill"] }),
  p("megaphone", "便携扩音器", "Megaphone", "audio", "gun", "#f97316", "#1f2937",
    "25 W 喊话 · 录音循环",
    [["功率", "25 W"], ["续航", "8 h"], ["重量", "620 g"]],
    [["喇叭单元", "号角式喇叭"], ["功放板", "D 类功放"], ["电池组", "18650 电池组"]],
    { aspect: 1.5 }),
  p("wired-iem", "有线入耳耳机", "Wired IEM", "audio", "buds-pair", "#cbd5e1", "#0f172a",
    "动铁三单元 · 可换线",
    [["单元", "三动铁"], ["阻抗", "18 Ω"], ["线材", "0.78 双针"]],
    [["动铁单元", "楼氏动铁 ×3"], ["分频器", "三分频电路"], ["MMCX 接口", "可换线接口"]],
    { aspect: 1.15 }),
  p("desktop-speaker", "桌面音箱", "Desktop Speakers", "audio", "minibox", "#3b3226", "#d4a373",
    "二分频 · 木质箱体",
    [["单元", "4 英寸 + 1 英寸"], ["功率", "2 × 30 W"], ["箱体", "MDF 木质"]],
    [["中低音单元", "4 英寸纸盆"], ["高音单元", "丝膜球顶"], ["功放板", "双声道功放"]],
    { aspect: 1.25 }),

  // ---------------- 穿戴设备 ----------------
  p("watch", "智能手表", "Smartwatch", "wear", "watch-square", "#3f4756", "#0ea5e9",
    "LTPO 常显 · 双频 GPS · 血氧",
    [["屏幕", '1.9" LTPO'], ["续航", "18 h / 36 h"], ["防水", "5 ATM + IP68"]],
    [["LTPO 表盘", "常显 AMOLED"], ["光学心率模组", "PPG 四通道"], ["线性马达", "X 轴线性马达"]],
    { traits: ["screen", "strap"], model3d: true }),
  p("round-watch", "圆形运动手表", "Sports Watch", "wear", "watch-round", "#1c1f24", "#f43f5e",
    "钛表壳 · 双频定位 · 30 天续航",
    [["续航", "30 天"], ["定位", "双频五星"], ["表壳", "钛合金"]],
    [["圆形表壳", "钛合金一体壳"], ["GPS 天线", "双频陶瓷天线"], ["气压高度计", "气压传感器"]],
    { traits: ["screen", "strap"] }),
  p("band", "智能手环", "Fitness Band", "wear", "watch-round", "#111827", "#22d3ee",
    "1.6 英寸 AMOLED · 14 天续航",
    [["屏幕", '1.6" AMOLED'], ["续航", "14 天"], ["重量", "24 g"]],
    [["窄屏模组", "AMOLED 窄屏"], ["腕带", "TPU 腕带"], ["血氧传感器", "反射式血氧"]],
    { aspect: 0.5, traits: ["screen", "strap", "slim"] }),
  p("ring", "智能戒指", "Smart Ring", "wear", "ring", "#8b8f96", "#111827",
    "钛外环 · 7 天续航 · 睡眠监测",
    [["重量", "3 g"], ["续航", "7 天"], ["材质", "钛合金 + 树脂"]],
    [["光学心率传感", "红外 PPG"], ["微型电池", "微型固态电池"], ["无线充线圈", "微型线圈"]],
    {}),
  p("vr", "VR 一体机", "VR Headset", "wear", "goggles", "#e5e7eb", "#1f2937",
    "Pancake 光学 · 双目 4K",
    [["显示", "双目 2160×2160"], ["光学", "Pancake"], ["重量", "515 g"]],
    [["Pancake 光机", "折叠光路模组"], ["面贴", "可换缓冲面贴"], ["头带", "旋钮头带"]],
    { traits: ["strap"] }),
  p("ar-glasses", "AR 眼镜", "AR Glasses", "wear", "glasses", "#22252b", "#38bdf8",
    "Micro-LED 光机 · 波导显示",
    [["显示", "单绿色 Micro-LED"], ["重量", "78 g"], ["视场角", "30°"]],
    [["波导镜片", "衍射光波导"], ["Micro-LED 光机", "微型光引擎"], ["镜腿主板", "柔性主板"]],
    {}),
  p("smart-glasses", "智能音频眼镜", "Audio Glasses", "wear", "glasses", "#1b1e24", "#a3a3a3",
    "开放声场 · 语音助手",
    [["续航", "8 h 通话"], ["重量", "48 g"], ["防护", "IPX4"]],
    [["定向扬声器", "开放式声场"], ["触控镜腿", "电容触控"], ["双麦降噪", "双 MEMS 麦克风"]],
    { aspect: 2 }),
  p("kids-watch", "儿童电话手表", "Kids Watch", "wear", "watch-square", "#22d3ee", "#f97316",
    "4G 视频通话 · 九重定位",
    [["定位", "九重定位"], ["屏幕", '1.6" LCD'], ["电池", "900 mAh"]],
    [["前置摄像头", "200 万像素"], ["SIM 卡座", "Nano-SIM"], ["磁吸充电", "磁吸触点"]],
    { aspect: 0.8, traits: ["screen", "strap", "lens"] }),
  p("dive-watch", "潜水电脑表", "Dive Computer", "wear", "watch-round", "#0f172a", "#22c55e",
    "100 m 防水 · 气体切换",
    [["防水", "100 m"], ["续航", "潜水 30 h"], ["表壳", "不锈钢"]],
    [["压力传感器", "深度传感器"], ["蓝宝石镜面", "2.5 mm 蓝宝石"], ["表带", "长款橡胶带"]],
    { aspect: 0.66, traits: ["screen", "strap"] }),
  p("sleep-band", "睡眠监测带", "Sleep Tracker", "wear", "neckband", "#4b5563", "#818cf8",
    "胸带式 · 呼吸与体位",
    [["续航", "14 天"], ["重量", "18 g"], ["传感", "压电 + 加速度"]],
    [["弹性胸带", "可调弹力带"], ["压电传感器", "呼吸带传感器"], ["扣具", "金属扣具"]],
    { aspect: 2.4 }),

  // ---------------- 计算与外设 ----------------
  p("laptop", "轻薄笔记本", "Ultrabook", "compute", "clamshell", "#b8bfc9", "#1f2937",
    '14 英寸 · 1.2 kg · 18 h 续航',
    [["屏幕", '14" 2.8K OLED'], ["重量", "1.2 kg"], ["续航", "18 h"]],
    [["均热板散热", "超薄 VC"], ["镁铝合金机身", "一体成型"], ["背光键盘", "白色背光"]],
    { traits: ["keys"] }),
  p("gaming-laptop", "游戏本", "Gaming Laptop", "compute", "clamshell", "#1b1f27", "#ef4444",
    '16 英寸 240Hz · 独显直连',
    [["屏幕", '16" 240Hz'], ["整机功耗", "200 W"], ["重量", "2.4 kg"]],
    [["双风扇散热", "四出风口"], ["均热板", "大面积 VC"], ["RGB 键盘", "单键 RGB"]],
    { aspect: 1.5, traits: ["keys", "grill"] }),
  p("tablet-2in1", "二合一平板", "2-in-1 Tablet", "compute", "clamshell", "#c8cdd4", "#0ea5e9",
    "磁吸键盘 · 手写笔",
    [["屏幕", '13" 3:2'], ["形态", "可拆卸"], ["重量", "890 g"]],
    [["磁吸键盘", "Pogo Pin 连接"], ["手写笔", "主动式压感笔"], ["支架铰链", "无级支架"]],
    { traits: ["keys"] }),
  p("mini-pc", "迷你主机", "Mini PC", "compute", "minibox", "#4b5563", "#22d3ee",
    "0.6 L 体积 · 双网口",
    [["体积", "0.6 L"], ["接口", "双 2.5G 网口"], ["功耗", "35 W"]],
    [["涡轮风扇", "涡轮散热"], ["双内存插槽", "SO-DIMM ×2"], ["M.2 硬盘位", "PCIe 4.0"]],
    {}),
  p("desktop", "台式主机", "Desktop PC", "compute", "tower", "#1c1f24", "#7c3aed",
    "ATX 中塔 · 侧透 · 水冷",
    [["机箱", "中塔侧透"], ["电源", "850 W 金牌"], ["散热", "360 水冷"]],
    [["显卡", "三风扇独显"], ["水冷排", "360 mm 冷排"], ["电源仓", "下置电源仓"]],
    { traits: ["grill"] }),
  p("monitor", "27 英寸显示器", "27\" Monitor", "compute", "panel", "#22262c", "#38bdf8",
    "4K 160Hz · HDR600",
    [["尺寸", '27" 4K'], ["刷新率", "160 Hz"], ["接口", "DP 2.1 / HDMI 2.1"]],
    [["背光模组", "Mini-LED 分区背光"], ["升降支架", "人体工学支架"], ["驱动板", "Scaler + 电源"]],
    {}),
  p("keyboard", "机械键盘", "Mechanical Keyboard", "compute", "bar", "#2f3238", "#f59e0b",
    "87 键 · 热插拔 · 三模",
    [["配列", "87 键 TKL"], ["轴体", "线性轴"], ["连接", "三模"]],
    [["轴体与键帽", "PBT 键帽 + 热插拔"], ["定位板", "FR4 定位板"], ["主控板", "三模主控"]],
    { aspect: 3.4, traits: ["keys"] }),
  p("mouse", "无线鼠标", "Wireless Mouse", "compute", "mouse", "#31353c", "#22d3ee",
    "26 000 DPI · 58 g",
    [["传感器", "26 000 DPI"], ["重量", "58 g"], ["续航", "90 h"]],
    [["光学传感器", "旗舰光学引擎"], ["微动开关", "光微动"], ["无线模组", "2.4G + 蓝牙"]],
    {}),
  p("drawing-tablet", "数位板", "Drawing Tablet", "compute", "panel", "#1f232a", "#f472b6",
    "8192 级压感 · 无线连接",
    [["压感", "8192 级"], ["尺寸", '10 × 6 英寸'], ["连接", "无线"]],
    [["压感笔", "无源电磁笔"], ["感应板", "电磁感应层"], ["快捷键", "八键快捷键"]],
    { aspect: 1.6 }),
  p("dock", "扩展坞", "Docking Station", "compute", "minibox", "#4b5563", "#a3e635",
    "12 合 1 · 双 4K 输出",
    [["接口", "12 合 1"], ["输出", "双 4K60"], ["供电", "100 W PD"]],
    [["接口板", "Type-C 母座 ×4"], ["视频转换芯片", "DP Alt Mode"], ["供电模块", "PD 控制器"]],
    { aspect: 2.2 }),

  // ---------------- 影像设备 ----------------
  p("mirrorless", "微单相机", "Mirrorless Camera", "imaging", "camera", "#22252a", "#e5e7eb",
    "全画幅 · 8K 视频 · 五轴防抖",
    [["传感器", "全画幅 33MP"], ["视频", "8K30"], ["防抖", "五轴 8 档"]],
    [["全画幅传感器", "背照式 CMOS"], ["五轴防抖", "机身防抖组件"], ["电子取景器", "576 万点 OLED"]],
    { traits: ["lens"] }),
  p("dslr", "单反相机", "DSLR Camera", "imaging", "camera", "#1a1c20", "#f59e0b",
    "光学取景 · 长续航",
    [["传感器", "APS-C 24MP"], ["取景", "光学五棱镜"], ["续航", "1200 张"]],
    [["反光板组件", "快速复位反光板"], ["五棱镜", "光学取景光路"], ["卡口", "金属卡口"]],
    { aspect: 1.3, traits: ["lens"] }),
  p("action-cam", "运动相机", "Action Camera", "imaging", "minibox", "#2b2f36", "#ef4444",
    "5.3K · 超强防抖 · 10 m 防水",
    [["视频", "5.3K60"], ["防水", "10 m"], ["重量", "154 g"]],
    [["广角镜头", "155° 超广角"], ["防抖模组", "陀螺仪 + 算法"], ["电池", "1720 mAh"]],
    { aspect: 0.8, traits: ["lens"] }),
  p("360-cam", "全景相机", "360 Camera", "imaging", "minibox", "#3b3f46", "#22d3ee",
    "双鱼眼 · 8K 全景",
    [["视频", "8K30 全景"], ["镜头", "双鱼眼 200°"], ["电池", "1800 mAh"]],
    [["双鱼眼镜头", "对称双摄"], ["拼接芯片", "实时拼接"], ["陀螺仪", "六轴 IMU"]],
    { aspect: 0.75, traits: ["lens"] }),
  p("drone", "航拍无人机", "Camera Drone", "imaging", "drone", "#d1d5db", "#0f172a",
    "折叠机身 · 三轴云台 · 46 分钟",
    [["续航", "46 min"], ["相机", '4/3" CMOS'], ["图传", "20 km"]],
    [["三轴云台", "机械增稳云台"], ["无刷电机", "2312 电机 ×4"], ["图传模块", "O4 图传"]],
    {}),
  p("gimbal-cam", "口袋云台相机", "Pocket Gimbal Camera", "imaging", "gimbal", "#1f2228", "#38bdf8",
    "三轴增稳 · 口袋体积",
    [["传感器", '1" CMOS'], ["防抖", "三轴机械"], ["屏幕", '2" 旋转屏']],
    [["三轴云台", "微型无刷电机"], ["旋转屏", "可旋转触控屏"], ["麦克风", "双麦 + 防风毛"]],
    {}),
  p("compact-cam", "卡片相机", "Compact Camera", "imaging", "camera", "#c7ccd3", "#334155",
    "1 英寸底 · 内置变焦",
    [["传感器", '1" CMOS'], ["镜头", "24-70mm 等效"], ["重量", "299 g"]],
    [["变焦镜组", "沉胴式镜组"], ["弹出式取景器", "OLED 取景器"], ["闪光灯", "内置闪光灯"]],
    { aspect: 1.15, traits: ["lens"] }),
  p("instant-cam", "拍立得相机", "Instant Camera", "imaging", "camera", "#f5f0e6", "#f97316",
    "即拍即得 · 复古机身",
    [["相纸", "instax mini"], ["对焦", "固定焦距"], ["重量", "293 g"]],
    [["出片滚轮", "显影滚轮"], ["闪光灯", "自动闪光"], ["相纸仓", "相纸暗盒"]],
    { aspect: 1.1, traits: ["lens"] }),
  p("projector", "智能投影仪", "Smart Projector", "imaging", "projector", "#2a2d33", "#fbbf24",
    "1080P · 自动梯形 · 激光光源",
    [["亮度", "1200 CVIA"], ["分辨率", "1080P"], ["光源", "三色激光"]],
    [["激光光机", "三色激光模组"], ["投影镜头", "高透玻璃镜头"], ["自动对焦", "TOF + 摄像头"]],
    { traits: ["lens"] }),
  p("security-cam", "家用监控摄像头", "Security Camera", "imaging", "gimbal", "#e8eaed", "#111827",
    "2K 云台 · 双向对讲",
    [["分辨率", "2K"], ["云台", "水平 360°"], ["夜视", "红外 10 m"]],
    [["云台电机", "双云台电机"], ["红外灯板", "红外补光"], ["麦克风", "双麦对讲"]],
    { aspect: 0.8, traits: ["lens"] }),

  // ---------------- 电源配件 ----------------
  p("powerbank", "移动电源", "Power Bank", "power", "minibox", "#2f3238", "#22d3ee",
    "20 000 mAh · 65 W 双向",
    [["容量", "20 000 mAh"], ["输出", "65 W"], ["接口", "2C1A"]],
    [["电芯组", "21700 电芯 ×4"], ["升降压板", "同步升降压"], ["电量显示", "数码显示屏"]],
    { aspect: 1.5 }),
  p("gan-charger", "氮化镓充电器", "GaN Charger", "power", "minibox", "#f4f5f7", "#2563eb",
    "140 W 三口 · 氮化镓",
    [["功率", "140 W"], ["接口", "3C1A"], ["体积", "78 cc"]],
    [["GaN 功率芯片", "氮化镓半桥"], ["平面变压器", "平板变压器"], ["插脚组件", "可折叠插脚"]],
    { aspect: 1.1, traits: ["pins"] }),
  p("wireless-pad", "无线充电板", "Wireless Charging Pad", "power", "puck", "#292c31", "#38bdf8",
    "15 W 磁吸 · 立式风冷",
    [["功率", "15 W"], ["标准", "Qi2"], ["散热", "主动风扇"]],
    [["发射线圈", "铜线线圈"], ["磁吸环", "N52 磁铁环"], ["风扇", "涡轮风扇"]],
    { aspect: 1.15 }),
  p("car-charger", "车载充电器", "Car Charger", "power", "stick", "#3f4249", "#f59e0b",
    "双口 45 W · 数显",
    [["功率", "45 W"], ["接口", "2C"], ["显示", "电压数显"]],
    [["车充弹片", "磷铜弹片"], ["降压芯片", "DC-DC 降压"], ["保险丝", "自恢复保险"]],
    { aspect: 0.3 }),
  p("outdoor-power", "户外电源", "Portable Power Station", "power", "minibox", "#3f4652", "#f59e0b",
    "1 kWh · 1800 W 输出",
    [["容量", "1024 Wh"], ["输出", "1800 W"], ["充电", "700 W 快充"]],
    [["磷酸铁锂电芯", "LFP 电芯组"], ["逆变器", "纯正弦波逆变"], ["BMS", "电池管理系统"]],
    { aspect: 0.95, traits: ["handle"] }),
  p("ups", "UPS 电源", "UPS", "power", "tower", "#22252b", "#22c55e",
    "在线式 · 1500 VA",
    [["容量", "1500 VA"], ["类型", "在线式"], ["备电", "10 min"]],
    [["铅酸电池组", "12 V 电池 ×2"], ["逆变模块", "IGBT 逆变"], ["稳压电路", "AVR 稳压"]],
    { aspect: 0.55 }),
  p("magnetic-bank", "磁吸充电宝", "Magnetic Power Bank", "power", "puck", "#e5e7eb", "#94a3b8",
    "5000 mAh · 磁吸吸附",
    [["容量", "5000 mAh"], ["功率", "15 W"], ["厚度", "12 mm"]],
    [["磁吸环", "环形磁铁"], ["软包电芯", "锂聚合物电芯"], ["温度传感", "NTC 测温"]],
    { aspect: 1.2 }),
  p("desktop-charger", "桌面充电站", "Desktop Charging Station", "power", "minibox", "#26292f", "#38bdf8",
    "4 口 200 W · 桌面立式",
    [["功率", "200 W"], ["接口", "4C2A"], ["显示", "功率屏"]],
    [["多路 DC-DC", "四路独立降压"], ["散热片", "铝挤散热"], ["屏幕模组", "IPS 小屏"]],
    { aspect: 1.1, traits: ["screen"] }),
  p("power-strip", "智能插排", "Smart Power Strip", "power", "bar", "#eceff3", "#0ea5e9",
    "三孔四位 · 分控计量",
    [["孔位", "4 位 + 3 USB"], ["计量", "分路计量"], ["协议", "Wi-Fi"]],
    [["铜排", "一体铜条"], ["继电器", "磁保持继电器"], ["计量芯片", "电量计量"]],
    { aspect: 4.2 }),
  p("battery-module", "储能电池模组", "Battery Module", "power", "tower", "#4b5563", "#22d3ee",
    "5 kWh · 模块化堆叠",
    [["容量", "5 kWh"], ["电芯", "LFP 280 Ah"], ["循环", "6000 次"]],
    [["电芯模组", "16 串 LFP"], ["BMS 主控", "主动均衡"], ["高压连接器", "快插端子"]],
    { aspect: 0.5 }),

  // ---------------- 厨房电器 ----------------
  p("rice-cooker", "电饭煲", "Rice Cooker", "kitchen", "pot", "#f0f1f3", "#94a3b8",
    "IH 加热 · 4 L · 24 h 预约",
    [["容量", "4 L"], ["加热", "IH 电磁"], ["功率", "1200 W"]],
    [["IH 线圈盘", "双层线圈"], ["厚釜内胆", "3 mm 铸铁釜"], ["蒸汽阀", "可拆蒸汽阀"]],
    {}),
  p("air-fryer", "空气炸锅", "Air Fryer", "kitchen", "pot", "#2b2e33", "#f59e0b",
    "5.5 L · 360° 热风",
    [["容量", "5.5 L"], ["功率", "1700 W"], ["温度", "80-200 ℃"]],
    [["热风风扇", "涡轮风扇"], ["发热管", "光波发热管"], ["炸篮", "不粘炸篮"]],
    { aspect: 0.95 }),
  p("microwave", "微波炉", "Microwave Oven", "kitchen", "oven", "#e5e7eb", "#334155",
    "23 L · 变频 · 光波烧烤",
    [["容量", "23 L"], ["功率", "900 W"], ["类型", "变频"]],
    [["磁控管", "变频磁控管"], ["波导", "微波搅拌器"], ["门联锁", "三重联锁开关"]],
    {}),
  p("kettle", "电水壶", "Electric Kettle", "kitchen", "kettle", "#d7dbe0", "#0ea5e9",
    "1.7 L · 316 不锈钢 · 保温",
    [["容量", "1.7 L"], ["功率", "1800 W"], ["材质", "316 不锈钢"]],
    [["发热盘", "无缝内胆发热盘"], ["温控器", "Strix 温控"], ["滤网", "壶嘴滤网"]],
    {}),
  p("coffee-machine", "意式咖啡机", "Espresso Machine", "kitchen", "oven", "#3a3d42", "#d4a373",
    "15 bar · 半自动 · 蒸汽奶泡",
    [["压力", "15 bar"], ["水箱", "1.5 L"], ["功率", "1450 W"]],
    [["水泵", "震动泵"], ["冲煮头", "58 mm 冲煮头"], ["蒸汽棒", "蒸汽奶泡管"]],
    { aspect: 0.95, traits: ["grill"] }),
  p("blender", "破壁机", "High-Speed Blender", "kitchen", "pot", "#2f3238", "#22d3ee",
    "2200 W · 35000 rpm",
    [["功率", "2200 W"], ["转速", "35 000 rpm"], ["容量", "1.75 L"]],
    [["搅拌杯", "Tritan 杯体"], ["刀组", "六叶钝刀"], ["隔音罩", "降噪罩"]],
    { aspect: 0.7 }),
  p("induction-cooktop", "电磁炉", "Induction Cooktop", "kitchen", "panel", "#1b1d21", "#ef4444",
    "2200 W · 超薄 · 触控",
    [["功率", "2200 W"], ["厚度", "28 mm"], ["面板", "黑晶玻璃"]],
    [["线圈盘", "纯铜线圈"], ["IGBT 模块", "功率模块"], ["风扇", "涡轮散热"]],
    { aspect: 1.15 }),
  p("toaster-oven", "电烤箱", "Toaster Oven", "kitchen", "oven", "#c9cdd3", "#f97316",
    "32 L · 上下独立控温",
    [["容量", "32 L"], ["功率", "1600 W"], ["控温", "上下独立"]],
    [["加热管", "不锈钢发热管"], ["温控器", "机械温控"], ["烤盘", "搪瓷烤盘"]],
    {}),
  p("dishwasher", "洗碗机", "Dishwasher", "kitchen", "oven", "#dfe3e8", "#0ea5e9",
    "13 套 · 分层洗 · 热风烘干",
    [["容量", "13 套"], ["水压", "50 kPa"], ["烘干", "热风"]],
    [["喷淋臂", "双喷淋臂"], ["水泵", "变频洗涤泵"], ["软水器", "离子交换树脂"]],
    { aspect: 1.05 }),
  p("range-hood", "抽油烟机", "Range Hood", "kitchen", "bar", "#3c3f45", "#e5e7eb",
    "22 m³/min · 侧吸 · 自清洁",
    [["风量", "22 m³/min"], ["风压", "1000 Pa"], ["噪音", "52 dB"]],
    [["离心风机", "双进风叶轮"], ["油网", "不锈钢滤网"], ["加热自清洁", "电加热除油"]],
    { aspect: 2.6, traits: ["grill"] }),

  // ---------------- 家居环境 ----------------
  p("robot-vac", "扫地机器人", "Robot Vacuum", "home", "robotvac", "#2c3036", "#38bdf8",
    "激光导航 · 自动集尘 · 拖扫一体",
    [["吸力", "8000 Pa"], ["导航", "DTOF 激光"], ["续航", "180 min"]],
    [["激光雷达", "DTOF 模块"], ["滚刷", "防缠绕胶刷"], ["尘盒与水箱", "电控水箱"]],
    {}),
  p("air-purifier", "空气净化器", "Air Purifier", "home", "cylinder", "#e8ebef", "#22c55e",
    "CADR 600 · 除甲醛 · 静音",
    [["CADR", "600 m³/h"], ["滤芯", "H13 HEPA"], ["噪音", "22 dB"]],
    [["复合滤芯", "HEPA + 活性炭"], ["离心风机", "后倾离心风轮"], ["激光粉尘传感", "PM2.5 传感"]],
    { traits: ["grill"] }),
  p("humidifier", "加湿器", "Humidifier", "home", "cylinder", "#f1f3f5", "#38bdf8",
    "无雾蒸发 · 5 L 水箱",
    [["水箱", "5 L"], ["加湿量", "600 mL/h"], ["噪音", "26 dB"]],
    [["蒸发滤芯", "折叠蒸发网"], ["雾化/风轮", "离心风轮"], ["水位传感", "霍尔水位计"]],
    { aspect: 0.9, traits: ["grill"] }),
  p("fan", "落地风扇", "Standing Fan", "home", "fan", "#e6e9ed", "#0ea5e9",
    "直流变频 · 12 档 · 静音",
    [["风量", "1200 m³/h"], ["档位", "12 档"], ["功率", "25 W"]],
    [["扇叶", "七叶 AS 扇叶"], ["直流电机", "BLDC 电机"], ["摇头机构", "同步电机"]],
    {}),
  p("ac-indoor", "空调内机", "Air Conditioner", "home", "bar", "#f2f4f7", "#38bdf8",
    "1.5 匹 · 新一级能效 · 自清洁",
    [["匹数", "1.5 P"], ["能效", "新一级"], ["噪音", "18 dB"]],
    [["贯流风轮", "大口径风轮"], ["蒸发器", "双排铜管"], ["过滤网", "易拆滤网"]],
    { aspect: 3.6, traits: ["grill"] }),
  p("heater", "取暖器", "Space Heater", "home", "bar", "#3b3e44", "#f97316",
    "石墨烯 · 2200 W · 速热",
    [["功率", "2200 W"], ["发热", "石墨烯"], ["适用", "25 m²"]],
    [["发热体", "石墨烯膜"], ["温控", "双温控保护"], ["风机", "贯流风机"]],
    { aspect: 2.2, traits: ["grill"] }),
  p("dehumidifier", "除湿机", "Dehumidifier", "home", "minibox", "#dfe3e8", "#0ea5e9",
    "20 L/天 · 连续排水",
    [["除湿量", "20 L/天"], ["水箱", "4 L"], ["功率", "330 W"]],
    [["压缩机", "转子压缩机"], ["蒸发器", "亲水铝箔"], ["风机", "离心风机"]],
    { aspect: 0.85 }),
  p("smart-lock", "智能门锁", "Smart Lock", "home", "lockbody", "#4b4f56", "#d4af37",
    "3D 人脸 · 指纹 · 密码",
    [["解锁", "人脸 + 指纹 + 密码"], ["锁芯", "C 级锁芯"], ["续航", "8 个月"]],
    [["3D 人脸模组", "结构光模组"], ["指纹头", "半导体指纹"], ["锁体", "全自动锁体"]],
    { traits: ["screen"] }),
  p("smart-bulb", "智能灯泡", "Smart Bulb", "home", "bulb", "#f8f5e6", "#fbbf24",
    "1600 万色 · 语音控制",
    [["功率", "9 W"], ["色温", "2700-6500 K"], ["协议", "Wi-Fi / 蓝牙"]],
    [["LED 灯板", "RGB + 白光灯珠"], ["驱动电源", "恒流驱动"], ["无线模组", "Wi-Fi 模组"]],
    {}),
  p("router", "无线路由器", "Wi-Fi Router", "home", "minibox", "#24272c", "#22d3ee",
    "Wi-Fi 7 · 双频 6 GHz",
    [["速率", "BE7200"], ["频段", "2.4/5/6 GHz"], ["网口", "双 2.5G"]],
    [["射频前端", "FEM 模块 ×4"], ["天线", "外置天线 ×6"], ["主控 SoC", "网络处理器"]],
    { aspect: 1.5, traits: ["antenna"] }),

  // ---------------- 个护健康 ----------------
  p("toothbrush", "电动牙刷", "Electric Toothbrush", "care", "stick", "#e9eef3", "#0ea5e9",
    "声波 62 000 次/分 · 压力感应",
    [["频率", "62 000 次/分"], ["续航", "30 天"], ["防水", "IPX7"]],
    [["声波马达", "磁悬浮马达"], ["刷头", "杜邦刷毛"], ["压力传感器", "压感提醒"]],
    { aspect: 0.22 }),
  p("hair-dryer", "吹风机", "Hair Dryer", "care", "gun", "#f1f3f6", "#f472b6",
    "11 万转 · 负离子 · 恒温",
    [["风速", "22 m/s"], ["功率", "1600 W"], ["重量", "395 g"]],
    [["高速无刷电机", "110 000 rpm"], ["发热丝", "波纹发热丝"], ["负离子发生器", "负离子模块"]],
    { aspect: 1.15 }),
  p("shaver", "电动剃须刀", "Electric Shaver", "care", "handle-body", "#2b2f36", "#22d3ee",
    "三刀头 · 磁吸刀网",
    [["刀头", "三刀头"], ["续航", "60 min"], ["防水", "IPX7"]],
    [["旋转刀头", "三组旋转刀"], ["刀网", "磁吸刀网"], ["线性马达", "线性驱动"]],
    { aspect: 0.55 }),
  p("facial-cleanser", "洁面仪", "Facial Cleanser", "care", "handle-body", "#f7d9e3", "#f472b6",
    "硅胶刷毛 · 声波清洁",
    [["频率", "8000 次/分"], ["材质", "医用硅胶"], ["续航", "300 次"]],
    [["硅胶刷头", "抗菌硅胶"], ["声波马达", "微型马达"], ["充电线圈", "无线充电"]],
    { aspect: 0.5 }),
  p("massage-gun", "筋膜枪", "Massage Gun", "care", "gun", "#26292f", "#ef4444",
    "五档调速 · 静音无刷",
    [["档位", "5 档"], ["冲程", "12 mm"], ["噪音", "45 dB"]],
    [["无刷电机", "高扭矩电机"], ["偏心轮", "曲柄连杆"], ["电池包", "2500 mAh"]],
    { aspect: 1.2 }),
  p("hair-clipper", "理发器", "Hair Clipper", "care", "handle-body", "#33373e", "#f59e0b",
    "陶瓷刀头 · 数显电量",
    [["刀头", "陶瓷 + 钛"], ["续航", "180 min"], ["档位", "5 档"]],
    [["陶瓷刀头", "精密齿刀"], ["定长梳", "限位梳"], ["电机", "直流电机"]],
    { aspect: 0.45 }),
  p("body-scale", "体脂秤", "Body Scale", "care", "puck", "#f4f6f8", "#0ea5e9",
    "八电极 · 24 项数据",
    [["电极", "八电极"], ["精度", "50 g"], ["连接", "Wi-Fi / 蓝牙"]],
    [["称重传感器", "应变式传感器"], ["ITO 电极", "导电膜电极"], ["主控芯片", "称重 SoC"]],
    { aspect: 1.05 }),
  p("bp-monitor", "血压计", "Blood Pressure Monitor", "care", "minibox", "#eef1f4", "#ef4444",
    "上臂式 · 房颤检测",
    [["测量", "上臂式"], ["记忆", "99 组"], ["精度", "±3 mmHg"]],
    [["气泵与气阀", "微型气泵"], ["压力传感器", "硅压阻传感器"], ["袖带", "尼龙袖带"]],
    { aspect: 1.1, traits: ["screen", "cuff"] }),
  p("water-flosser", "冲牙器", "Water Flosser", "care", "handle-body", "#e7eef4", "#38bdf8",
    "脉冲水流 · 可伸缩水箱",
    [["水压", "1200 kPa"], ["水箱", "200 mL"], ["续航", "15 天"]],
    [["柱塞泵", "微型柱塞泵"], ["喷头", "可旋转喷头"], ["伸缩水箱", "硅胶水箱"]],
    { aspect: 0.4 }),
  p("curling-iron", "卷发棒", "Curling Iron", "care", "stick", "#1f2227", "#f472b6",
    "陶瓷涂层 · 恒温 200 ℃",
    [["温度", "120-200 ℃"], ["直径", "32 mm"], ["加热", "PTC"]],
    [["发热管", "PTC 发热"], ["温控", "NTC 控温"], ["旋转尾线", "360° 尾线"]],
    { aspect: 0.24 }),

  // ---------------- 工具与户外 ----------------
  p("drill", "电钻", "Power Drill", "tool", "gun", "#3f4650", "#f59e0b",
    "20 V 无刷 · 60 N·m",
    [["扭矩", "60 N·m"], ["电压", "20 V"], ["夹头", "13 mm"]],
    [["无刷电机", "高功率电机"], ["行星齿轮箱", "两级减速"], ["夹头", "自锁夹头"]],
    { aspect: 1.05 }),
  p("screwdriver", "电动螺丝刀", "Electric Screwdriver", "tool", "gun", "#2f333a", "#22d3ee",
    "3.6 V · 电动手动两用",
    [["扭矩", "5 N·m"], ["电压", "3.6 V"], ["批头", "六角批头"]],
    [["减速齿轮", "行星减速"], ["批头夹", "磁吸夹头"], ["电池", "18650 电芯"]],
    { aspect: 1.5 }),
  p("flashlight", "强光手电", "Flashlight", "tool", "stick", "#26292e", "#fbbf24",
    "2000 流明 · 远射 300 m",
    [["亮度", "2000 lm"], ["射程", "300 m"], ["防护", "IPX8"]],
    [["LED 灯珠", "XHP70 灯珠"], ["光杯", "铝合金反光杯"], ["驱动板", "恒流驱动"]],
    { aspect: 0.18 }),
  p("scooter", "电动滑板车", "Electric Scooter", "tool", "scooter", "#2b2f36", "#22d3ee",
    "500 W · 40 km 续航 · 折叠",
    [["电机", "500 W"], ["续航", "40 km"], ["最高速", "25 km/h"]],
    [["电池包", "36 V 锂电"], ["控制器", "FOC 控制器"], ["折叠机构", "快速折叠"]],
    {}),
  p("hoverboard", "平衡车", "Hoverboard", "tool", "scooter", "#e5e7eb", "#0ea5e9",
    "双轮自平衡 · 10 km 续航",
    [["续航", "10 km"], ["电机", "双 350 W"], ["最大载重", "100 kg"]],
    [["陀螺仪", "双 IMU"], ["轮毂电机", "轮内电机"], ["踏板开关", "光电开关"]],
    { aspect: 1.1, traits: ["wheels"] }),
  p("tire-inflator", "车载充气泵", "Tire Inflator", "tool", "minibox", "#f0b429", "#1f2937",
    "数显预设 · 12 V 供电",
    [["气压", "150 PSI"], ["供电", "12 V"], ["噪音", "78 dB"]],
    [["活塞气缸", "双缸活塞"], ["压力传感", "数字压力表"], ["电机", "直流电机"]],
    { aspect: 1.3 }),
  p("pressure-washer", "高压洗车机", "Pressure Washer", "tool", "minibox", "#2f6db5", "#f59e0b",
    "120 bar · 无线锂电",
    [["压力", "120 bar"], ["流量", "6 L/min"], ["电池", "40 V"]],
    [["柱塞泵", "三柱塞泵"], ["电机", "串激电机"], ["喷枪", "可调喷枪"]],
    { aspect: 1.15, traits: ["handle"] }),
  p("laser-meter", "激光测距仪", "Laser Measure", "tool", "minibox", "#2a2d33", "#22c55e",
    "100 m · ±2 mm",
    [["量程", "100 m"], ["精度", "±2 mm"], ["电池", "AAA ×2"]],
    [["激光模组", "635 nm 激光"], ["光学接收", "雪崩二极管"], ["测距芯片", "TDC 芯片"]],
    { aspect: 0.7, traits: ["screen"] }),
  p("multimeter", "数字万用表", "Multimeter", "tool", "minibox", "#e8b923", "#1f2937",
    "真有效值 · 自动量程",
    [["精度", "0.05%"], ["量程", "自动"], ["显示", "6000 字"]],
    [["万用表芯片", "ADC 芯片"], ["保险丝", "陶瓷保险"], ["表笔座", "镀金插孔"]],
    { aspect: 1.1, traits: ["screen"] }),
  p("soldering-iron", "电烙铁", "Soldering Iron", "tool", "stick", "#33373e", "#ef4444",
    "65 W · 恒温数显",
    [["功率", "65 W"], ["温度", "100-400 ℃"], ["回温", "3 s"]],
    [["发热芯", "陶瓷发热芯"], ["烙铁头", "镀铁烙铁头"], ["控温板", "PID 控温"]],
    { aspect: 0.16, traits: ["screen"] }),
];

function toZooPart(name: string, summary: string, index: number): ZooPart {
  const id = `p${index}`;
  return {
    id,
    name,
    en: name,
    category: categoryOf(name),
    summary,
    params: [["形态", "标准件"], ["材料", "见说明"]] as [string, string][],
  };
}

function buildProduct(raw: RawProduct): ZooProduct {
  const base = BASE_PARTS[raw.archetype];
  const parts: ZooPart[] = [];
  const seen = new Set<string>();
  raw.sig.forEach(([name, summary], i) => {
    if (seen.has(name)) return;
    seen.add(name);
    const part = toZooPart(name, summary, parts.length + i);
    part.params = [["关键规格", summary]];
    parts.push(part);
  });
  base.forEach(([name, summary], i) => {
    if (seen.has(name)) return;
    seen.add(name);
    const part = toZooPart(name, summary, parts.length + i);
    part.params = [["关键规格", summary]];
    parts.push(part);
  });
  return {
    id: raw.id,
    name: raw.name,
    en: raw.en,
    group: raw.group,
    archetype: raw.archetype,
    body: raw.body,
    accent: raw.accent,
    tagline: raw.tagline,
    specs: raw.specs,
    parts,
    aspect: raw.aspect ?? ARCHETYPE_ASPECT[raw.archetype],
    traits: raw.traits ?? [],
    model3d: Boolean(raw.model3d),
  };
}

export const ZOO: ZooProduct[] = RAW.map(buildProduct);
export const ZOO_MAP: Record<string, ZooProduct> = Object.fromEntries(ZOO.map((p) => [p.id, p]));
export const ZOO_IDS: string[] = ZOO.map((p) => p.id);
export const GROUP_META: Record<ZooGroup, { label: string; en: string; color: string }> = Object.fromEntries(
  ZOO_GROUPS.map((g) => [g.id, { label: g.label, en: g.en, color: groupColor(g.id) }]),
) as Record<ZooGroup, { label: string; en: string; color: string }>;

function groupColor(g: ZooGroup): string {
  const map: Record<ZooGroup, string> = {
    mobile: "#38bdf8",
    audio: "#a78bfa",
    wear: "#34d399",
    compute: "#60a5fa",
    imaging: "#fbbf24",
    power: "#f472b6",
    kitchen: "#fb923c",
    home: "#4ade80",
    care: "#22d3ee",
    tool: "#94a3b8",
  };
  return map[g];
}

export function groupOf(productId: string): ZooGroup | null {
  return ZOO_MAP[productId]?.group ?? null;
}

export const ZOO_BY_GROUP = ZOO_GROUPS.map((g) => ({ ...g, products: ZOO.filter((p) => p.group === g.id) }));

/** 有 3D 拆解模型的产品（与 lib/catalog.ts 保持同一 id） */
export const MODEL_3D_IDS = ZOO.filter((p) => p.model3d).map((p) => p.id);

/**
 * 产品库条目 → ProductSpec（供导出层复用）。
 * 非 3D 产品没有空间布局，explode/label 用零向量，导出文件里会说明这一点。
 */
export function zooToProductSpec(id: string): ProductSpec | null {
  const z = ZOO_MAP[id];
  if (!z) return null;
  const parts: PartSpec[] = z.parts.map((p, i) => ({
    id: p.id,
    name: p.name,
    en: p.en,
    category: p.category,
    summary: p.summary,
    params: p.params,
    explode: [Math.cos(i * 1.1) * 2.4, (i - 2) * 1.4, Math.sin(i * 1.1) * 2.4],
    color: i % 2 === 0 ? z.body : z.accent,
    label: [0, 0, 0],
    labelSide: i % 2 === 0 ? "right" : "left",
  }));
  return {
    id: z.id,
    name: z.name,
    en: z.en,
    tagline: z.tagline,
    description: `${z.tagline}。该产品属于「${GROUP_META[z.group].label}」类别，共 ${parts.length} 个可拆部件（产品库条目，暫无 3D 模型，部件信息由形态原型推导）。`,
    camera: { position: [10, 6, 16], target: [0, 0, 0] },
    parts,
  };
}

export const ZOO_STATS = {
  total: ZOO.length,
  groups: ZOO_GROUPS.length,
  withModel3d: MODEL_3D_IDS.length,
  archetypes: new Set(ZOO.map((p) => p.archetype)).size,
  parts: ZOO.reduce((n, p) => n + p.parts.length, 0),
};
