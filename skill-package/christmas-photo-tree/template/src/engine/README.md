# 公共引擎

阶段二的实现放进各自的 `scenes/<方案名>/` 和 `src/scenes/<方案名>/`。保留入口页的 `asset-root` 元信息，开发与打包页面会用它定位本地照片、模型和音乐。运行 `npm run photos` 生成清单。浏览器需要 WebGL 2。

## 最小方案页面

将这段代码放在对应方案的 `main.js`。普通访问会自动播放一次，也可加 `?record=1&t=2` 查看两秒处的固定画面。

```js
import { loadPhotos } from '../../engine/loadPhotos.js';
import { PhotoField } from '../../engine/PhotoField.js';
import { cone, snowfall } from '../../engine/layouts.js';
import { addStarSky, addSnow } from '../../engine/environment.js';
import { readParams } from '../../engine/params.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';
import { createUI } from '../../engine/ui.js';

const params = readParams();
const { photos, textures } = await loadPhotos();
const stage = createStage({ ratio: params.ratio });
const count = 400;
const field = new PhotoField({ photos, textures, count, size: .22 });
const sky = addStarSky(stage.scene, { seed: params.seed });
const snow = addSnow(stage.scene, { seed: params.seed + 1 });
const start = snowfall({ count, width: 8, height: 12, depth: 8, seed: params.seed });
const finish = cone({ count, radius: 3, height: 8, seed: params.seed });
field.setBillboard(true);
field.setPositions(start);
stage.scene.add(field.mesh);

const tl = createSceneTimeline({
  duration: 5,
  build(timeline) {
    field.morphTo(finish, { from: start, duration: 3, stagger: .004, timeline, at: 1 });
  },
});
if (!params.record && params.t === null) tl.play(0);
stage.onFrame(dt => {
  const seconds = tl.time();
  sky.update(seconds);
  snow.update(seconds);
  field.update(dt, stage.camera);
});
createUI({ stage, count, params });
stage.start();
```

## 新方案的标准步骤

1. 在自己的入口文件确认 `asset-root` 为 `../../`，保留指向对应 `main.js` 的模块脚本。
2. 用 `readParams()` 读取参数，用 `loadPhotos()` 加载照片。派生随机序列时用 `rng(params.seed + 方案内偏移)`。
3. 建舞台、环境、照片方片。用坐标数组批量更新，每帧在相机更新后调用 `field.update(dt, camera)`。
4. 把录制动画放入 `createSceneTimeline`，使用 `tl.time()` 驱动循环环境。状态模拟在跳转时从初始状态固定步进到指定时间。
5. 加互动控件前判断 `params.record` 和 `params.t`。播放音乐和开始录制必须从用户操作触发。媒体文件保持本地。
6. 调用 `stage.start()`。首帧渲染后舞台设置 `window.__ready`，有 `t` 时也设置 `window.__seeked`。用各方案要求的时间点、比例和 `debug=1` 验收。

## 资源、参数和舞台

| 模块 | 接口 | 参数与返回值 |
| --- | --- | --- |
| `loadPhotos.js` | `await loadPhotos()` | 返回 `{ photos, textures, manifest }`。`photos` 按日期排序，`textures` 按清单的拼图顺序排列。找不到数据或纹理时 Promise 拒绝。 |
| `params.js` | `readParams(search?)` | 传入查询字符串或使用当前网址。返回 `{ ratio, record, t, name, text, seed, debug }`，`t` 缺省为 `null`，比例缺省为 `9:16`。 |
| `params.js` | `assetUrl(path)` | 以入口页 `asset-root` 为基准，把 `music/bgm.mp3` 等路径解析成绝对 URL 字符串。 |
| `random.js` | `rng(seed = 2026)` | 返回产生 `[0, 1)` 随机数的函数，同一数值种子生成同一序列。 |
| `stage.js` | `createStage({ ratio?, background?, bloom? } = {})` | 比例用 `9:16`、`16:9` 或数值，背景为 three 颜色。辉光接受 `strength`、`radius`、`threshold`。返回 `{ renderer, scene, camera, composer, bloomPass, viewport, onFrame, start, stop, dispose }`。 |
| `timeline.js` | `createSceneTimeline({ duration, build? })` | `duration` 单位秒，`build(tl)` 同步添加动画。返回并公开 `window.__timeline`。有 `t` 则跳转并暂停，其次判断 `record=1` 自动播放，普通模式由方案调用 `play()`。 |

