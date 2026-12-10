# 送你圣诞树 · Christmas Photo Tree

把你的照片变成一棵会呼吸的 3D 圣诞树。提供三种效果：**星光绘树**、**时光螺旋**、**手势魔法**。全部在本地浏览器里运行，照片不会上传到任何服务器。

## 效果预览

### 星光绘树（`s0-starlight`）

水晶星和冰蓝星尘先画出圣诞树，照片绕树升起，再像雪一样落到枝头。

![星光绘树](assets/starlight.gif)

### 时光螺旋（`s2-time-helix`）

金色时钟指针逐层绘树，照片按日期排成贯穿 12 个月的螺旋丝带。

![时光螺旋](assets/time-helix.gif)

### 手势魔法（`s4-gesture`）

自动演示散开、聚树、捏取照片等魔法。也可以用自己的手通过摄像头施法（需要摄像头权限）。

![手势魔法](assets/gesture-magic.gif)

## 一键安装（推荐）

把下面这段话原样发给你的 Agent（Claude Code、Codex、WorkBuddy 等），它会自动完成安装：

```text
请帮我安装「送你圣诞树」技能，并启动本地圣诞树项目。
项目仓库：https://github.com/liuleiyu121520/christmas-photo-tree
操作步骤：
1. 用 git clone 把仓库克隆到本地（或直接下载 ZIP 并解压）。
2. 将仓库里的 skill-package/christmas-photo-tree 目录复制到你的技能目录中，使其成为可用的 christmas-photo-tree 技能。
3. 严格按照该技能目录里的 SKILL.md 执行：先让我从「星光绘树 / 时光螺旋 / 手势魔法」中选择效果；再单独确认照片来源（导入本地照片，或使用纯色占位图）；然后创建新项目、安装依赖、准备模型与照片，启动本地服务，并把访问链接发给我。
注意：不要重新编写代码，效果必须与原项目一致；Node.js 版本需满足 ^20.19.0 或 >=22.12.0；安装依赖与手势模型需要联网；照片只在本机处理。
```

## 用 WorkBuddy 安装

在腾讯 WorkBuddy 的技能市场搜索 **「送你圣诞树」**，点击安装即可使用。

![在 WorkBuddy 中搜索「送你圣诞树」](assets/workbuddy-search.webp)

## 手动运行

环境要求：Node.js `^20.19.0` 或 `>=22.12.0`，以及支持 WebGL 2 的浏览器。

```bash
git clone https://github.com/liuleiyu121520/christmas-photo-tree.git
cd christmas-photo-tree
npm install
npm run setup-models   # 复制 WASM 并下载手势识别模型
npm run photos         # 生成照片图集（先把照片放进 photos/ 目录）
npm run dev            # 启动开发服务
```

启动后打开：

| 效果 | 链接 |
| --- | --- |
| 星光绘树 | http://127.0.0.1:5180/#s0 |
| 时光螺旋 | http://127.0.0.1:5180/#s2 |
| 手势魔法 | http://127.0.0.1:5180/#s4 |

没有照片时，可以让技能生成 240 张纯色占位图先预览效果。

## 说明

- **照片隐私**：照片和摄像头画面只在本机处理，不会上传。
- **背景音乐**：仓库自带 `public/music/bgm.mp3`。想换成自己的音乐，直接替换同名文件即可；删除该文件后会自动使用合成的八音盒音乐。
- **手势魔法**：需要摄像头权限；也可以用底部按键或数字键 1–8 触发同样的效果。

## 项目结构

```text
scenes/                 三个场景的入口页面（s0 / s2 / s4）
src/engine/             共用引擎：照片加载、时间线、录制、音频等
src/scenes/             各场景的具体实现
src/shell/              场景切换外壳
scripts/                照片图集与手势模型的构建脚本
skill-package/          「送你圣诞树」技能包（可被 Agent 直接安装）
docs/                   开发过程中的方案与任务书
assets/                 README 用到的效果 GIF 与截图
```

## 许可

本项目基于 [MIT License](LICENSE) 开源。
