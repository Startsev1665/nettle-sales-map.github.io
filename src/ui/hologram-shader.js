const VERTEX_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Domain-warped fluid hologram shader in Nettle palette (cyan / sapphire / emerald)
const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_mouse;
uniform float u_dark;
uniform float u_mix;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect * 1.9;
  vec2 m = (u_mouse - 0.5) * aspect * 0.55;

  float t = u_time * 0.22;
  vec2 q = vec2(
    fbm(p + vec2(t * 0.7, t * 0.4) - m * 0.4),
    fbm(p + vec2(5.2, 1.3) - vec2(t * 0.5, -t * 0.3))
  );
  vec2 r = vec2(
    fbm(p + 2.4 * q + vec2(1.7, 9.2) + t * 0.35),
    fbm(p + 2.4 * q + vec2(8.3, 2.8) - t * 0.28)
  );
  float f = fbm(p + 2.1 * r);

  // Mouse soft light caustics
  float dist = length((uv - u_mouse) * aspect);
  float mouseGlow = exp(-dist * 3.2) * 0.28;

  // Light theme: luminous pearl silk morphing between NettleDesk (emerald) and NettleBox (sapphire)
  vec3 lightBase = vec3(0.955, 0.980, 0.990);
  vec3 lightCyan = vec3(0.56, 0.89, 0.95);
  vec3 lightBlue = vec3(0.60, 0.78, 0.99);
  vec3 lightMint = vec3(0.56, 0.94, 0.79);
  vec3 lightPrimary = mix(lightMint, lightBlue, u_mix);
  vec3 lightSecondary = mix(lightBlue, lightMint, u_mix);

  vec3 cLight = mix(lightBase, lightCyan, smoothstep(0.28, 0.76, f) * 0.78);
  cLight = mix(cLight, lightPrimary, smoothstep(0.32, 0.82, r.x) * 0.68);
  cLight = mix(cLight, lightSecondary, smoothstep(0.48, 0.90, q.y) * 0.28);
  cLight += vec3(0.08, 0.14, 0.16) * mouseGlow;

  // Dark theme: deep obsidian navy morphing between NettleDesk (emerald) and NettleBox (sapphire)
  vec3 darkBase = vec3(0.055, 0.095, 0.125);
  vec3 darkCyan = vec3(0.04, 0.48, 0.58);
  vec3 darkBlue = vec3(0.10, 0.34, 0.76);
  vec3 darkMint = vec3(0.04, 0.58, 0.38);
  vec3 darkPrimary = mix(darkMint, darkBlue, u_mix);
  vec3 darkSecondary = mix(darkBlue, darkMint, u_mix);

  vec3 cDark = mix(darkBase, darkCyan, smoothstep(0.30, 0.82, f) * 0.68);
  cDark = mix(cDark, darkPrimary, smoothstep(0.30, 0.80, r.x) * 0.74);
  cDark = mix(cDark, darkSecondary, smoothstep(0.48, 0.90, q.y) * 0.32);
  cDark += vec3(0.18, 0.58, 0.68) * mouseGlow;

  vec3 color = mix(cLight, cDark, u_dark);
  gl_FragColor = vec4(color, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function mountHologramShader(canvas, { theme = 'light' } = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return { setTheme() {}, setProductMix() {}, destroy() {} };
  }

  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) {
    canvas.classList.add('shader-fallback');
    return { setTheme() {}, setProductMix() {}, destroy() {} };
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) {
    canvas.classList.add('shader-fallback');
    return { setTheme() {}, setProductMix() {}, destroy() {} };
  }

  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    canvas.classList.add('shader-fallback');
    return { setTheme() {}, setProductMix() {}, destroy() {} };
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(program, 'a_pos');
  const uTime = gl.getUniformLocation(program, 'u_time');
  const uRes = gl.getUniformLocation(program, 'u_res');
  const uMouse = gl.getUniformLocation(program, 'u_mouse');
  const uDark = gl.getUniformLocation(program, 'u_dark');
  const uMix = gl.getUniformLocation(program, 'u_mix');

  let darkTarget = theme === 'dark' ? 1 : 0;
  let darkCurrent = darkTarget;
  let mixTarget = 0.5;
  let mixCurrent = 0.5;
  let mouseX = 0.65, mouseY = 0.35;
  let targetMouseX = 0.65, targetMouseY = 0.35;
  let frameId = null;
  let lastDraw = 0;
  let cachedW = 0, cachedH = 0;
  let visible = typeof IntersectionObserver !== 'function';
  let destroyed = false;
  const start = performance.now();
  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const FRAME_INTERVAL = 32; // ~30fps cap

  function measure(rect) {
    const r = rect || canvas.getBoundingClientRect();
    if (!r.width || !r.height) {
      cachedW = 0;
      cachedH = 0;
      return false;
    }
    const scale = Math.min(window.devicePixelRatio || 1, 1.15);
    cachedW = Math.max(2, Math.round(r.width * scale));
    cachedH = Math.max(2, Math.round(r.height * scale));
    if (canvas.width !== cachedW || canvas.height !== cachedH) {
      canvas.width = cachedW;
      canvas.height = cachedH;
    }
    return true;
  }

  function draw(now) {
    frameId = null;
    if (destroyed || !visible || document.hidden) return;
    if (!cachedW || !cachedH) {
      if (!measure()) return;
    }

    if (now - lastDraw < FRAME_INTERVAL && !reduced()) {
      frameId = requestAnimationFrame(draw);
      return;
    }
    lastDraw = now;

    darkCurrent += (darkTarget - darkCurrent) * 0.14;
    mixCurrent += (mixTarget - mixCurrent) * 0.1;
    mouseX += (targetMouseX - mouseX) * 0.12;
    mouseY += (targetMouseY - mouseY) * 0.12;

    gl.viewport(0, 0, cachedW, cachedH);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.uniform1f(uTime, (now - start) * 0.001);
    gl.uniform2f(uRes, cachedW, cachedH);
    gl.uniform2f(uMouse, mouseX, 1.0 - mouseY);
    gl.uniform1f(uDark, darkCurrent);
    gl.uniform1f(uMix, mixCurrent);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (!reduced()) {
      frameId = requestAnimationFrame(draw);
    }
  }

  function schedule() {
    if (!destroyed && !frameId && visible && !document.hidden) {
      frameId = requestAnimationFrame(draw);
    }
  }

  const host = canvas.parentElement;
  const controller = new AbortController();
  host?.addEventListener('pointermove', event => {
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    targetMouseX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    targetMouseY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  }, { passive: true, signal: controller.signal });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) schedule();
  }, { signal: controller.signal });

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => {
        const entry = entries[0];
        if (entry && measure(entry.contentRect)) schedule();
      })
    : null;
  ro?.observe(canvas);

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        visible = entries.some(e => e.isIntersecting);
        if (visible) {
          measure();
          schedule();
        }
      })
    : null;
  io?.observe(canvas);

  if (visible) {
    measure();
    schedule();
  }

  return {
    setTheme(nextTheme) {
      darkTarget = nextTheme === 'dark' ? 1 : 0;
      if (reduced()) darkCurrent = darkTarget;
      schedule();
    },
    setProductMix(ratio) {
      mixTarget = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0.5;
      if (reduced()) mixCurrent = mixTarget;
      schedule();
    },
    destroy() {
      destroyed = true;
      if (frameId) cancelAnimationFrame(frameId);
      controller.abort();
      ro?.disconnect();
      io?.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}