舞台的 `viewport` 是带黑边的中央画面容器。相机参数修改后调用 `camera.updateProjectionMatrix()`。`onFrame((dt, now) => {})` 注册渲染前回调并返回注销函数，两个时间值都以秒计。`start()` 启动帧循环，`stop()` 暂停帧循环，`dispose()` 释放舞台、后期和渲染器，三者均无返回值。方案自行释放加入场景的资源。

## 照片方片

`PhotoField.js` 导出 `PhotoField`。`new PhotoField({ photos, textures, count = photos.length, size = .32, border = 0, blur = 0 })` 创建照片场。`blur` 为可选的纹理 mip 偏置，正值可用于柔化倒影。尺寸和白边宽度都以世界单位计，`size` 是图像部分的边长。`field.mesh` 是加入场景的 Group，内部每张用到的拼图对应一个 InstancedMesh。编号 `i` 是方片位置的下标，照片清单 ID 对应 `field.cards[i].photo.id`。

| 方法 | 参数与返回值 |
| --- | --- |
| `setPositions(layout)` | 长度为 `count * 3` 的坐标数组，复制到场内，无返回值。 |
| `morphTo(layout, options?)` | `layout` 为目标坐标。选项包含 `duration` 总秒数、`ease` GSAP 缓动、`stagger` 每片错开的秒数、`from` 初始坐标、`onUpdate(seconds, positions)`，以及可选的 `timeline` 和时间位置 `at`。返回 `Promise<boolean>`，完成为 true，中断为 false。接入主时间轴后直接 seek 即可，搭建时间轴时无需等待 Promise。 |
| `setBillboard(enabled, i?)` | 省略下标时设置全场，传入下标时覆盖单片朝向模式，传 `null, i` 恢复跟随全场。无返回值。 |
| `setBillboardStretchY(value)` | 设置面向镜头方片的纵向比例，默认 1。可配合自定义相机投影补偿方片形状。无返回值。 |
| `setScale(i, scale)` | 单片尺寸倍数，无返回值。 |
| `setRotation(i, radians)` | 单片绕自身 Z 轴转动，无返回值。 |
| `setTint(i, color, amount)` | 设置单片颜色和 0 至 1 混合系数，颜色接受 three 的 Color/字符串/数字，无返回值。 |
| `setOpacity(amount)` / `setOpacity(i, amount)` | 设置全场或单片透明度，实际透明度为两者乘积。无返回值。 |
| `setQuaternion(i, quaternion)` | 设置单片空间朝向，关闭该片 billboard 后生效。无返回值。 |
| `setPhoto(i, photoOrId)` | 以清单条目或照片 ID 换图，支持跨拼图；保留方片坐标、颜色和朝向。无返回值。 |
| `update(dt, camera)` | 在渲染前同步批量数据和 billboard，无返回值。 |
| `raycast(x, y, camera, canvas)` | 输入画布对应浏览器 CSS 像素，例如指针事件的 `clientX` 和 `clientY`。返回最近命中的方片下标或 `null`。 |
| `projectToScreen(i, camera, canvas?)` | 返回浏览器 CSS 像素坐标 `{ x, y, visible }`。默认画布为中央舞台的 canvas。 |
| `dispose()` | 移除照片场并释放方片几何、材质和实例数据，贴图的生命周期由加载方管理。无返回值。 |

`morphTo` 用一个进度值计算所有方片坐标。让 `stagger * (count - 1)` 小于 `duration`，为最后一片留出运动时间。按场景设计定义 `from`，避免跳转时捕获到别的关键帧状态。

## 布局与环境

空间布局都以原点为中心，返回 `Float32Array`，每点为 `x, y, z`。平面布局的 `z` 为零。

