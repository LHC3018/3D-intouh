export type Category = "exterior" | "core" | "power" | "support";
export type LabelSide = "left" | "right" | "top" | "bottom";
export type Vec3 = [number, number, number];

export const CATEGORY_ORDER: Category[] = ["exterior", "core", "power", "support"];

export const CATEGORY_META: Record<Category, { label: string; color: string; desc: string }> = {
  exterior: { label: "外观结构", color: "#38bdf8", desc: "外壳、屏幕、中框等可见结构" },
  core: { label: "核心计算", color: "#a78bfa", desc: "SoC、主板、存储与通信" },
  power: { label: "电源储能", color: "#34d399", desc: "电池、线圈与供电链路" },
  support: { label: "功能模组", color: "#fbbf24", desc: "影像、声学、触感与散热" },
};

export interface PartSpec {
  id: string;
  name: string;
  en: string;
  category: Category;
  summary: string;
  params: [string, string][];
  /** 拆解位移向量（模型局部坐标，单位约等于 cm） */
  explode: Vec3;
  color: string;
  label: Vec3;
  labelSide: LabelSide;
}

export interface ProductSpec {
  id: string;
  name: string;
  en: string;
  tagline: string;
  description: string;
  camera: { position: Vec3; target: Vec3 };
  parts: PartSpec[];
}

const C = {
  exterior: "#38bdf8",
  core: "#a78bfa",
  power: "#34d399",
  support: "#fbbf24",
};

