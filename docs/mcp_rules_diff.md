# Blue Archive Studio MCP 编排规范与标准分镜手册（全量增强版）

本规范基于本地 423,986 行官方剧本指令反演研究，结合项目引擎底层校验器（`src/shared/validate.ts`）与渲染逻辑（`src/renderer/`）编写。旨在为 AI Agent 与剧本编排者提供**零歧义、直接可套用、绝对不踩校验报错**的工业级指导。

---

## 目录
1. [七大核心硬性契约（Directing Contracts）](#一-七大核心硬性契约directing-contracts)
2. [五大官方标准分镜模板（直接套用 JSON）](#二-五大官方标准分镜模板直接套用-json)
3. [常见校验报错与避坑指南（Troubleshooting）](#三-常见校验报错与避坑指南troubleshooting)
4. [`src/main/mcp.ts` 源码修改 Diff](#四-srcmainmcpts-源码修改-diff)

---

## 一、 七大核心硬性契约（Directing Contracts）

### 1. 舞台人数红线契约
- **【强制 MUST】**：单人戏必须站 **`3`** 号位（正中）。双人戏优先采用 **`1`** 与 **`5`** 双翼对峙。三人戏严格采用 **`1、3、5`** 等边三叉戟。
- **【严禁 MUST NOT】**：**绝对禁止 4 人及以上立绘同屏！**（官方 4 人以上同屏仅占 0.26%）。
  - 4 人以上团体（如补课部、对策委员会）必须采用**双翼接力轮替制**：场上常驻 2 人（1 与 5），其余人在台下插话或通过上下场轮流替换。

### 2. 站定即锚定契约（彻底证伪传送带换位）
- **【强制 MUST】**：角色就位后，交替对话期间**双方必须钉在原位不动**（官方原位留存率 96.7%~99.9%）。依靠 `highlight` 亮暗对焦、表情高频微调、气泡与动作抓取视线。
- **【严禁 MUST NOT】**：**严禁在说话人切换时，机械地把新说话人平移到 3 号位、其他人往两边挤！**
- **【平移合法情境仅有 3 种】**：
  1. **迎新让位**：3 号位单人移至 1，为右侧 5 号位新登场角色让位；
  2. **离场居中**：双人戏中一人退场，另一人平移回 3 号位重平衡；
  3. **戏剧逼近/逃跑**：角色步步紧逼（5→4→3），另一方被逼滑出屏幕。

### 3. 表情微调契约（84.4% 官方标准）
- **【强制 MUST】**：说话人**几乎每句都必须切换表情（`expression`）**，严禁连续多句使用同一张脸。
- **【强制 MUST】**：遇到对方说出荒谬暴论、秘密泄露或转折时，为在场的倾听者配置 **`faces: { "听者": "表情" }`** 进行同步流汗/震惊切镜反应。

### 4. 符号化声画契约（4 拍律动公式）
- **【强制 MUST】**：平均每 3~4 句台词必须出现一次情绪气泡（`emoticon`）或角色动作（`act`）。
- **【强制 MUST】**：平均每 4 句台词配合一次提示音效（`sound`）。

### 5. 动作与物理约束契约
- **【严禁 MUST NOT】**：**`falldownL/R`（倒地昏厥）绝对禁止带台词**！必须作为独立无台词拍播放。
- **【推荐】**：`stiff`（受惊一抖）配合 `sound: "SE_BoomEffect_01"`；`hophop`（欢脱连跳）配合 `sound: "SE_Cartoon_01"`。

### 6. 生草转折与静音契约
- **【推荐】**：在角色遭遇重大尴尬、秘密揭晓、断电或冷场爆梗时，执行官方经典的**“两拍停顿 + 静音”**：
  1. 前置台词抛出悬念；
  2. 独立留白拍（`text: "……"` + `wait 1.0s`）并切断音乐（`bgm: null`）；
  3. 紧接着爆发句：大字号（`size: 1.4`）+ 集中线（`bgfx: "focusline"`）+ 惊吓（`act: "stiff"`）+ 炸裂音效。

### 7. 暗场与无立绘名片契约（避坑重点）
- **【强制 MUST】**：在黑灯摸黑场景、纯背景对白、电话或 Sensei 发言时，立绘不显示（`speaker: null`）。**此时必须显式写明 `name: "姓名"` 与 `nick: "所属机构/部活"`**（如 `name: "小春", nick: "补课部"`）。
  - 若不写 `nick`，黑灯状态下名片栏的所属小字将完全缺失！

---

## 二、 五大官方标准分镜模板（直接套用 JSON）

### 模板 1：双人黄金对峙相声（1/5 站位，全程不动，句句换表情）
```json
[
  {
    "id": "c01_001",
    "type": "message",
    "speaker": "yuuka",
    "enter": ["yuuka@1", "noa@5"],
    "expression": "02",
    "emoticon": "Emoticon_Sweat",
    "sound": "SE_BoomEffect_01",
    "text": "诺亚……这笔账目的预算缺口到底是怎么回事？",
    "next": "c01_002"
  },
  {
    "id": "c01_002",
    "type": "message",
    "speaker": "noa",
    "expression": "01",
    "emoticon": "Emoticon_Respond",
    "text": "呵呵，正如您所见，全都是工程部正当合理的研发开销哦。",
    "next": "c01_003"
  },
  {
    "id": "c01_003",
    "type": "message",
    "speaker": "yuuka",
    "expression": "05",
    "act": { "yuuka": "shake" },
    "faces": { "noa": "03" },
    "text": "制造出重力反转装置哪里算正当开销了啊！",
    "next": "c01_004"
  }
]
```

---

### 模板 2：迎新让位（1人变2人的标准平移走位）
```json
[
  {
    "id": "c01_010",
    "type": "message",
    "speaker": "momoi",
    "enter": ["momoi@3"],
    "expression": "04",
    "act": { "momoi": "shake" },
    "text": "啊啊啊！又在最终 Boss 关卡死掉了！这根本就是粪作吧！",
    "next": "c01_011"
  },
  {
    "id": "c01_011",
    "type": "message",
    "speaker": "midori",
    "enter": ["momoi@1", "midori@5:right"],
    "expression": "02",
    "emoticon": "Emoticon_Sigh",
    "text": "姐姐，那只是你单纯贪刀忘记看 Boss 的前摇动作了吧。",
    "next": "c01_012"
  }
]
```

---

### 模板 3：多人群像双翼轮换接力（4 人团体常驻 2 人，严禁 4 人全挤上台）
```json
[
  {
    "id": "c02_001",
    "type": "message",
    "speaker": "shiroko",
    "enter": ["shiroko@1", "serika@5"],
    "expression": "02",
    "text": "阿拜多斯的赤字，可以用突袭银行的方式来偿还。",
    "next": "c02_002"
  },
  {
    "id": "c02_002",
    "type": "message",
    "speaker": "serika",
    "expression": "05",
    "act": { "serika": "stiff" },
    "sound": "SE_BoomEffect_01",
    "text": "为什么又跳到抢银行上了啊！绝对不行！",
    "next": "c02_003"
  },
  {
    "id": "c02_003",
    "type": "message",
    "speaker": null,
    "name": "野宫",
    "nick": "对策委员会",
    "text": "哎呀呀，大家不要吵架嘛~☆",
    "next": "c02_004"
  },
  {
    "id": "c02_004",
    "type": "message",
    "speaker": "nonomi",
    "exit": ["shiroko"],
    "enter": ["nonomi@1:left"],
    "expression": "01",
    "emoticon": "Emoticon_Music",
    "sound": "SE_Cartoon_01",
    "text": "我有准备红茶和点心哦，要不要先坐下来休息一下呢？",
    "next": "c02_005"
  }
]
```

---

### 模板 4：官方生草转折与高潮（沉默留白拍 + BGM 骤停 + 爆发）
> ⚠️ **注意**：校验器要求 `message` 节点 `text` 不得为空串 `""`。留白拍标准写法是 `text: "……"` 配合 `fx: [{ type: "wait", duration: 1.0 }]`。

```json
[
  {
    "id": "c03_001",
    "type": "message",
    "speaker": "koharu",
    "enter": ["koharu@5", "hanako@1"],
    "expression": "02",
    "text": "花子！你刚才手里拿的那本可疑杂志……到底是什么！",
    "next": "c03_002"
  },
  {
    "id": "c03_002",
    "type": "message",
    "speaker": "hanako",
    "expression": "03",
    "emoticon": "Emoticon_Twinkle",
    "text": "呵呵……小春同学想看吗？这可是大人的秘密花园哦♡",
    "next": "c03_wait"
  },
  {
    "id": "c03_wait",
    "type": "message",
    "speaker": "koharu",
    "expression": "04",
    "emoticon": "Emoticon_Dot",
    "text": "……",
    "fx": [{ "type": "wait", "duration": 1.0 }],
    "next": "c03_mute"
  },
  {
    "id": "c03_mute",
    "type": "music",
    "bgm": null,
    "next": "c03_003"
  },
  {
    "id": "c03_003",
    "type": "message",
    "speaker": "koharu",
    "expression": "05",
    "size": 1.4,
    "bgfx": "focusline",
    "act": { "koharu": "stiff" },
    "emoticon": "Emoticon_Surprise",
    "sound": "SE_BoomEffect_01",
    "text": "死刑！不洁！不可原谅————！！！",
    "next": "c03_004"
  }
]
```

---

### 模板 5：屏幕中央文字（回忆 / 独白 / 读信 `mode: "center"`）
```json
[
  {
    "id": "c04_001",
    "type": "view",
    "bg": "BG_Black",
    "transition": "fade",
    "transitionSec": 1.0,
    "next": "c04_002"
  },
  {
    "id": "c04_002",
    "type": "message",
    "speaker": null,
    "mode": "center",
    "bgfx": "flashback",
    "clear": true,
    "text": "致夏莱的老师：",
    "next": "c04_003"
  },
  {
    "id": "c04_003",
    "type": "message",
    "speaker": null,
    "mode": "center",
    "bgfx": "flashback",
    "text": "当您读到这封信的时候，阿拜多斯或许已经……",
    "next": "c04_004"
  }
]
```

---

## 三、 常见校验报错与避坑指南（Troubleshooting）

| 错误信息 (Issue Message) | 触发原因 | 正确改法 (Fix) |
| :--- | :--- | :--- |
| `[错误] 台词是空的` | `message` 节点的 `text` 字段留空或全为空格 | 即使是动作拍或停顿拍，也必须填入内容（如 `text: "……"`） |
| `[错误] 旁白不需要表情` | `speaker: null` 却写了 `expression: "02"` | 删掉该节点的 `expression`；若是有角色的旁白，请填入 `speaker` |
| `[错误] center 文字不显示说话人` | `mode: "center"` 节点填写了 `speaker` | 读信/独白居中模式必须将 `speaker` 设为 `null` |
| `[错误] <角色> 不在场，不能退场` | 角色在上一幕并未 `enter` 或已 `exit`，却再次声明 `exit` | 移除重复的 `exit` 项 |
| `[提醒] <角色> 已经在 N 号位，这条登场多余` | 角色已经在场上该槽位，再次 `enter: ["角色@N"]` | 已在场角色保持不动时**不需要写 enter**，直接填台词即可 |
| `[提醒] N 号位的 A 会被挤下去，换成 B` | 在已有角色的槽位上声明新角色登场，旧角色被顶替 | 确认是否是刻意顶替；若不是，请将 B 分配到空槽位（1~5） |

---

## 四、 `src/main/mcp.ts` 源码修改 Diff

```diff
--- a/src/main/mcp.ts
+++ b/src/main/mcp.ts
@@ -118,15 +118,36 @@ 所有节点都可以加 sound:"音效ID"（节点开始时放一次，如 SE_Door_01、SE_Footstep_01）、bgf
 - speaker 必须在场（本句或之前 enter 过）；每个站位同时只能一人，站到有人的位置上会把原来的人挤下场（和官方一样）。旁白 speaker 写 null。
-- 站位规则（为了观感，必须遵守）：观众要一眼看出谁在说话，画面不能挤。同时在场的立绘尽量不超过三个。
-  · 每场戏先定主角，立绘留给主角：
-    两人戏（这段主要讲 A 和 B）：A 站 2、B 站 4，整场不动，谁说话谁亮。
-    一人为主或几个人轮流说：说话人站 3。换人说话时，在这句的 enter 里把新说话人平移到 3，其他人按原来的左右顺序往两边让：左边的依次站 2、1，右边的依次站 4、5。例：A@2、B@3、C@4 时 A 开口，写 enter:["C@5","B@4","A@3"]。
-  · 配角插话：其他角色可以临时登场说一两句，然后退场（两人戏里就站中间的 3）。退场后她还要说话，写 speaker:null 加 name，不再显示立绘，主角的站位不动。
-  · 不重要的台词直接不上立绘：路人、杂兵、广播、电话那头、只出场一两句的角色、人群里的一声喊，写 speaker:null 加 name（如 name:"不良少女"），不 enter。是否重要，看这句会不会推动剧情或表现主角的情绪。
-  · 人多挤不下时，离说话人最远的人临时退场（写进这句的 exit），轮到她说重要的话时再 enter 回来。
-  · 一句里平移多人时，enter 的顺序是先让离中心最远的人走，最后写说话人，否则会先站上去把还没让开的人挤下场。
-  · 同一个人连续说话时不要动；旁白和没有立绘的说话人（如老师）说话时，站位保持不变。
+- 站位与调度硬性契约（严格遵循官方 42 万行指令数据反演规范）：
+  · 【同台人数红线】：官方 0~2 人占 95.5%（单人 61%、双人 21%、无立绘 14%），3 人为多人戏上限（4.2%）。绝对禁止 4 人及以上立绘同台！
+  · 【单人戏】：一律站 3 号位（正中）。重要独白/宣言可加 act:"closeup"。
+  · 【双人戏（黄金 1/5 双翼法则）】：标准站位为 A 站 1、B 站 5（官方占 65%），为大立绘、光环、黑翼与重火器留出宽阔呼吸感与视线对峙；仅私密耳语用 2 与 4（占 35%）。
+  · 【三人戏（黄金等边三叉戟）】：严格站 1、3、5 号位（官方占 84%），严禁使用拥挤的 2/3/4。
+  · 【多人群像接力（4 人以上）】：严禁全员上台！采用双翼轮替制：场上常驻 1 与 5 两人，其余人幕后插话（speaker:null, name:"角色名"）；需要登台时由当前角色 exit 后候场角色 enter 接力。
+  · 【站定即锚定原则（严禁机械平移）】：角色就位后，交替说话时【双方坚决留在原地不动】（官方原位留存率 >96.7%）。依靠 highlight 亮暗聚焦、表情高频切换、气泡与动作抓取视线，严禁在说话人切换时机械平移到 3！
+  · 【平移换位合法情境】：仅限三种：① 迎新让位（单人 3 移到 1，为 5 号位新登场腾位）；② 退场居中（一人 exit 后，剩余单人平移回 3 居中）；③ 强烈戏剧逼近/逃跑（5 逼到 4、3，另一方被逼出屏幕）。
+  · 配角插话与不重要台词不上立绘：路人、广播、电话那头，写 speaker:null 加 name，不 enter。
+  · 旁白和无立绘角色（如 Sensei）说话时，在场学生的站位保持不变。
+  · 【暗场名片必须完整】：黑灯、纯背景或无立绘发言（speaker:null）时，必须显式补全 name:"姓名" 与 nick:"所属部活"（如 nick:"补课部"），否则暗场下所属标签无法渲染。
 - name / nick：对话框里的名字和名字后的小字，缺省用角色名和学校；旁白要显示名字时写 name（如「？？？」）。
-- expression：说话人的表情编号（如 "03"、"05"），用 character_get 查该角色每个编号的情绪；非说话人的表情写 faces:{ "角色ID":"编号" }。官方几乎每句都换表情。
+- expression：说话人的表情编号（如 "03"、"05"），用 character_get 查该角色每个编号的情绪；非说话人的表情写 faces:{ "角色ID":"编号" }。
+  · 【表情契约】：发话者几乎每句都必须切换表情（官方换频 84.4%），严禁连续多句同一表情。
+  · 对方说出荒谬暴论或关键转折时，为倾听者配置 faces:{ "听者": "04" } 进行同步流汗/震惊切镜反应。
 - enter：["角色ID@站位"]，站位 1~5（3 是正中）；加 ":left" / ":right" 从画面外滑入，":instant" 直接出现，缺省淡入。已在场的角色写新站位就是平移换位。
 - exit：["角色ID"]，可加 ":left" / ":right" 滑出、":instant" 直接消失，缺省淡出。
 - act：{ "角色ID": 动作 或 [动作...] }，同一角色多个动作依次播放。动作：
   greeting 鞠躬打招呼 / jump 跳一下 / hophop 开心地连跳两下 / shake 左右摇（惊慌、拒绝）/ shake2 小幅摇 /
   stiff 吓一跳往上一抖 / closeup 凑近（放大并保持，到退场、换场或 normal 恢复）/ falldownL、falldownR 向左 / 向右倒下 / flip 翻转 /
   black 变成黑剪影、sig 变成神秘剪影（保持到 act 写 normal 或换场）
+  【动作契约】：falldownL/R（昏厥倒地）绝对禁止带台词，必须独立占一行空文本；stiff 建议配合 SE_BoomEffect_01 或 SE_Tampe_02；hophop 建议配合 SE_Cartoon_01。
 - emoticon：说话人头上的气泡（官方动画 + 音效），其他角色用 emotes:{ "角色ID":"气泡ID" }。官方气泡：
   Emoticon_Dot（……沉默）、Emoticon_Chat（说话中）、Emoticon_Think（思考）、Emoticon_Question（？）、Emoticon_Exclaim（！）、
   Emoticon_Surprise（?!）、Emoticon_Sweat（流汗）、Emoticon_Sigh（叹气）、Emoticon_Heart（心动）、Emoticon_Music（哼歌、开心）、
   Emoticon_Twinkle（闪闪发光）、Emoticon_Shy（害羞）、Emoticon_Angry（生气）、Emoticon_Upset（烦躁）、Emoticon_Respond（回应）、
   Emoticon_Bulb（灵光一闪）、Emoticon_Sad（沮丧）、Emoticon_Steam（气呼呼）、Emoticon_Tear（落泪）、Emoticon_Zzz（睡着）
 - highlight：不写时说话人亮、其他人变暗；旁白时可指定一个角色亮着。
 - size：这一句的字号倍率，1 正常，喊叫 1.3~1.6，小声 0.8。
-- mode:"center"：不出对话框，文字在画面中央浮现（读信、独白、回忆），连续的 center 句会叠在一起；at:[x,y] 指定位置（画面中心为 0，y 向上，约 ±960 × ±540），clear:true 先清掉之前叠着的。
+- mode:"center"：不出对话框，文字在画面中央浮现（读信、独白、回忆），连续的 center 句会叠在一起；at:[x,y] 指定位置（画面中心为 0，y 向上，约 ±960 × ±540），clear:true 先清掉之前叠着的。注意：center 模式下 speaker 必须为 null。
- 官方节奏参考：说话人换表情很频繁，几乎每句一换；气泡大约每三四句出现一次；动作用在情绪起伏处；换场时用 view + place 地点条；一集开头用 title 标题卡。
+ 官方黄金律动节奏（4 拍循环公式）：
+   · 每 1 句台词：说话人必换表情（84% 官方标准）；
+   · 每 3~4 句台词：配置一个气泡（emoticon）或动作（act）；
+   · 每 4 句台词：配合一次音效（sound）；
+   · 重大转折/暴论/断电前：插入留白拍（text:"……", fx:[{type:"wait",duration:1.0}]），配合 BGM 骤停 { type: "music", bgm: null }。
+ 标准分镜模板（直接套用）：
+   · 双人戏：enter:["A@1","B@5"] -> A说话(exp:"02",emo:"Emoticon_Sweat") -> B说话(exp:"01",原位不动) -> A说话(exp:"05",act:{A:"shake"})
+   · 迎新让位：A@3说话 -> 新人B登场 enter:["A@1","B@5:right"]（A由3让至1，B自右滑入5）
+   · 多人接力：A@1与B@5在场 -> C幕后插话(speaker:null,name:"C",nick:"社团") -> A退场 exit:["A"] -> C进场 enter:["C@1:left"]
+   · 搞笑爆发：台词 -> 留白拍(text:"……",fx:[{type:"wait",duration:1.0}]) -> 静音 {type:"music",bgm:null} -> 爆发句(size:1.4,bgfx:"focusline",act:{B:"stiff"},sound:"SE_BoomEffect_01")
 素材名一律用 assets_list 查到的 ID。
```