| 模块 | 函数 | 参数与返回值 |
| --- | --- | --- |
| `layouts.js` | `cone({ count, height?, radius?, seed? })` | 圆锥体积，圆锥尖朝上。 |
| `layouts.js` | `helix({ count, height?, radius?, turns? })` | 从下往上的等半径螺旋。 |
| `layouts.js` | `sphereScatter({ count, radius?, seed? })` | 球体内部均匀散点。 |
| `layouts.js` | `snowfall({ count, width?, height?, depth?, seed? })` | 长方体内的散点。 |
| `layouts.js` | `grid({ cols, rows, cellSize? })` | 平面网格，从左上逐行向下，点数为 `cols * rows`。 |
| `layouts.js` | `textPoints({ text, count, width?, height?, font?, seed?, stratify?, stretch? })` | 使用 Canvas 的 `font` 字符串采样文字，包括中文。默认等比嵌入边界，`stratify` 沿垂直方向分层采样，`stretch` 允许填满目标高度。空像素会抛错。 |
| `layouts.js` | `await imagePoints({ imageUrl, count, width, height, threshold?, seed? })` | 返回白色区域的点。阈值支持 `0–1` 或 `2–255`，默认 0.5。图片无法读取或白区为空时 Promise 拒绝。 |
| `environment.js` | `addStarSky(scene, { seed?, top?, horizon? }?)` | 返回星空对象和更新接口，支持自定义顶端和地平线色。 |
| `environment.js` | `addAurora(scene)` | 返回绿紫极光对象和更新接口。 |
| `environment.js` | `addSnow(scene, { count?, seed?, width?, height?, depth?, speed? }?)` | 返回飘雪对象和更新接口，速度以世界单位每秒计。 |
| `environment.js` | `addIceLake(scene, { y?, size? }?)` | 返回冰湖对象和更新接口，可设置高度和直径范围。 |
| `environment.js` | `addMountains(scene, { seed?, radius?, y? }?)` | 返回双层远山的 three Group，已加入场景。 |
| `environment.js` | `addTreeStar(scene, { radius?, color?, crisp? }?)` | 返回已加入场景的星星 Group，初始高度为 5.6。传 `crisp: true` 启用保留五角星轮廓的低亮度核心和短光晕，可通过 `getObjectByName('rays')` 旋转十字光。 |

时间驱动的环境返回 `{ object, material, update(time) }`。`update` 接收时间轴上的绝对秒数，无返回值。使用本地图片作为 `imagePoints` 输入时，通过 `assetUrl()` 构造网址。

## 音乐、录制和控件

| 模块 | 接口 | 参数与返回值 |
| --- | --- | --- |
| `audio.js` | `BPM` | 合成备用曲速度，固定为 100。 |
| `audio.js` | `await loadMusic()` | 加载本地 MP3 或生成 32 秒备用曲。返回 `{ audioNode, context, buffer, synthesized, duration, bpm, play, pause, getCurrentTime, setVolume, getBeatTimes }`。首次在用户点击时调用可满足浏览器的音频启动策略。 |
| `audio.js` | `getCurrentTime()` | 返回当前曲内秒数，加载前返回 0。 |
| `audio.js` | `await getBeatTimes()` | 返回曲内秒数数组。MP3 通过 OfflineAudioContext 过滤 60–150 Hz 后估测节拍。 |
| `audio.js` | `onBeat(callback)` | 注册播放时的节拍回调 `callback(seconds, index)`，相邻回调至少隔 250 毫秒。返回注销函数。 |
| `audio.js` | `await playChime()` | 合成并开始播放风铃，返回 `Promise<void>`。 |
| `recorder.js` | `startRecording({ canvas, audioNode? })` | 从 Canvas 捕获视频并混入可选音轨，返回 MediaRecorder。优先 MP4，其次 WebM。录制画面内的文字要绘制到 Canvas。 |
| `recorder.js` | `await stopRecording()` | 停止后触发文件下载，返回视频 Blob。没有正在录制的任务时返回 `null`。 |
| `ui.js` | `createUI({ stage, help?, count?, onRecord?, params? })` | 创建控件和可选帧率。可传 `onRecord()` 接管按钮。返回 `{ controls, hint, recordButton, status, showPhoto, setHelp }`，`setHelp(text)` 更新底部提示并返回 void。 |
| `ui.js` | `showPhoto(photo, container?)` | 接收有 `medium`、`name` 的照片清单条目，返回打开的原生 dialog，关闭时移除。舞台全屏时可使用控件返回的 `showPhoto(photo)`。 |

音乐播放器的 `await play(at?)` 从指定曲内秒数开始，省略参数则续播。`pause()` 暂停并保留时间，`setVolume(0–1)` 调整音量，二者无返回值。`getCurrentTime()` 和 `getBeatTimes()` 与同名模块函数的返回类型一致。需要检测节拍时可在播放前等待 `getBeatTimes()`。

### 加载本地手势模型

```js
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { assetUrl } from '../../engine/params.js';

const files = await FilesetResolver.forVisionTasks(assetUrl('models/wasm'));
const hands = await HandLandmarker.createFromOptions(files, {
  baseOptions: { modelAssetPath: assetUrl('models/hand_landmarker.task') },
  runningMode: 'VIDEO',
  numHands: 1,
});
```
