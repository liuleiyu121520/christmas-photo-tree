# 第 22 轮任务书：把「照片圣诞树特效」打包成技能，WorkBuddy 实测并上架

执行人：Codex（模型 gpt-6.2-sol，推理强度 high）。全程用简体中文汇报。
项目根目录：`/Users/leiyu/code/pre-study/圣诞节`（Vite + three.js，三个场景：`s0-starlight` 星光绘树、`s2-time-helix` 时光螺旋、`s4-gesture` 手势魔法）。
先读：`docs/完整复刻Prompt-照片圣诞特效.md`、`package.json`、`scripts/*.mjs`、`vite.config.js`、`.gitignore`，弄清楚照片、atlas、模型、音乐是怎么生成和加载的。

## 一、目标

做一个可以在任意 Agent（WorkBuddy / CodeBuddy / Claude Code / Codex 等）里直接用的技能：别人说「帮我做一个圣诞树场景」时，技能把本项目代码原样拷贝出来并跑起来，**生成效果必须和本项目完全一致**（本质是代码拷贝 + 安装 + 照片处理，不要让 Agent 重新写代码）。

## 二、技能目录结构（建议，可按实际调整）

放在 `skill-package/christmas-photo-tree/`（技能英文 ID 用功能命名，展示名用中文，比如「照片圣诞树特效」）：

```
christmas-photo-tree/
  SKILL.md                 # frontmatter: name + description（中文、写清触发词）
  template/                # 本项目代码的完整副本（见第三节）
  scripts/                 # 拷贝模板、生成占位图、导入照片、启动的辅助脚本（node 或 sh，跨平台优先 node）
  assets/                  # 技能图标等小文件（如平台需要）
```

## 三、template 里放什么 / 不放什么

- 放：`index.html`、`src/`、`scenes/`、`scripts/`、`vite.config.js`、`package.json`、`package-lock.json`、`public/fonts`、`public/scenes`、`public/music/README.md`，以及让效果一致所必需的其它源码/配置。
- 背景音乐 `public/music/bgm.mp3`（约 540KB）：在 3MB 预算内就放进去，保证效果一致；放不下再说明替代方案。
- **不放**：`node_modules/`、`dist/`、`photos/` 里的真实照片、`public/photos-medium/`、`public/atlas/`、`public/models/`（37MB，必须改为安装后由 `npm run setup-models` 从 node_modules 复制或下载生成）、`docs/`、`reports/`、`.git`、`.DS_Store`。
- **任何照片都不能进技能包**（隐私 + 体积）。

## 四、SKILL.md 里的交互流程（必须做到）

1. 触发：用户提到圣诞树 / 圣诞特效 / 照片圣诞树 / 圣诞节照片墙 等。
2. **先问用哪种效果**，把三种效果列出来让用户选（可多选或全部）：
   - 星光绘树（s0-starlight）——一句话说明特点
   - 时光螺旋（s2-time-helix）——一句话说明特点
   - 手势魔法（s4-gesture，需要摄像头）——一句话说明特点
   说明要基于真实代码效果写，别编。
3. **再问是否现在导入照片**：
   - 导入：让用户给出照片文件夹路径，拷贝到目标项目的 `photos/`，然后跑 `npm run photos` 生成 atlas。
   - 不导入：用脚本生成**空白/纯色占位图**（数量、尺寸、比例要满足场景需要），放进目标项目的 `photos/`，同样跑 `npm run photos`，保证场景能正常显示；并告诉用户以后替换照片的步骤。
4. 拷贝 `template/` 到用户指定或当前工作目录下的新文件夹 → `npm install` → `npm run setup-models` → `npm run photos` → `npm run dev`，把本地访问地址告诉用户，并把选定的效果设为默认进入的场景（如项目支持通过 URL 参数/hash 指定场景，就直接给出对应链接）。
5. 写清常见问题：Node 版本要求、`sharp` 安装失败怎么办、摄像头权限、端口占用。
6. 在 SKILL.md（或平台要求的位置）写 **3 个默认示例问题**，别人直接点就能用，例如：
   - 「帮我做一个星光绘树的照片圣诞树，先用占位图」
   - 「用我电脑里的照片做一个时光螺旋圣诞树」
   - 「我想要能用手势控制的圣诞树特效」
   可以改得更好，但要覆盖三种效果。

