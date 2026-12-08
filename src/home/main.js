import { assetUrl } from '../engine/params.js';
import './style.css';

const scenes = [
  ['s1-anamorphic', '视角错觉树', '从正面看是圣诞树，转到侧面变成一句祝福。'],
  ['s2-time-helix', '时间螺旋', '沿着发光丝带，从一月的相片飞到十二月。'],
  ['s3-mosaic', '马赛克揭幕', '从一张照片拉远，看几千张照片拼成一棵树。'],
  ['s4-gesture', '手势召唤', '张手让照片散开，握拳召回你的圣诞树。'],
  ['s5-snow-globe', '照片雪花水晶球', '摇晃水晶球，让照片在屋顶上方飞舞。'],
  ['s6-beat-fireworks', '照片烟花卡点', '跟着每一次鼓点，把照片放成烟花。'],
];

const list = document.querySelector('.scenes');
scenes.forEach(([id, title, description], i) => {
  const card = document.createElement('li');
  card.innerHTML = `
    <article>
      <span class="number">S${i + 1}</span>
      <h2>${title}</h2>
      <p>${description}</p>
      <div class="actions">
        <a href="./scenes/${id}/index.html" aria-label="${title}，互动玩">互动玩</a>
        <a href="./scenes/${id}/index.html?record=1" aria-label="${title}，录视频">录视频</a>
      </div>
    </article>`;
  list.append(card);
});

const counter = document.querySelector('#photo-count');
try {
  const response = await fetch(assetUrl('atlas/manifest.json'));
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error();
  const { photos } = await response.json();
  counter.textContent = `${photos.length} 张照片`;
} catch {
  counter.textContent = '照片清单待生成';
}
