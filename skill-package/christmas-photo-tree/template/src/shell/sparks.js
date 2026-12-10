// Both canvases run only while a transition has visible particles.
function prepare(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio, 1.5);
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

function drawSpark(ctx, x, y, size, alpha, cross) {
  ctx.globalAlpha = alpha;
  if (cross) {
    ctx.beginPath();
    ctx.moveTo(x - size * 2.8, y);
    ctx.quadraticCurveTo(x, y, x, y - size * 3.4);
    ctx.quadraticCurveTo(x, y, x + size * 2.8, y);
    ctx.quadraticCurveTo(x, y, x, y + size * 3.4);
    ctx.quadraticCurveTo(x, y, x - size * 2.8, y);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function sweepStars(canvas, color) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  canvas.hidden = false;
  const { ctx, width, height } = prepare(canvas);
  const stars = Array.from({ length: 116 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random());
    return {
      x: width * (.5 + Math.cos(angle) * radius * .40),
      y: height * (.52 + Math.sin(angle) * radius * .44),
      vx: (.08 + Math.cos(angle) * .09) * width, vy: (-.12 + Math.sin(angle) * .08) * height,
      lag: Math.random() * .28, size: .6 + Math.random() * 1.5, cross: i % 6 === 0,
    };
  });
  const start = performance.now();
  ctx.fillStyle = color;
  function paint(now) {
    const elapsed = (now - start) / 1000;
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      const t = Math.min(1, Math.max(0, (elapsed - star.lag) / 1.15));
      if (t === 0 || t === 1) continue;
      const arc = Math.sin(t * Math.PI);
      drawSpark(ctx, star.x + star.vx * t * t, star.y + star.vy * t + arc * 8,
        star.size, .82 * arc, star.cross);
    }
    // Leave the last stars on screen during loading. The new frame fades them out.
    if (elapsed < .9) requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}

export function createSlider(slider, canvas) {
  let x = 0, width = 0, frame = 0;
  function place(left, size) {
    x = left;
    width = size;
    slider.style.transform = 'translateX(' + x + 'px)';
    slider.style.width = width + 'px';
  }
  return (button, color, animate) => {
    cancelAnimationFrame(frame);
    const left = button.offsetLeft;
    const size = button.offsetWidth;
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      canvas.hidden = true;
      place(left, size);
      return;
    }
    const startX = x, startWidth = width;
    canvas.hidden = false;
    const surface = prepare(canvas);
    const { ctx, height } = surface;
    ctx.fillStyle = color;
    const dust = [];
    const start = performance.now();
    function move(now) {
      const t = Math.min(1, (now - start) / 500);
      const spring = t === 1 ? 1 : 1 - Math.exp(-6 * t) * (Math.cos(8 * t) + .75 * Math.sin(8 * t));
      const lastX = x;
      place(startX + (left - startX) * spring, startWidth + (size - startWidth) * spring);
      const births = Math.min(4, Math.ceil(Math.abs(x - lastX) / 3));
      for (let i = 0; i < births && dust.length < 38; i++) {
        dust.push({ x: lastX + (x > lastX ? 3 : width - 3) + (x - lastX) * Math.random(),
          y: height * (.28 + .44 * Math.random()), drift: (Math.random() - .5) * 17,
          born: now, size: .5 + Math.random() * 1.1 });
      }
      ctx.clearRect(0, 0, surface.width, height);
      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i], age = (now - p.born) / 340;
        if (age >= 1) dust.splice(i, 1);
        else drawSpark(ctx, p.x, p.y + age * p.drift, p.size, (1 - age) * .9, i % 5 === 0);
      }
      if (t < 1 || dust.length) frame = requestAnimationFrame(move);
      else canvas.hidden = true;
    }
    frame = requestAnimationFrame(move);
  };
}