## 五、打包与自测

1. 打成 zip：`release/christmas-photo-tree.zip`（`skill-package/`、`release/` 加进 `.gitignore` 也可以，自行判断），**zip 必须 < 3MB**，用 `ls -l` 实际核对字节数并汇报。
2. 本地自测：把 zip 解压到 scratch 目录，按 SKILL.md 流程走一遍「占位图」路径：拷贝 → 安装 → 模型 → 照片 → 启动，用浏览器打开三个场景都确认能渲染（截图存到 `reports/skill-test/`），和原项目对比效果一致。

## 六、WorkBuddy 客户端实测

参考 `~/.codex/skills/skill-market-builder/SKILL.md`（及其 references）里「装回 WorkBuddy 实测」的做法：
1. 把技能装进 WorkBuddy 客户端（`/Applications/WorkBuddy.app`，本地技能目录可参考 `~/.workbuddy/skills/`，以客户端实际导入方式为准）。
2. 在 WorkBuddy 里新开对话，**用第四节的默认问题之一发一条消息**，确认：技能被触发 → 先问三种效果 → 再问是否导入照片 → 选「不导入」后生成占位图并跑起来。
3. 截图记录关键步骤到 `reports/skill-test/`。有问题就改技能、重新打包、重测，直到通过。

## 七、技能头像与展示图

- 生成一个精致的技能头像/图标（正方形，圣诞树 + 照片光点主题，深色底、金色星光，符合本项目美术风格，不要 emoji 和廉价感）。可以用本项目运行画面截图做素材再加工，也可以用本机图像生成工具。
- 再准备 3 张展示截图（三种效果各一张，用占位图或无隐私的画面，**不能出现真实个人照片**），用于市场详情页。
- 文件放 `release/` 下。

## 八、上传 WorkBuddy 开放平台

前提：第六节实测通过。
1. 用 ego-browser 技能操作浏览器（说明见 `~/.claude/skills/ego-browser/SKILL.md`，先读再用），打开 `https://open.workbuddy.cn/skill/all`。
2. 如需登录，停下来让用户本人登录，不要代填密码。
3. 上传 zip，填写名称、简介、分类、3 个默认问题、头像、展示截图等。
4. 按 skill-market-builder 的约定：所有内容填好、上传成功后，最后的「提交审核」留给用户本人点击，并截图告诉用户停在哪一步。

## 九、交付汇报（中文）

- 技能目录与 zip 路径、zip 实际大小
- SKILL.md 关键流程摘要、3 个默认问题
- 本地自测与 WorkBuddy 实测结果（附截图路径）
- 头像与展示图路径
- 开放平台上传进度、停在哪一步、需要用户做什么
- 遇到的问题与未完成项（如实说明，不要报喜不报忧）

不要提交 git commit，除非汇报里列出了需要提交的文件让用户确认。

## 十、用户追加要求（优先级高于前文，上传前必须完成）

1. **技能展示名改为「送你圣诞树」**。凡是出现「照片圣诞树特效」的地方都改：`SKILL.md` 的标题与 description、`release/workbuddy-release.json` 的 `display_name`（英文名可用 "Christmas Tree For You" 一类，自行斟酌）、`release/提审文案.md`、验收报告里的名称、开放平台填写的名称。技能 ID `christmas-photo-tree` 可保留。改完**重新打 zip** 并再次核对 < 3MB。
2. **技能头像必须用实际运行截图制作**：从本项目真实渲染画面截图（星光绘树或时光螺旋树形完整、星光最好看的一帧），裁成正方形做头像，可加轻微暗角/圆角/少量文字「送你圣诞树」，但主体必须是真实截图，不能是手绘/矢量插画。画面里不能出现真实个人照片——用占位图，或用无隐私、可公开的图片生成的 atlas 来截。替换 `release/icon.png`，旧插画图标可另存为 `release/icon-illustration.png` 备份。
3. 三张展示截图同样保持为真实截图（已满足的话核对一下即可）。