const phone: ProductSpec = {
  id: "phone",
  name: "旗舰智能手机",
  en: "Flagship Smartphone",
  tagline: "钛合金一体中框 · 三摄模组 · 100W 快充",
  description:
    "以直板旗舰手机为原型，按真实堆叠顺序由前至后分为屏幕、前置模组、SoC、主板、均热板、充电线圈、电池、底部模组、后置摄像与玻璃后盖共 13 个部件。",
  camera: { position: [12, 6, 20], target: [0, 0, 0] },
  parts: [
    {
      id: "screen",
      name: "超视网膜显示屏",
      en: "Super Retina Display",
      category: "exterior",
      summary: "LTPO OLED 柔性屏总成，负责全部视觉输出，并集成触控层与屏下指纹。",
      params: [
        ["尺寸", "6.9 英寸"],
        ["分辨率", "3200 × 1440 (515 ppi)"],
        ["峰值亮度", "4000 nit"],
        ["刷新率", "1–120 Hz LTPO"],
        ["基材", "柔性 OLED"],
      ],
      explode: [0, 0, 5.4],
      color: C.exterior,
      label: [3.5, 5.2, 0.1],
      labelSide: "right",
    },
    {
      id: "front_camera",
      name: "前置摄像模组",
      en: "Front Camera Module",
      category: "support",
      summary: "屏下开孔的前置摄像头，通过柔性排线连接主板。",
      params: [
        ["像素", "2400 万"],
        ["光圈", "f/1.9"],
        ["视场角", "90°"],
        ["对焦", "自动对焦"],
      ],
      explode: [0, 0, 3.6],
      color: C.support,
      label: [-0.6, 0.25, 0],
      labelSide: "left",
    },
    {
      id: "soc",
      name: "系统级芯片 SoC",
      en: "System on Chip",
      category: "core",
      summary: "整机运算核心，集成 CPU / GPU / NPU 与影像 ISP。",
      params: [
        ["制程", "3 nm"],
        ["CPU", "6 核 (2 性能 + 4 能效)"],
        ["GPU", "6 核"],
        ["NPU", "35 TOPS"],
        ["晶体管", "约 200 亿"],
      ],
      explode: [0, 0, 2.7],
      color: C.core,
      label: [0.9, 0.45, 0],
      labelSide: "right",
    },
    {
      id: "mainboard",
      name: "主板",
      en: "Logic Board",
      category: "core",
      summary: "10 层 HDI 高密度主板，承载 SoC、存储、射频与电源管理。",
      params: [
        ["层数", "10 层 HDI"],
        ["面积", "约 40 cm²"],
        ["存储", "LPDDR5X 12 GB + UFS 4.0 512 GB"],
        ["连接", "Wi-Fi 7 / BT 5.4 / 5G"],
      ],
      explode: [0, 0, 1.7],
      color: C.core,
      label: [2.9, 2.2, 0],
      labelSide: "right",
    },
    {
      id: "cooling",
      name: "VC 均热板",
      en: "Vapor Chamber",
      category: "support",
      summary: "纯铜密闭腔体，利用相变将 SoC 与射频热量快速铺开至中框。",
      params: [
        ["材质", "纯铜 + 去离子水"],
        ["面积", "约 32 cm²"],
        ["厚度", "0.6 mm"],
        ["热阻", "< 0.1 K·cm²/W"],
      ],
      explode: [0, 0, 0.75],
      color: C.support,
      label: [2.7, 3.2, 0],
      labelSide: "right",
    },
    {
      id: "coil",
      name: "无线充电线圈",
      en: "Wireless Charging Coil",
      category: "power",
      summary: "利兹线绕制发射接收线圈，配合铁氧体隔磁片实现无线充电。",
      params: [
        ["线径", "0.08 mm × 12 股利兹线"],
        ["圈数", "14 圈"],
        ["功率", "15 W Qi2 / 25 W 私有"],
        ["频率", "110–205 kHz"],
      ],
      explode: [0, 0, 0.1],
      color: C.power,
      label: [2.75, -1.2, 0],
      labelSide: "right",
    },
    {
      id: "battery",
      name: "锂离子电池",
      en: "Li-ion Battery",
      category: "power",
      summary: "高能量密度双电芯电池，支持 100W 有线与 50W 无线快充。",
      params: [
        ["容量", "4800 mAh"],
        ["能量", "18.5 Wh"],
        ["电压", "3.85 V"],
        ["充电", "100 W 有线 / 50 W 无线"],
        ["能量密度", "780 Wh/L"],
      ],
      explode: [0, 0, -1.1],
      color: C.power,
      label: [-2.7, -4.2, 0],
      labelSide: "left",
    },
    {
      id: "speaker",
      name: "立体声扬声器",
      en: "Speaker",
      category: "support",
      summary: "底部双磁路扬声器，与听筒组成立体声场。",
      params: [
        ["类型", "双磁路动圈"],
        ["阻抗", "8 Ω"],
        ["额定功率", "2 W"],
        ["频响", "120 Hz–20 kHz"],
      ],
      explode: [0, 0, -2.3],
      color: C.support,
      label: [0.9, 0.1, 0],
      labelSide: "right",
    },
    {
      id: "haptic",
      name: "X 轴线性马达",
      en: "Haptic Engine",
      category: "support",
      summary: "横向线性谐振马达，提供精准触感反馈。",
      params: [
        ["类型", "X 轴线性"],
        ["振动量", "1.3 Grms"],
        ["响应时间", "< 8 ms"],
        ["驱动", "宽频触感芯片"],
      ],
      explode: [0, 0, -2.3],
      color: C.support,
      label: [-0.9, 0.1, 0],
      labelSide: "left",
    },
    {
      id: "usb",
      name: "充电 / 麦克风副板",
      en: "Charging Sub-board",
      category: "core",
      summary: "底部副板，集成 USB-C 接口、麦克风与电池连接器。",
      params: [
        ["接口", "USB-C (USB 3.2)"],
        ["麦克风", "2 颗"],
        ["防护", "IP68 密封"],
      ],
      explode: [0, 0, -2.3],
      color: C.core,
      label: [0, -0.75, 0],
      labelSide: "bottom",
    },
    {
      id: "rear_camera",
      name: "后置摄像模组",
      en: "Rear Camera Module",
      category: "support",
      summary: "三摄潜望模组，金属底座集成光学防抖与激光对焦。",
      params: [
        ["主摄", "5000 万 1/1.3″ f/1.6 OIS"],
        ["超广角", "4800 万 f/2.2"],
        ["潜望长焦", "1200 万 5× f/2.8"],
        ["视频", "8K30 / 4K120"],
      ],
      explode: [0, 0, -3.3],
      color: C.support,
      label: [-2.1, 0.2, 0],
      labelSide: "left",
    },
    {
      id: "back_cover",
      name: "玻璃后盖",
      en: "Glass Back Cover",
      category: "exterior",
      summary: "AG 磨砂玻璃后盖，内置无线充电接收标记与 NFC 天线。",
      params: [
        ["材质", "康宁玻璃 + 微晶陶瓷"],
        ["工艺", "AG 磨砂 / 光学镀膜"],
        ["厚度", "0.8 mm"],
        ["颜色", "深海蓝"],
      ],
      explode: [0, 0, -4.5],
      color: C.exterior,
      label: [3.5, -6, 0],
      labelSide: "right",
    },
    {
      id: "frame",
      name: "钛合金中框",
      en: "Titanium Frame",
      category: "exterior",
      summary: "一体切削钛合金中框，承担结构强度、散热路径与天线走线。",
      params: [
        ["材质", "Grade 5 钛合金"],
        ["厚度", "0.78 mm"],
        ["工艺", "CNC 一体切削 + PVD"],
        ["天线", "6 组 sub-6GHz"],
      ],
      explode: [0, 0, 0],
      color: C.exterior,
      label: [3.6, -3.3, 0],
      labelSide: "right",
    },
  ],
};

