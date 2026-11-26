<div align="center">

<img src="docs/cover.jpg" alt="BA Studio" width="100%">

### 创造新的与你的奇迹。

** BA 二创 剧情工作台**<br>
不用复杂修改 大部分都可以代劳(?) 简单创作味真足
<br>

![Electron](https://img.shields.io/badge/Electron-47848F?style=flat-square&logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React_18-149ECA?style=flat-square&logo=react&logoColor=white)
![PixiJS](https://img.shields.io/badge/PixiJS_8-E72264?style=flat-square)
![Spine](https://img.shields.io/badge/Spine_4.2-FF6F00?style=flat-square)
![MCP](https://img.shields.io/badge/MCP-ready-128AFA?style=flat-square)
![ffmpeg](https://img.shields.io/badge/ffmpeg-007808?style=flat-square&logo=ffmpeg&logoColor=white)

**简体中文** · [English](README.en.md)

</div>

<br>

<p align="center"><img src="docs/screenshot.webp" alt="Blue Archive Studio" width="100%"></p>

## BAStudio是什么

Blue Archive Studio 把一段剧情拆成一串 **演出节点**：画面、音乐、台词。然后在舞台上按官方剧情的样子演出来：

> 立绘会换表情、会跳会摇头，头上会冒官方的动画气泡，镜头会推近，回忆会褪色，换场有标题卡和地点条。

你可以自己在舞台上点着改，也可以把白话剧本交给 AI，让它通过 MCP 编排成整场戏，写完一键逐帧导出视频。

想写的是和学生的聊天，就打开 MomoTalk，一条条发消息、弹回复选项和羁绊剧情卡，旁边就是官方样式的聊天画面。

<table>
<tr>
<td width="33%" valign="top">

### 还原官方演出

Spine 立绘与表情、官方气泡和动作、镜头与色调、19 种背景特效、标题卡和地点条

</td>
<td width="33%" valign="top">

### 在舞台上编辑

直接点对话框改台词，右键角色换表情和动作，拖动换位，全部可以撤销

</td>
<td width="33%" valign="top">

### 和 AI 一起写

内置 MCP 服务，AI 读剧本、挑素材、写节点、截图检查，还能照着你的「想法」改

</td>
</tr>
</table>

## 功能一览

<details open>
<summary><b>还原官方演出</b></summary>
<br>

- Spine 立绘与表情，统一缩放，站位 1～5 号，登场、退场、换位都有滑入和淡入淡出
- 官方动画气泡（关键帧和音效都按官方数据），以及鞠躬、跳、摇头、倒下等官方动作
- 镜头推近和平移、震屏、闪白闪黑、色调（回忆、夜晚）
- 19 种背景特效：光尘、回忆滤镜、集中线、雨雪、樱花、火光、胶片噪点……
- 官方样式的标题卡、地点条、画面中央文字（读信、独白）
- Spine 动态背景
- 官方样式的选项按钮，每个选项走自己的台词，走完回到同一条主线，分支里还能再嵌套选项
- 台词逐字渐显，对话框弹出声、气泡声、每句的音效
- 舞台右上角的 AUTO 和 2X，预览和连续放映都能用

</details>

<details open>
<summary><b>编辑</b></summary>
<br>

- 演出节点按播放顺序排成列表，拖动排序，新建、复制、删除都能撤销（<kbd>⌘</kbd> <kbd>Z</kbd>）；选项的分叉和汇合在列表里一眼就能看到
- 节点列表可以搜台词、角色和节点编号（<kbd>⌘</kbd> <kbd>F</kbd>）
- 在舞台上直接点对话框改台词；写「芹香：……」就换成芹香说
- 在台词里写 `~~给她加一点惊讶的表情然后退场~~`，这句话不会进台词，而是留给 AI 去处理
- AI 的改动先进「审批」，有待确认修改的节点会在列表里高亮，确认后才写进剧本，驳回时可以留一句话；确认或驳回后 5 秒内可以撤销
- 在「审批」里写下任务派给 AI，它读到后提交修改，确认后任务自动完成
- 右键角色：让他说话、换表情（附官方剧情里的情绪说明）、动作、气泡、换位置、退场
- 按住角色左右拖就换位置，拖出画面就退场；站到有人的位置会把原来的人挤下场
- 素材库：背景、角色、BGM、气泡都能用中文搜，常用的排前面，BGM 可试听
- 检查器：说话人不在场、素材缺失、站位冲突、没接回主线的分支……每条都附改法

</details>

<details open>
<summary><b>MomoTalk</b></summary>
<br>

- 顶栏「剧集」左边的 MomoTalk，单独做和学生的聊天，切回剧情时舞台和选中的节点都还在
- 学生、老师、回复选项、羁绊剧情卡四种消息，可以发文字或贴纸，群聊里可以换说话人
- 选好说话人直接打字，回车发送，<kbd>⌘</kbd> <kbd>1</kbd>～<kbd>9</kbd> 切换说话人
- 消息可以拖动排序、搜索（<kbd>⌘</kbd> <kbd>F</kbd>）、复制（<kbd>⌘</kbd> <kbd>D</kbd>）、撤销（<kbd>⌘</kbd> <kbd>Z</kbd>），从任意一条开始换 BGM
- 右边是官方样式的聊天预览，显示到选中的那一条，也可以从头播放打字和音效
- 素材库里的角色、BGM、贴纸可以点一下用上，或者拖到消息上
- 对话脚本（JSON）可以直接改，选中的消息在里面高亮

</details>

<details open>
<summary><b>剧集与导出</b></summary>
<br>

- 剧集列表像选关一样排着所有的集，可以排序、新建，从任意一集开始连续放映
- 逐帧渲染成 **60 fps** 的 mp4，分辨率可选 1080P、2K、2.5K、4K，倍速可选 1X、2X，混好 BGM 和音效，另附 srt 字幕
- 导出时走第一个选项，按钮高亮后进入分支；导出中可以随时取消
- 可以导入官方剧情，选项会还原成真正的选项和分支，直接对照官方的演出写法

</details>

<details open>
<summary><b>设置</b></summary>
<br>

- 顶栏「设置」，或按 <kbd>⌘</kbd> <kbd>,</kbd>
- 外观跟随系统、浅色或深色；按钮音效可以关掉
- 查看、更换、打开资源包和工作区，一键检查素材是否齐全
- 检测 ffmpeg，查看 MCP 地址并复制 Claude Code 接入命令，检查更新

</details>

## 让 AI 一起写（MCP）

软件开着时，会在本机提供一个 MCP 服务：`http://127.0.0.1:7801/mcp`

**Claude Code**

```bash
claude mcp add --transport http --scope user blue-archive-studio http://127.0.0.1:7801/mcp
```

**其他支持 MCP 的客户端**（如 Cursor）

```json
{
  "mcpServers": {
    "blue-archive-studio": { "type": "http", "url": "http://127.0.0.1:7801/mcp" }
  }
}
```

接好以后可以直接对 AI 说：

| 你说 | 它会 |
|---|---|
| 「把剧本编排成演出」 | 读白话剧本，挑背景、BGM、表情和动作，写成一整场戏 |
| 「看看我的想法」 | 读你在台词里写的 `~~ ~~`，照着改，改完清掉 |
| 「做一下审批里的任务」 | 读你派的任务，提交修改等你确认 |
| 「导入官方第 1 话看看它是怎么写的」 | 把官方剧情导进来当参考 |

<details>
<summary><b>全部 MCP 工具</b></summary>
<br>

| 工具 | 用途 |
|---|---|
| `script_get` | 读白话剧本 |
| `assets_list` | 查素材：角色、背景、BGM、气泡、音效（可用中文搜，按常用排序） |
| `character_get` | 看一个角色的全部表情，每个都附情绪和官方台词例句 |
| `episode_get` / `episode_list` / `episode_create` | 读、列出、新建剧集 |
| `nodes_upsert` / `node_update` / `nodes_delete` | 提交写入、修改、删除演出节点的修改请求（含选项节点），确认后才写入 |
| `proposals_get` | 看修改请求的处理结果和驳回原因 |
| `tasks_get` | 读用户派的任务 |
| `episode_validate` | 检查整集，返回问题和改法 |
| `episode_preview` | 截一张某个节点的舞台画面 |
| `comments_get` / `comment_resolve` | 读用户的想法，处理完清掉 |
| `selection_get` | 看用户当前选中的是哪句 |
| `episode_render` / `render_status` | 导出视频并查看进度 |
| `official_search` / `official_import` | 搜索、导入官方剧情（覆盖已有的集时同样要确认） |

</details>

## 素材

> [!IMPORTANT]
> **仓库里不含任何游戏素材**（立绘、背景、音乐、音效、字体）和官方剧情文本，需要自己准备，放进 `assets/ba-assets/`。

<details>
<summary><b>目录结构</b></summary>
<br>

```
assets/ba-assets/
├─ manifest.json          素材清单：characters / backgrounds / bgm / emoticons / sfx / fonts
├─ characters/<id>/       Spine 立绘（.skel / .atlas / .png，Spine 4.2）
├─ backgrounds/           背景图
├─ bgm/  sfx/             音乐、音效
├─ emoticons/             气泡图，以及 MomoTalk 贴纸（ClanChat_Emoji_*_Jp.png）
├─ emoticon-anim/         官方气泡动画数据
├─ motion/                官方角色动作数据
├─ scenario-title/        官方标题卡
├─ spinebg/               Spine 动态背景
├─ momotalk/              MomoTalk 界面切片（ui/）和圆头像（portraits/）
├─ fonts/                 字体（默认用思源柔黑体）
├─ asset-labels.json      背景、BGM 的中文名和常用度（可选）
└─ expression-guide.json  每个表情的情绪和例句（可选）
```

</details>

没有的部分会自动退回简单画法，比如没有气泡动画就用静态图、没有标题卡数据就用简单标题。

## 剧集文件

每一集是 `workspace/<集 ID>/` 下的这几个文件：

| 文件 | 内容 |
|---|---|
| `episode.json` | 演出节点，`start` 指向第一个节点，每个节点用 `next` 接到下一个 |
| `script.md` | 白话剧本 |
| `comments.json` | 对 AI 的想法 |
| `review.json` | AI 的修改请求和派给它的任务 |

MomoTalk 的对话存在 `workspace/_momotalk/<对话 ID>.json`，一段对话一个文件。

<details>
<summary><b>节点示例</b></summary>
<br>

```json
{
  "id": "l1",
  "type": "message",
  "speaker": "shiroko",
  "text": "老师，今天的巡逻结束了。",
  "expression": "01",
  "enter": ["shiroko@2"],
  "next": "l2"
}
```

完整格式见 MCP 服务的说明（AI 接上后会自动读到）。

</details>

---

<div align="center">
<sub>
本项目是非官方的同人工具，与 NEXON Games、Yostar 无关。<br>
《蔚蓝档案》相关的名称和素材版权归原权利人所有。
</sub>
</div>
