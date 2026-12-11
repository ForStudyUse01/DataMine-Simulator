// Landing page: a pane of glass over the app. A click or a scroll cracks it where you touched,
// the pieces fall away (plain WebGL, no libraries) and the app appears behind them.
(() => {
  const landing = $('#landing'), pane = landing.querySelector('.pane'), sheen = landing.querySelector('.sheen');
  const hero = landing.querySelector('.hero'), enter = $('#enter');

  // How the break feels. Burst and lift are fractions of the screen's diagonal, gravity of its height.
  const FEEL = { burst: .16, lift: .2, gravity: 1.15, spin: 3.5 };
  const SECONDS = 2; // long enough for the last piece to fall off the screen

  // The reflection: a slanted band of light that follows the pointer, as [place across the band, strength].
  const BAND = .34, SLANT = 18, LIGHT = [[0, 0], [.4, .42], [.52, .06], [.68, .24], [1, 0]];
  let shine = .3; // where it lies, 0 to 1 across the screen
  const bandLeft = () => shine * innerWidth * (1 - BAND);
  sheen.style.width = `${BAND * 100}%`;
  sheen.style.transform = `skewX(-${SLANT}deg)`;
  sheen.style.background = `linear-gradient(90deg, ${LIGHT.map(([at, alpha]) => `rgb(255 255 255 / ${alpha}) ${at * 100}%`)})`;
  const slide = () => { sheen.style.translate = `${bandLeft()}px`; }; // moving it repaints nothing

  const sharpness = () => Math.min(devicePixelRatio || 1, 1.5, 4096 / Math.max(innerWidth, innerHeight));

  // A theme colour at the given strength.
  const colour = (name, alpha) => {
    const hex = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
    return `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(' ')} / ${alpha})`;
  };

  // The pane: frosted theme colour, soft light glowing through it and a polished edge.
  function paintGlass(canvas, scale) {
    const w = innerWidth, h = innerHeight, ctx = canvas.getContext('2d');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const fill = style => { ctx.fillStyle = style; ctx.fillRect(0, 0, w, h); };
    fill(colour('bg', .72));
    for (const [name, x, y, size, strength] of [['accent', .14, .2, .5, .34], ['brand', .88, .84, .6, .24], ['dot3', .82, .1, .4, .3]]) {
      const glow = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, size * Math.max(w, h));
      glow.addColorStop(0, colour(name, strength));
      glow.addColorStop(1, colour(name, 0));
      fill(glow);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgb(255 255 255 / .8)';
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = colour('ink', .12);
    ctx.strokeRect(13, 13, w - 26, h - 26);
    return ctx;
  }

  // The same reflection, drawn on the copy of the pane that breaks.
  function paintShine(ctx) {
    const wide = innerWidth * BAND, tall = innerHeight;
    ctx.save();
    ctx.translate(bandLeft() + wide / 2, tall / 2);
    ctx.transform(1, 0, -Math.tan(SLANT * Math.PI / 180), 1, 0, 0);
    const light = ctx.createLinearGradient(-wide / 2, 0, wide / 2, 0);
    for (const [at, alpha] of LIGHT) light.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
    ctx.fillStyle = light;
    ctx.fillRect(-wide / 2, -tall / 2, wide, tall);
    ctx.restore();
  }

  // Copies the words and the button onto the glass exactly where the page laid them out, so they break with it.
  function paintWords(ctx) {
    const box = enter.getBoundingClientRect();
    ctx.fillStyle = getComputedStyle(enter).backgroundColor;
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, box.height / 2);
    ctx.fill();
    const walker = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let node; (node = walker.nextNode());) {
      const style = getComputedStyle(node.parentElement);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      ctx.fillStyle = style.color;
      ctx.textBaseline = 'middle';
      for (const { 0: word, index } of node.textContent.matchAll(/\S+/g)) {
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const at = range.getBoundingClientRect();
        ctx.fillText(style.textTransform === 'uppercase' ? word.toUpperCase() : word, at.x, at.y + at.height / 2);
      }
    }
  }

  // Where the glass breaks: spokes running out from the blow, rings joining them, every line a little crooked.
  // Returns triangles, 10 numbers a corner: position, middle of its piece, 4 random, distance to the crack, kind of crack.
  function pieces([hitX, hitY], w, h) {
    const reach = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => Math.hypot(x - hitX, y - hitY)));
    const small = w < 700, spokes = small ? 11 : 17, wobble = size => (Math.random() - .5) * size;
    const radii = [];
    for (let r = reach * (small ? .1 : .065); r < reach; r *= 1.75) radii.push(r);
    radii.push(reach * 1.5); // well past the farthest corner, so the pane has no holes
    const points = Array.from({ length: spokes }, (_, i) => {
      const angle = (i + wobble(.6)) / spokes * 2 * Math.PI;
      return [[hitX, hitY], ...radii.map(r => {
        const turned = angle + wobble(.9 / spokes), far = r * (1 + wobble(.36));
        return [hitX + Math.cos(turned) * far, hitY + Math.sin(turned) * far];
      })];
    });
    // a kink halfway along a line, shared by the two pieces on either side of it
    const kink = (a, b) => {
      const off = wobble(.16);
      return [(a[0] + b[0]) / 2 - (b[1] - a[1]) * off, (a[1] + b[1]) / 2 + (b[0] - a[0]) * off];
    };
    const outward = points.map(spoke => radii.map((_, k) => kink(spoke[k], spoke[k + 1])));
    const around = points.map((spoke, i) => spoke.map((p, k) => kink(p, points[(i + 1) % spokes][k])));

    const shards = []; // each a list of [corner, 1 if the crack leaving it runs outward]
    for (let i = 0; i < spokes; i++) {
      const j = (i + 1) % spokes;
      for (let k = 0; k < radii.length; k++) {
        const near = points[i][k], far = points[j][k + 1];
        const first = [[near, 1], [outward[i][k], 1], [points[i][k + 1], 0], [around[i][k + 1], 0]];
        const second = [[far, 1], [outward[j][k], 1]];
        if (!k) shards.push([...first, ...second]);
        else if (Math.random() < .35) { // some are split again, corner to corner
          const split = kink(near, far);
          shards.push([...first, [far, 0], [split, 0]], [...second, [points[j][k], 0], [around[i][k], 0], [near, 0], [split, 0]]);
        } else shards.push([...first, ...second, [points[j][k], 0], [around[i][k], 0]]);
      }
    }

    const data = [];
    for (const corners of shards) {
      const x = mean(corners.map(c => c[0][0])), y = mean(corners.map(c => c[0][1]));
      const luck = [Math.random(), Math.random(), Math.random(), Math.random()];
      corners.forEach(([a, kind], n) => {
        const b = corners[(n + 1) % corners.length][0];
        const height = Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
        for (const [px, py, distance] of [[x, y, height], [...a, 0], [...b, 0]]) data.push(px, py, x, y, ...luck, distance, kind);
      });
    }
    return new Float32Array(data);
  }

  const number = value => value.toFixed(3);
  const VERTEX = `
    attribute vec2 a_corner, a_middle, a_edge;
    attribute vec4 a_luck;
    uniform vec2 u_size, u_hit;
    uniform float u_time, u_shadow;
    varying vec2 v_rest, v_edge;
    varying vec3 v_normal;
    varying float v_age;

    mat3 spin(vec3 k, float angle) {
      float c = cos(angle), s = sin(angle), o = 1.0 - c;
      return mat3(c + k.x * k.x * o, k.y * k.x * o + k.z * s, k.z * k.x * o - k.y * s,
                  k.x * k.y * o - k.z * s, c + k.y * k.y * o, k.z * k.y * o + k.x * s,
                  k.x * k.z * o + k.y * s, k.y * k.z * o - k.x * s, c + k.z * k.z * o);
    }

    void main() {
      float reach = length(u_size);
      vec2 gap = a_middle - u_hit;
      float distant = min(length(gap) / reach, 1.0);
      float blow = 1.0 - distant;
      // the cracks run first, then pieces let go, those nearest the blow first
      float age = max(u_time - 0.25 - distant * 0.3 - a_luck.x * 0.08, 0.0);
      vec3 axis = normalize(vec3(a_luck.y - 0.5, a_luck.z - 0.5, (a_luck.w - 0.5) * 0.3) + 0.001);
      mat3 turn = spin(axis, age * age * (1.0 + a_luck.w * ${number(FEEL.spin)}));
      // knocked out of the way of the blow and slowed by the air, then gravity takes over
      vec2 push = gap / max(length(gap), 1.0) * reach * ${number(FEEL.burst)} * (0.3 + blow) * (1.0 - exp(-3.0 * age));
      vec3 move = vec3(push * vec2(1.0, 0.5), reach * ${number(FEEL.lift)} * (0.3 + blow * a_luck.x) * min(age, 1.0));
      move.y += u_size.y * ${number(FEEL.gravity)} * age * age; // falling faster and faster
      vec3 p = vec3(a_middle, 0.0) + turn * vec3(a_corner - a_middle, 0.0) + move;
      if (u_shadow > 0.5) { p.xy += vec2(10.0, 18.0) + p.z * vec2(0.07, 0.12); p.z = 0.0; } // thrown onto the page behind
      vec2 middle = u_size * 0.5, at = (p.xy - middle) / middle;
      gl_Position = vec4(at.x, -at.y, 0.0, 1.0 - p.z / (reach * 1.1)); // perspective: nearer is bigger
      v_rest = a_corner;
      v_edge = a_edge;
      v_normal = turn * vec3(0.0, 0.0, 1.0);
      v_age = age;
    }`;

  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D u_art;
    uniform vec2 u_size, u_hit;
    uniform float u_time, u_shadow;
    varying vec2 v_rest, v_edge;
    varying vec3 v_normal;
    varying float v_age;

    void main() {
      // only the pane on screen breaks; what lies past its edges is not there
      if (v_rest.x < 0.0 || v_rest.y < 0.0 || v_rest.x > u_size.x || v_rest.y > u_size.y) discard;
      float loose = smoothstep(0.0, 0.16, v_age); // 0 while still part of the pane
      float gone = smoothstep(${number(SECONDS - .2)}, ${number(SECONDS)}, u_time); // only catches a straggler
      if (u_shadow > 0.5) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.2 * loose * (1.0 - gone) * smoothstep(0.0, 24.0, v_edge.x));
        return;
      }
      vec3 n = normalize(v_normal);
      if (n.z < 0.0) n = -n;
      float rim = (1.0 - smoothstep(0.0, 10.0, v_edge.x)) * loose; // the thick cut edge of a loose piece
      // refraction: the picture bends as a piece tilts, most at its edges, and the colours split a little
      vec2 bend = n.xy * (50.0 + rim * 50.0) / u_size;
      vec2 uv = v_rest / u_size;
      vec4 art = texture2D(u_art, uv + bend);
      art.r = texture2D(u_art, uv + bend * 1.15).r;
      art.b = texture2D(u_art, uv + bend * 0.85).b;
      // the blow frosts the pane over, so the app behind losing its blur goes unseen;
      // as a piece turns away it stops carrying the picture and reads as clearer glass
      float alpha = mix(max(art.a, 0.93 * smoothstep(0.0, 0.1, u_time)), 0.3, smoothstep(0.05, 0.6, v_age));
      // reflections: a window of light slides across each turning piece, and slanted ones mirror more
      float glint = smoothstep(0.8, 0.98, dot(reflect(vec3(0.0, 0.0, -1.0), n), normalize(vec3(-0.35, -0.55, 0.76))));
      float shine = loose * (glint * 0.65 + pow(1.0 - n.z, 2.0) * 0.5) + rim * 0.45;
      // cracks run outward from the blow: the spokes first, the rings joining them just after
      float away = distance(v_rest, u_hit);
      float spread = min(away / length(u_size), 1.0);
      float front = u_time * length(u_size) * mix(2.6, 4.5, v_edge.y);
      float cracked = (1.0 - smoothstep(front - 40.0, front, away)) * (1.0 - loose);
      // bold at the blow, hair-thin by the time they reach the corners
      float crack = cracked * (1.0 - smoothstep(0.3, 1.9 - spread * 1.2, v_edge.x)) * (1.0 - spread * 0.5);
      float shade = cracked * (1.0 - smoothstep(1.9, 4.8 - spread * 2.0, v_edge.x)) * (0.38 - spread * 0.24);
      float flash = exp(-away * away / 3600.0) * (1.0 - smoothstep(0.0, 0.22, u_time)) * step(0.01, u_time);
      vec3 colour = art.rgb * (1.0 - shade);
      alpha = max(alpha, shade);
      float white = min(crack + shine + flash * 0.85, 1.0);
      gl_FragColor = vec4(mix(colour * alpha, vec3(1.0), white), mix(alpha, 1.0, white)) * (1.0 - gone);
    }`;

  // The WebGL side is built while the pane just sits there, so nothing stalls at the moment of impact.
  let rig = null;
  const lose = gl => gl.getExtension('WEBGL_lose_context')?.loseContext(); // frees shaders, corners and picture at once
  function prepare() {
    if (rig || reduced) return rig;
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl');
    if (!gl) return null;
    canvas.id = 'shards';
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    let offset = 0;
    for (const [name, size] of [['a_corner', 2], ['a_middle', 2], ['a_luck', 4], ['a_edge', 2]]) {
      const slot = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 40, offset);
      offset += size * 4;
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // the shader's colours are already multiplied by alpha
    // one blank triangle: some drivers only finish compiling shaders at the first draw
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(30), gl.STATIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return rig = { canvas, gl, uniform: name => gl.getUniformLocation(program, name) };
  }

  // Breaks `art` (a picture of the pane) at `hit`. Returns false if this browser cannot draw it.
  function shatter(art, hit) {
    if (!prepare()) return false;
    const { canvas, gl, uniform } = rig;
    rig = null; // each break gets its own, thrown away afterwards
    const w = innerWidth, h = innerHeight, scale = sharpness();
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const data = pieces(hit, w, h);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    gl.uniform2f(uniform('u_size'), w, h);
    gl.uniform2f(uniform('u_hit'), ...hit);

    const time = uniform('u_time'), shadow = uniform('u_shadow');
    let seconds = 0, last = 0;
    const draw = () => {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(time, seconds);
      for (const pass of [1, 0]) { // shadows first, then the glass
        gl.uniform1f(shadow, pass);
        gl.drawArrays(gl.TRIANGLES, 0, data.length / 10);
      }
    };
    const frame = now => {
      // time moves with the frames drawn: a stalled frame slows the fall for a moment instead of making it jump
      if (last) seconds += Math.min(now - last, 33) / 1000;
      last = now;
      draw();
      if (seconds < SECONDS && canvas.isConnected) return requestAnimationFrame(frame);
      lose(gl);
      canvas.remove();
    };
    document.body.append(canvas);
    draw(); // the first frame matches the pane, so the swap cannot be seen
    requestAnimationFrame(frame);
    return true;
  }

  // While the glass is up, the app behind it is blurred and out of reach.
  function setBehind(behind) {
    document.documentElement.classList.toggle('behind-glass', behind);
    for (const el of [$('header'), $('main')]) el.inert = behind;
  }

  const paint = () => {
    paintGlass(pane, 1);
    slide();
  };

  globalThis.openLanding = () => {
    $('#shards')?.remove();
    landing.hidden = false;
    setBehind(true);
    paint();
    setTimeout(() => landing.hidden || prepare(), 200);
  };

  globalThis.closeLanding = () => {
    if (landing.hidden) return;
    landing.hidden = true;
    setBehind(false);
    if (rig) lose(rig.gl); // the glass was never broken
    rig = null;
    dispatchEvent(new Event('revealed')); // the start screen's particles can begin to move
  };

  function breakGlass(x, y) {
    if (landing.hidden) return;
    if (reduced) return closeLanding(); // no flying glass for anyone who asked for less motion
    const art = document.createElement('canvas'), ctx = paintGlass(art, sharpness());
    paintShine(ctx);
    paintWords(ctx);
    const broke = shatter(art, [x, y]);
    closeLanding();
    if (!broke) return;
    // a short, dying shake at the moment of impact, while the app settles into place behind the falling glass
    const shake = Array.from({ length: 24 }, (_, i) => {
      const t = i / 23, size = 9 * (1 - t) ** 2;
      return { translate: `${size * Math.sin(t * 21)}px ${size * .6 * Math.sin(t * 29)}px` };
    });
    const header = $('header'), main = $('main');
    for (const el of [$('#shards'), header, main]) el.animate(shake, 400);
    const settle = { duration: 800, delay: 120, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' };
    header.animate({ opacity: [.4, 1] }, settle);
    main.animate({ opacity: [.4, 1], scale: [.97, 1] }, settle);
  }

  landing.onclick = event => {
    if (event.detail) return breakGlass(event.clientX, event.clientY);
    const box = enter.getBoundingClientRect(); // pressed by keyboard: crack from the button
    breakGlass(box.x + box.width / 2, box.y + box.height / 2);
  };
  landing.addEventListener('wheel', event => {
    event.preventDefault();
    if (event.deltaY > 0) breakGlass(event.clientX, event.clientY);
  }, { passive: false });
  let touch = null;
  landing.addEventListener('touchstart', event => touch = event.touches[0], { passive: true });
  landing.addEventListener('touchmove', event => {
    event.preventDefault();
    if (touch && touch.clientY - event.touches[0].clientY > 30) breakGlass(touch.clientX, touch.clientY);
  }, { passive: false });
  addEventListener('keydown', event => {
    if (landing.hidden || !['ArrowDown', 'PageDown', ' '].includes(event.key) || event.target === enter) return;
    event.preventDefault();
    breakGlass(innerWidth / 2, innerHeight / 2);
  });

  const repaint = () => landing.hidden || paint();
  landing.addEventListener('pointermove', event => {
    if (reduced) return;
    shine = event.clientX / innerWidth;
    slide();
  });
  addEventListener('resize', repaint);
  addEventListener('themechange', repaint);
  openLanding();
})();