const earbuds: ProductSpec = {
  id: "earbuds",
  name: "真无线降噪耳机",
  en: "TWS Noise-Cancelling Earbuds",
  tagline: "充电仓 + 双耳机 · 11mm 动圈 · 主动降噪",
  description:
    "由充电仓（上盖、外壳、电池、主板、线圈）与左右耳机（腔体、驱动单元、扣式电池）共 10 个部件组成，拆解时耳机上浮、仓内部件横向展开。",
  camera: { position: [9, 6, 15], target: [0, 1.5, 0] },
  parts: [
    { id: "case_lid", name: "充电仓上盖", en: "Case Lid", category: "exterior", summary: "磁吸开合上盖，内置铰链转轴与霍尔传感器磁铁。", params: [["材质", "PC + ABS"], ["重量", "约 8 g"], ["铰链", "金属转轴"], ["开合", "磁吸"]], explode: [0, 5.2, 0], color: C.exterior, label: [2.4, 0.4, 0], labelSide: "right" },
    { id: "case_body", name: "充电仓外壳", en: "Case Body", category: "exterior", summary: "承载耳机与仓内部件的主体外壳，底部集成 USB-C 接口。", params: [["尺寸", "60 × 50 × 25 mm"], ["材质", "PC + ABS"], ["重量", "约 38 g"], ["防护", "IPX4"]], explode: [0, 0, 0], color: C.exterior, label: [2.6, -0.8, 0], labelSide: "right" },
    { id: "case_battery", name: "仓内锂聚合物电池", en: "Case Battery", category: "power", summary: "为耳机补电的仓内电池，支持 USB-C 与 Qi 无线输入。", params: [["容量", "520 mAh"], ["类型", "锂聚合物"], ["电压", "3.82 V"], ["续航", "额外 24 小时"]], explode: [-2.8, 0.9, 0], color: C.power, label: [-1.6, 0.3, 0], labelSide: "left" },
    { id: "case_board", name: "充电仓主板", en: "Case Mainboard", category: "core", summary: "负责充电管理、仓盖检测、LED 指示与耳机通信。", params: [["主控", "充电管理 SoC"], ["接口", "USB-C"], ["无线", "Qi 5 W"], ["指示", "三色 LED"]], explode: [2.8, 0.9, 0], color: C.core, label: [1.3, 0.5, 0], labelSide: "right" },
    { id: "charge_coil", name: "无线充电接收线圈", en: "Rx Coil", category: "power", summary: "仓底利兹线线圈与铁氧体隔磁片。", params: [["线径", "0.1 mm"], ["圈数", "20 圈"], ["功率", "5 W"], ["频率", "110–205 kHz"]], explode: [0, -1.5, 0], color: C.power, label: [1.4, -0.2, 0], labelSide: "right" },
    { id: "bud_left", name: "左耳机", en: "Left Earbud", category: "exterior", summary: "入耳式腔体 + 柄部，集成 ANC 麦克风与触控。", params: [["驱动", "11 mm 动圈"], ["降噪", "ANC 三麦克风"], ["芯片", "蓝牙 5.4 SoC"], ["重量", "5.2 g"], ["续航", "8 小时"]], explode: [-1.6, 3.4, 0], color: C.exterior, label: [-1.1, 0.5, 0], labelSide: "left" },
    { id: "bud_right", name: "右耳机", en: "Right Earbud", category: "exterior", summary: "与左耳机镜像对称，为主耳机（连接主机）。", params: [["驱动", "11 mm 动圈"], ["降噪", "ANC 三麦克风"], ["芯片", "蓝牙 5.4 SoC"], ["重量", "5.2 g"], ["续航", "8 小时"]], explode: [1.6, 3.4, 0], color: C.exterior, label: [1.1, 0.5, 0], labelSide: "right" },
    { id: "drivers", name: "左右驱动单元", en: "Driver Units", category: "support", summary: "11 mm 动圈单元，高磁通磁路 + 钛复合振膜。", params: [["直径", "11 mm"], ["阻抗", "16 Ω"], ["灵敏度", "105 dB"], ["频响", "20 Hz–40 kHz"]], explode: [0, 2.0, 0], color: C.support, label: [0, -0.85, 0], labelSide: "bottom" },
    { id: "bud_batteries", name: "耳机扣式电池", en: "Bud Button Cells", category: "power", summary: "藏于柄部的两颗微型扣式电池。", params: [["容量", "2 × 58 mAh"], ["类型", "锂聚合物扣式"], ["电压", "3.85 V"]], explode: [0, 1.0, 0], color: C.power, label: [1.75, 0, 0], labelSide: "right" },
  ],
};

