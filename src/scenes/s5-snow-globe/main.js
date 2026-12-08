import { addStarSky } from '../../engine/environment.js';
import { readParams } from '../../engine/params.js';
import { createStage } from '../../engine/stage.js';
import { createSceneTimeline } from '../../engine/timeline.js';

const { ratio, seed } = readParams();
const stage = createStage({ ratio, bloom: { strength: 0 } });
const sky = addStarSky(stage.scene, { seed });
const title = document.createElement('h1');
title.className = 'stage-message';
title.textContent = 'S5 · 照片雪花水晶球 · 建设中';
stage.viewport.append(title);
const timeline = createSceneTimeline({ duration: 1 });
stage.onFrame(() => sky.update(timeline.time()));
stage.start();
