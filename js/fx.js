// Pointer effects: a trail behind the real cursor, and the particle field on the start screen.
(() => {
  // Theme colours, read once and again only when the theme changes.
  const colours = {};
  const readColours = () => {
    const theme = getComputedStyle(document.documentElement);
    for (const name of ['mark', 'dot1', 'dot2', 'dot3']) colours[name] = theme.getPropertyValue(`--${name}`);
  };
  readColours();
  addEventListener('themechange', readColours);

  // Match the canvas to its box and screen density (capped, to keep each frame cheap).
  function fit(canvas, sharpest) {
    const ratio = Math.min(devicePixelRatio || 1, sharpest), width = canvas.clientWidth, height = canvas.clientHeight;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return [ctx, width, height];
  }

  // Runs `step` every frame until it returns false. Calling the returned function wakes it again.
  function loop(step) {
    let running = false;
    const frame = now => {
      running = step(now);
      if (running) requestAnimationFrame(frame);
    };
    return () => {
      if (running) return;
      running = true;
      requestAnimationFrame(frame);
    };
  }

  function dot(ctx, x, y, radius, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }

  // A tapering ribbon plus a few falling sparks. The head is the real cursor, so there is only one.
  // Only the area it painted is cleared, and the canvas is hidden while the mouse is still.
  function cursorTrail(canvas) {
    const LIFE = 380;
    let path = [], sparks = [], painted = null;
    canvas.hidden = true;
    const wake = loop(() => {
      canvas.hidden = false;
      const [ctx] = fit(canvas, 1), now = performance.now();
      if (painted) ctx.clearRect(...painted);
      path = path.filter(p => now - p.t < LIFE);
      sparks = sparks.filter(s => (s.life -= .024) > 0);
      if (!path.length && !sparks.length) {
        painted = null;
        canvas.hidden = true;
        return false;
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = colours.mark;
      for (let i = 1; i < path.length; i++) {
        const young = Math.max(0, 1 - (now - path[i].t) / LIFE);
        ctx.globalAlpha = young * .7;
        ctx.lineWidth = young * 6;
        ctx.beginPath();
        ctx.moveTo(path[i - 1].x, path[i - 1].y);
        ctx.lineTo(path[i].x, path[i].y);
        ctx.stroke();
      }
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy += .025;
        ctx.globalAlpha = s.life;
        dot(ctx, s.x, s.y, s.size * s.life, colours[s.colour]);
      }
      ctx.globalAlpha = 1;
      const drawn = [...path, ...sparks], xs = drawn.map(p => p.x), ys = drawn.map(p => p.y);
      const left = Math.min(...xs) - 8, top = Math.min(...ys) - 8;
      painted = [left, top, Math.max(...xs) + 8 - left, Math.max(...ys) + 8 - top];
      return true;
    });
    addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const { clientX: x, clientY: y } = event, last = path.at(-1);
      path.push({ x, y, t: performance.now() });
      if (last && Math.hypot(x - last.x, y - last.y) > 5) {
        sparks.push({ x, y, vx: (Math.random() - .5) * 1.6, vy: (Math.random() - .7) * 1.4, life: 1,
          size: 1.5 + Math.random() * 3, colour: ['dot1', 'mark', 'dot3'][Math.floor(Math.random() * 3)] });
        if (sparks.length > 40) sparks.shift();
      }
      wake();
    });
  }

  // Scattered particles gather into three groups, then scatter around the cursor and spring back.
  function particleField(canvas) {
    const W = 600, H = 420, rnd = seeded(2), centres = [[170, 290], [300, 110], [450, 270]];
    const dots = Array.from({ length: 180 }, (_, i) => {
      const [cx, cy] = centres[i % 3], r = 92 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd();
      const homeX = cx + r * Math.cos(a), homeY = cy + r * Math.sin(a);
      return { homeX, homeY, x: reduced ? homeX : rnd() * W, y: reduced ? homeY : rnd() * H, vx: 0, vy: 0,
        size: 2 + rnd() * 4.5, group: i % 3 };
    });
    let mouseX = -999, mouseY = -999, leanX = 0, leanY = 0, seen = false;

    const wake = loop(() => {
      if (!canvas.clientWidth || canvas.closest('.behind-glass')) return false; // hidden, or still behind the landing glass
      const [ctx, width, height] = fit(canvas, 1.5);
      ctx.clearRect(0, 0, width, height);
      ctx.scale(width / W, width / W);
      const paint = [colours.dot1, colours.dot2, colours.dot3];
      let energy = 0;
      for (const p of dots) {
        // spring back home (bigger dots lean further toward the cursor), pushed away up close
        p.vx += (p.homeX + leanX * p.size - p.x) * .012;
        p.vy += (p.homeY + leanY * p.size - p.y) * .012;
        const dx = p.x - mouseX, dy = p.y - mouseY, d = Math.hypot(dx, dy);
        if (d > 0 && d < 85) {
          const push = (1 - d / 85) * 2.6;
          p.vx += dx / d * push;
          p.vy += dy / d * push;
        }
        p.x += p.vx *= .88;
        p.y += p.vy *= .88;
        energy += Math.abs(p.vx) + Math.abs(p.vy);
        if (d < 140) { // a thread from the cursor to every particle nearby
          ctx.globalAlpha = (1 - d / 140) * .55;
          ctx.strokeStyle = paint[p.group];
          ctx.beginPath();
          ctx.moveTo(mouseX, mouseY);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        dot(ctx, p.x, p.y, p.size, paint[p.group]);
      }
      return energy > 1;
    });

    new ResizeObserver(wake).observe(canvas); // also fires when the start screen comes back
    addEventListener('themechange', wake);
    addEventListener('revealed', wake); // the glass is out of the way
    if (reduced) return;
    new IntersectionObserver(([entry]) => seen = entry.isIntersecting).observe(canvas);
    addEventListener('pointermove', event => {
      if (!seen) return; // nothing to move while the start screen is out of sight
      const box = canvas.getBoundingClientRect();
      mouseX = (event.clientX - box.left) * W / box.width;
      mouseY = (event.clientY - box.top) * H / box.height;
      leanX = (event.clientX / innerWidth - .5) * 7;
      leanY = (event.clientY / innerHeight - .5) * 7;
      wake();
    });
  }

  if (!reduced) cursorTrail(document.querySelector('#trail'));
  particleField(document.querySelector('#field'));
})();