const watch: ProductSpec = {
  id: "watch",
  name: "智能手表",
  en: "Smart Watch",
  tagline: "不锈钢表壳 · LTPO 屏 · 多传感器阵列",
  description:
    "由表壳、表带、屏幕、数码表冠、SiP、主板、触觉引擎、电池、传感器阵列与背面晶体共 11 个部件组成，沿厚度方向前后展开。",
  camera: { position: [7, 4, 13], target: [0, 0.2, 0] },
  parts: [
    { id: "strap_top", name: "上表带", en: "Upper Strap", category: "exterior", summary: "氟橡胶表带，快拆结构与表壳相连。", params: [["材质", "氟橡胶"], ["宽度", "24 mm"], ["长度", "约 115 mm"]], explode: [0, 2.6, 0], color: C.exterior, label: [1.7, 1.0, 0], labelSide: "right" },
    { id: "strap_bottom", name: "下表带", en: "Lower Strap", category: "exterior", summary: "带钛金属蝴蝶扣的下表带。", params: [["材质", "氟橡胶"], ["长度", "约 95 mm"], ["表扣", "钛金属蝴蝶扣"]], explode: [0, -2.6, 0], color: C.exterior, label: [1.7, -1.0, 0], labelSide: "right" },
    { id: "screen", name: "柔性 OLED 屏", en: "Always-On Display", category: "exterior", summary: "常亮 LTPO 触控屏，支持息屏显示与压感。", params: [["尺寸", "1.9 英寸"], ["分辨率", "484 × 396"], ["亮度", "2000 nit"], ["刷新", "1–120 Hz LTPO"]], explode: [0, 0, 3.2], color: C.exterior, label: [2.1, 1.8, 0], labelSide: "right" },
    { id: "case", name: "不锈钢表壳", en: "Watch Case", category: "exterior", summary: "904L 不锈钢一体表壳，背面集成传感器开窗。", params: [["材质", "904L 不锈钢"], ["尺寸", "44 × 48 × 14 mm"], ["重量", "约 52 g"], ["防护", "5 ATM + IP6X"]], explode: [0, 0, 0], color: C.exterior, label: [2.4, -1.6, 0], labelSide: "right" },
    { id: "crown", name: "数码表冠", en: "Digital Crown", category: "support", summary: "光学编码表冠与侧边按键。", params: [["功能", "旋转缩放 / 按压确认"], ["传感", "光学编码器"], ["防护", "IP6X"]], explode: [1.8, 0, 0], color: C.support, label: [0.7, 0.6, 0], labelSide: "right" },
    { id: "chip", name: "封装系统 SiP", en: "System in Package", category: "core", summary: "双核 SoP 封装，集成 NPU、存储与电源管理。", params: [["制程", "4 nm"], ["CPU", "双核 64 位"], ["NPU", "16 核神经引擎"], ["存储", "64 GB"]], explode: [0, 0, 2.2], color: C.core, label: [0.95, 0.5, 0], labelSide: "right" },
    { id: "board", name: "主板", en: "Mainboard", category: "core", summary: "8 层主板，承载无线连接与传感器 hub。", params: [["集成", "Wi-Fi 6E / BT 5.3 / UWB / LTE"], ["层数", "8 层"]], explode: [0, 0, 1.3], color: C.core, label: [-1.9, 0.6, 0], labelSide: "left" },
    { id: "taptic", name: "触觉反馈引擎", en: "Taptic Engine", category: "support", summary: "线性谐振马达，驱动提醒与表冠反馈。", params: [["类型", "线性谐振马达"], ["响应", "< 3 ms"]], explode: [0, 0, 0.6], color: C.support, label: [-1.25, -0.4, 0], labelSide: "left" },
    { id: "battery", name: "锂离子电池", en: "Li-ion Battery", category: "power", summary: "异形锂离子电池，支持无线充电与快充。", params: [["容量", "430 mAh"], ["类型", "锂离子"], ["续航", "18 小时"], ["充电", "无线 12 W / 快充"]], explode: [0, 0, -1.1], color: C.power, label: [1.7, -1.0, 0], labelSide: "right" },
    { id: "sensors", name: "传感器阵列", en: "Sensor Array", category: "support", summary: "背面光电传感器阵列：心率、血氧、体温与 ECG 电极。", params: [["心率", "第四代 PPG"], ["血氧", "SpO₂"], ["体温", "双温度传感"], ["电极", "ECG 电极"]], explode: [0, 0, -2.4], color: C.support, label: [1.6, -0.3, 0], labelSide: "right" },
    { id: "back_crystal", name: "背面陶瓷晶体", en: "Back Crystal", category: "exterior", summary: "氧化锆陶瓷 + 蓝宝石镜片，覆盖传感器开窗。", params: [["材质", "氧化锆陶瓷 + 蓝宝石"]], explode: [0, 0, -3.4], color: C.exterior, label: [-1.3, -0.7, 0], labelSide: "left" },
  ],
};

export const PRODUCTS: ProductSpec[] = [phone, earbuds, watch];
export const PRODUCT_MAP: Record<string, ProductSpec> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const PRODUCT_IDS = PRODUCTS.map((p) => p.id);
export const DEFAULT_PRODUCT = "phone";

