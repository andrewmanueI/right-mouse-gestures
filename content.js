(() => {
  "use strict";

  const START_THRESHOLD = 10;
  const SEGMENT_THRESHOLD = 22;
  const MIN_GESTURE_DISTANCE = 22;
  const MAX_GESTURE_SEGMENTS = 3;
  const START_THRESHOLD_SQUARED = START_THRESHOLD * START_THRESHOLD;
  const MIN_GESTURE_DISTANCE_SQUARED = MIN_GESTURE_DISTANCE * MIN_GESTURE_DISTANCE;
  const SPINE_SPACING_SQUARED = 25;
  const MAX_SPINE_POINTS = 600;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MENU_ON_PRESS = /Linux|Mac/.test(navigator.platform) && !/Android|iPhone|iPad/.test(navigator.userAgent);

  let displaySettings = {
    showTrail: true,
    showGestureName: true,
    theme: "auto",
    hudSize: "medium",
    trailColor: "#FFD60A",
    trailStyle: "smooth",
    trailWidth: 3.6
  };
  let trailRgb = [255, 214, 10];
  let gestureMap = toGestureMap(DEFAULT_GESTURES);
  const darkSchemeQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function parseHexRgb(hex) {
    if (typeof hex !== "string") return [255, 214, 10];
    const clean = hex.trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [255, 214, 10];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }

  function applyTrailStyleToCtx(ctx) {
    const w = Number(displaySettings.trailWidth) || 3.6;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (displaySettings.trailStyle === "dashed") {
      ctx.setLineDash([w * 2.5, w * 2.1]);
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
    } else if (displaySettings.trailStyle === "glow") {
      ctx.setLineDash([]);
      ctx.shadowColor = `rgba(${trailRgb[0]}, ${trailRgb[1]}, ${trailRgb[2]}, 0.55)`;
      ctx.shadowBlur = Math.max(6, w * 2.4);
    } else {
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
    }
  }

  function resolveHudTheme() {
    if (displaySettings.theme === "dark") return "dark";
    if (displaySettings.theme === "light") return "light";
    return darkSchemeQuery && darkSchemeQuery.matches ? "dark" : "light";
  }

  let settingsRequested = false;
  let hudFontLoaded = false;

  function ensureHudFont() {
    if (hudFontLoaded || typeof FontFace === "undefined") return;
    hudFontLoaded = true;
    try {
      const url = chrome.runtime.getURL("fonts/InterVariable.woff2");
      const face = new FontFace("RMGInter", `url(${url}) format("woff2")`, {
        weight: "100 900",
        style: "normal",
        display: "swap"
      });
      document.fonts.add(face);
      face.load().catch(() => {});
    } catch (error) {}
  }

  function loadSettings() {
    if (settingsRequested) return;
    settingsRequested = true;
    ensureHudFont();

    chrome.storage.sync.get(
      {
        gestures: DEFAULT_GESTURES,
        showTrail: true,
        showGestureName: true,
        theme: "auto",
        hudSize: "medium",
        trailColor: "#FFD60A",
        trailStyle: "smooth",
        trailWidth: 3.6
      },
      (result) => {
        displaySettings = {
          showTrail: result.showTrail,
          showGestureName: result.showGestureName,
          theme: result.theme || "auto",
          hudSize: result.hudSize || "medium",
          trailColor: result.trailColor || "#FFD60A",
          trailStyle: result.trailStyle || "smooth",
          trailWidth: Number(result.trailWidth) || 3.6
        };
        trailRgb = parseHexRgb(displaySettings.trailColor);
        gestureMap = toGestureMap(result.gestures);
        if (trail) {
          trail.hud.dataset.theme = resolveHudTheme();
          trail.hud.dataset.size = displaySettings.hudSize;
          applyTrailStyleToCtx(trail.ctx);
        }
      }
    );

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      if (changes.gestures) gestureMap = toGestureMap(changes.gestures.newValue);
      if (changes.showTrail) {
        displaySettings.showTrail = changes.showTrail.newValue;
        if (trail) {
          trail.canvas.style.display = displaySettings.showTrail ? "" : "none";
        }
      }
      if (changes.showGestureName) {
        displaySettings.showGestureName = changes.showGestureName.newValue;
        if (trail) {
          trail.renderedAction = undefined;
          if (displaySettings.showGestureName) updateTrailLabel();
          else hideLabel();
        }
      }
      if (changes.theme) {
        displaySettings.theme = changes.theme.newValue || "auto";
        if (trail) trail.hud.dataset.theme = resolveHudTheme();
      }
      if (changes.hudSize) {
        displaySettings.hudSize = changes.hudSize.newValue || "medium";
        if (trail) trail.hud.dataset.size = displaySettings.hudSize;
      }
      if (changes.trailColor) {
        displaySettings.trailColor = changes.trailColor.newValue || "#FFD60A";
        trailRgb = parseHexRgb(displaySettings.trailColor);
        if (trail) applyTrailStyleToCtx(trail.ctx);
      }
      if (changes.trailStyle) {
        displaySettings.trailStyle = changes.trailStyle.newValue || "smooth";
        if (trail) applyTrailStyleToCtx(trail.ctx);
      }
      if (changes.trailWidth) {
        displaySettings.trailWidth = Number(changes.trailWidth.newValue) || 3.6;
        if (trail) applyTrailStyleToCtx(trail.ctx);
      }
    });
  }

  let gesture = null;
  let suppressNextContextMenu = false;
  const DOUBLE_CLICK_MS = 400;
  let lastPlainClickTime = 0;
  let suppressNextAuxClick = false;
  let trail = null;
  let fadingOverlay = null;
  let trailRemovalTimer = null;

  const HOST_CSS = [
    "all:initial",
    "position:fixed",
    "inset:0",
    "z-index:2147483647",
    "pointer-events:none",
    "overflow:hidden",
    "contain:layout paint style"
  ].join(";");

  const ACTION_ICONS = {
    "back": {
      anim: "mg-anim-left",
      svg: '<path class="mg-chv mg-c3" d="M16 7.5L9 15l7 7.5"/><path class="mg-chv mg-c2" d="M24.5 7.5L17.5 15l7 7.5"/><path class="mg-chv mg-c1" d="M33 7.5L26 15l7 7.5"/>'
    },
    "forward": {
      anim: "mg-anim-right",
      svg: '<path class="mg-chv mg-c1" d="M11 7.5L18 15l-7 7.5"/><path class="mg-chv mg-c2" d="M19.5 7.5L26.5 15l-7 7.5"/><path class="mg-chv mg-c3" d="M28 7.5L35 15l-7 7.5"/>'
    },
    "scroll-left": {
      anim: "mg-anim-left",
      svg: '<path class="mg-chv mg-c2" d="M18.5 7.5L11 15l7.5 7.5"/><path class="mg-chv mg-c1" d="M29.5 7.5L22 15l7.5 7.5"/>'
    },
    "scroll-right": {
      anim: "mg-anim-right",
      svg: '<path class="mg-chv mg-c1" d="M14.5 7.5L22 15l-7.5 7.5"/><path class="mg-chv mg-c2" d="M25.5 7.5L33 15l-7.5 7.5"/>'
    },
    "scroll-up": {
      anim: "mg-anim-up",
      svg: '<path class="mg-chv mg-c2" d="M14.5 13.5L22 6.5l7.5 7"/><path class="mg-chv mg-c1" d="M14.5 22.5L22 15.5l7.5 7"/>'
    },
    "scroll-down": {
      anim: "mg-anim-down",
      svg: '<path class="mg-chv mg-c1" d="M14.5 7.5L22 14.5l7.5-7"/><path class="mg-chv mg-c2" d="M14.5 16.5L22 23.5l7.5-7"/>'
    },
    "scroll-top": {
      anim: "mg-anim-up",
      svg: '<path d="M13 5.5h18"/><path d="M22 24.5V10.5"/><path class="mg-chv mg-c1" d="M15.5 16.5L22 10l6.5 6.5"/>'
    },
    "scroll-bottom": {
      anim: "mg-anim-down",
      svg: '<path d="M13 24.5h18"/><path d="M22 5.5v14"/><path class="mg-chv mg-c1" d="M15.5 13.5L22 20l6.5-6.5"/>'
    },
    "close-tab": {
      anim: "mg-anim-pulse",
      svg: '<path d="M15.5 8.5l13 13"/><path d="M28.5 8.5l-13 13"/>'
    },
    "close-tabs-left": {
      anim: "mg-anim-left",
      svg: '<path d="M31 6.5v17"/><path class="mg-chv mg-c1" d="M24 10l-9.5 10"/><path class="mg-chv mg-c2" d="M14.5 10l9.5 10"/>'
    },
    "close-tabs-right": {
      anim: "mg-anim-right",
      svg: '<path d="M13 6.5v17"/><path class="mg-chv mg-c1" d="M20 10l9.5 10"/><path class="mg-chv mg-c2" d="M29.5 10L20 20"/>'
    },
    "close-other-tabs": {
      anim: "mg-anim-pulse",
      svg: '<rect x="12" y="5" width="20" height="20" rx="5"/><path d="M18.2 11.2l7.6 7.6"/><path d="M25.8 11.2l-7.6 7.6"/>'
    },
    "reopen-tab": {
      anim: "mg-anim-undo",
      svg: '<path d="M14 12.5h11a5.5 5.5 0 0 1 0 11h-6.5"/><path d="M18.5 7.5L13 12.5l5.5 5"/>'
    },
    "new-tab": {
      anim: "mg-anim-pulse",
      svg: '<path d="M22 7.5v15"/><path d="M14.5 15h15"/>'
    },
    "reload": {
      anim: "mg-anim-spin",
      svg: '<path d="M29.8 15a7.8 7.8 0 1 1-2.3-5.5L30.5 12"/><path d="M30.5 6.8V12h-5.2"/>'
    },
    "reload-bypass-cache": {
      anim: "mg-anim-spin",
      svg: '<path d="M29.5 12.5a7.8 7.8 0 0 0-14.2-1.8"/><path d="M29.8 7.5v5.2h-5.2"/><path d="M14.5 17.5a7.8 7.8 0 0 0 14.2 1.8"/><path d="M14.2 22.5v-5.2h5.2"/>'
    },
    "duplicate-tab": {
      anim: "mg-anim-pulse",
      svg: '<rect x="19" y="10" width="12.5" height="12.5" rx="3.2"/><path d="M15.5 18.5h-1.2a2.8 2.8 0 0 1-2.8-2.8V8.8A2.8 2.8 0 0 1 14.3 6h6.9A2.8 2.8 0 0 1 24 8.8v1.2"/>'
    }
  };

  const SHADOW_CSS = `
    :host {
      --mg-spring-pop: linear(
        0, 0.011, 0.043, 0.094, 0.16, 0.237, 0.321, 0.409, 0.497, 0.583,
        0.665, 0.74, 0.808, 0.868, 0.919, 0.961, 0.994, 1.019, 1.036, 1.046,
        1.05, 1.049, 1.044, 1.037, 1.028, 1.019, 1.01, 1.002, 0.996, 0.992,
        0.99, 0.989, 0.99, 0.992, 0.994, 0.996, 0.998, 1, 1.001, 1.001, 1.001, 1
      );
      --mg-ease-exit: cubic-bezier(0.22, 1, 0.36, 1);
      --mg-font: "RMGInter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", system-ui, sans-serif;
    }

    .mg-canvas {
      display: block;
      position: fixed;
      top: 0;
      left: 0;
      transition: opacity 150ms var(--mg-ease-exit);
    }

    .mg-canvas.mg-fade {
      opacity: 0;
    }

    .mg-hud {
      position: fixed;
      left: 50%;
      bottom: 36px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-width: 164px;
      max-width: min(320px, calc(100vw - 32px));
      padding: 20px 28px 18px;
      text-align: center;
      border-radius: 28px;
      corner-shape: squircle;
      background: rgba(255, 255, 255, 0.72);
      -webkit-backdrop-filter: blur(6px) saturate(150%);
      backdrop-filter: blur(6px) saturate(150%);
      box-shadow: inset 0 0 0 1.25px rgba(15, 23, 42, 0.12);
      color: #111318;
      font-family: var(--mg-font);
      font-optical-sizing: auto;
      font-feature-settings: "cv02", "cv03", "cv04", "cv11";
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: optimizeLegibility;
      opacity: 0;
      transform: translate3d(-50%, 14px, 0) scale(0.88);
      pointer-events: none;
      visibility: hidden;
      transition:
        transform 360ms var(--mg-spring-pop),
        opacity 150ms ease-out,
        visibility 0s linear 180ms;
    }

    .mg-hud[data-size="small"] {
      bottom: 30px;
      gap: 6px;
      min-width: 128px;
      padding: 15px 22px 14px;
      border-radius: 24px;
    }

    .mg-hud[data-size="large"] {
      bottom: 42px;
      gap: 10px;
      min-width: 206px;
      padding: 24px 36px 22px;
      border-radius: 34px;
    }

    .mg-hud[data-theme="dark"] {
      background: rgba(10, 27, 50, 0.62);
      -webkit-backdrop-filter: blur(6px) saturate(150%);
      backdrop-filter: blur(6px) saturate(150%);
      box-shadow: inset 0 0 0 1.25px rgba(255, 255, 255, 0.16);
      color: #ffffff;
    }

    .mg-hud.mg-visible {
      visibility: visible;
      opacity: 1;
      transform: translate3d(-50%, 0, 0) scale(1);
      transition:
        transform 380ms var(--mg-spring-pop),
        opacity 150ms ease-out,
        visibility 0s linear 0s;
    }

    .mg-hud.mg-pulse {
      animation: mg-spring-bump 260ms var(--mg-spring-pop);
    }

    @keyframes mg-spring-bump {
      0% { transform: translate3d(-50%, 0, 0) scale(0.94); }
      100% { transform: translate3d(-50%, 0, 0) scale(1); }
    }

    .mg-hud.mg-exit {
      visibility: visible;
      opacity: 0;
      transform: translate3d(-50%, 8px, 0) scale(0.92);
      transition:
        transform 180ms var(--mg-ease-exit),
        opacity 160ms var(--mg-ease-exit);
    }

    .mg-icon {
      display: block;
      width: 50px;
      height: 34px;
      overflow: visible;
      stroke: currentColor;
      stroke-width: 2.3;
      stroke-linecap: round;
      stroke-linejoin: round;
      fill: none;
    }

    .mg-hud[data-size="small"] .mg-icon {
      width: 40px;
      height: 28px;
    }

    .mg-hud[data-size="large"] .mg-icon {
      width: 60px;
      height: 40px;
    }

    .mg-chv {
      animation: mg-runway-wave 920ms cubic-bezier(0.4, 0, 0.2, 1) infinite;
    }
    .mg-c1 { animation-delay: 0ms; }
    .mg-c2 { animation-delay: 140ms; }
    .mg-c3 { animation-delay: 280ms; }

    @keyframes mg-runway-wave {
      0%, 100% { opacity: 0.3; }
      42% { opacity: 1; }
      72% { opacity: 0.42; }
    }

    .mg-anim-right {
      animation: mg-bounce-right 920ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-bounce-right {
      0%, 100% { transform: translate3d(-2px, 0, 0); }
      48% { transform: translate3d(5px, 0, 0); }
    }

    .mg-anim-left {
      animation: mg-bounce-left 920ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-bounce-left {
      0%, 100% { transform: translate3d(2px, 0, 0); }
      48% { transform: translate3d(-5px, 0, 0); }
    }

    .mg-anim-up {
      animation: mg-bounce-up 920ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-bounce-up {
      0%, 100% { transform: translate3d(0, 2px, 0); }
      48% { transform: translate3d(0, -4.5px, 0); }
    }

    .mg-anim-down {
      animation: mg-bounce-down 920ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-bounce-down {
      0%, 100% { transform: translate3d(0, -2px, 0); }
      48% { transform: translate3d(0, 4.5px, 0); }
    }

    .mg-anim-spin {
      transform-origin: center;
      animation: mg-spin 1200ms cubic-bezier(0.45, 0.05, 0.25, 1) infinite;
    }
    @keyframes mg-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    .mg-anim-undo {
      transform-origin: center;
      animation: mg-undo-nudge 960ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-undo-nudge {
      0%, 100% { transform: rotate(0deg); }
      45% { transform: rotate(-22deg); }
    }

    .mg-anim-pulse {
      transform-origin: center;
      animation: mg-gentle-pulse 960ms cubic-bezier(0.38, 0, 0.22, 1) infinite;
    }
    @keyframes mg-gentle-pulse {
      0%, 100% { transform: scale(1); }
      48% { transform: scale(1.1); }
    }

    .mg-label {
      font-size: 17px;
      font-weight: 600;
      line-height: 1.2;
      letter-spacing: -0.024em;
      white-space: nowrap;
    }

    .mg-hud[data-size="small"] .mg-label {
      font-size: 15px;
    }

    .mg-hud[data-size="large"] .mg-label {
      font-size: 19.5px;
    }

    @media (prefers-reduced-motion: reduce) {
      .mg-hud,
      .mg-hud.mg-visible,
      .mg-hud.mg-exit {
        transition: opacity 150ms ease;
        transform: translate3d(-50%, 0, 0);
        animation: none;
      }
      .mg-icon,
      .mg-chv {
        animation: none !important;
      }
    }
  `;

  function rgbaTrail(alpha) {
    return `rgba(${trailRgb[0]}, ${trailRgb[1]}, ${trailRgb[2]}, ${alpha})`;
  }

  function makeStartGradient(ctx, x0, y0, x1, y1, fadeLen) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist < 1) return displaySettings.trailColor;
    const stop = Math.min(1, Math.max(0.02, fadeLen / dist));
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, rgbaTrail(0));
    grad.addColorStop(stop, rgbaTrail(1));
    if (stop < 1) grad.addColorStop(1, rgbaTrail(1));
    return grad;
  }

  function makeHeadGradient(ctx, x0, y0, x1, y1, fadeLen) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist < 1) return displaySettings.trailColor;
    const solidEnd = Math.max(0, 1 - Math.min(1, fadeLen / dist));
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, rgbaTrail(1));
    if (solidEnd > 0) grad.addColorStop(solidEnd, rgbaTrail(1));
    grad.addColorStop(1, rgbaTrail(0));
    return grad;
  }

  function makeBothEndsGradient(ctx, x0, y0, x1, y1, startFade, headFade) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist < 1) return displaySettings.trailColor;
    const sStop = Math.min(0.45, Math.max(0.02, startFade / dist));
    const hStop = Math.max(sStop, 1 - Math.min(0.55, headFade / dist));
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, rgbaTrail(0));
    grad.addColorStop(sStop, rgbaTrail(1));
    if (hStop > sStop) grad.addColorStop(hStop, rgbaTrail(1));
    grad.addColorStop(1, rgbaTrail(0));
    return grad;
  }

  function strokeSplineSlice(ctx, pts, curX, curY, fromIdx, toIdx, strokeStyle) {
    const len = pts.length;
    const startX = fromIdx === 1 ? pts[0].x : (pts[fromIdx - 1].x + pts[fromIdx].x) * 0.5;
    const startY = fromIdx === 1 ? pts[0].y : (pts[fromIdx - 1].y + pts[fromIdx].y) * 0.5;

    ctx.strokeStyle = strokeStyle;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    for (let k = fromIdx; k <= toIdx; k++) {
      const endX = k === len - 1 ? curX : (pts[k].x + pts[k + 1].x) * 0.5;
      const endY = k === len - 1 ? curY : (pts[k].y + pts[k + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[k].x, pts[k].y, endX, endY);
    }
    ctx.stroke();
  }

  function renderTrail() {
    if (!trail) return;
    trail.rafId = 0;
    if (!displaySettings.showTrail) return;

    const { ctx, points, curX, curY } = trail;
    const pad = Math.ceil((Number(displaySettings.trailWidth) || 3.6) * 4 + 14);
    const clearX = Math.max(0, Math.floor(trail.minX - pad));
    const clearY = Math.max(0, Math.floor(trail.minY - pad));
    const clearW = Math.ceil(trail.maxX - trail.minX + pad * 2);
    const clearH = Math.ceil(trail.maxY - trail.minY + pad * 2);
    ctx.clearRect(clearX, clearY, clearW, clearH);

    const len = points.length;
    const last = points[len - 1];
    const totalLen = last.d + Math.hypot(curX - last.x, curY - last.y);
    if (totalLen < 1) return;

    const startFadeLen = Math.min(28, Math.max(4, totalLen * 0.05));
    const headFadeLen = Math.min(34, Math.max(10, totalLen * 0.14));

    if (len === 1) {
      ctx.strokeStyle = makeBothEndsGradient(ctx, points[0].x, points[0].y, curX, curY, startFadeLen, headFadeLen);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      ctx.lineTo(curX, curY);
      ctx.stroke();
      return;
    }

    let startSplit = len - 1;
    for (let k = 1; k < len; k++) {
      if (points[k].d >= startFadeLen) {
        startSplit = k;
        break;
      }
    }

    const headThreshold = totalLen - headFadeLen;
    let headStart = 1;
    for (let k = len - 1; k >= 1; k--) {
      if (points[k].d <= headThreshold) {
        headStart = Math.min(len - 1, k + 1);
        break;
      }
    }

    if (startSplit >= headStart) {
      const grad = makeBothEndsGradient(ctx, points[0].x, points[0].y, curX, curY, startFadeLen, headFadeLen);
      strokeSplineSlice(ctx, points, curX, curY, 1, len - 1, grad);
      return;
    }

    const tailEndX = (points[startSplit].x + points[startSplit + 1].x) * 0.5;
    const tailEndY = (points[startSplit].y + points[startSplit + 1].y) * 0.5;
    const tailGrad = makeStartGradient(ctx, points[0].x, points[0].y, tailEndX, tailEndY, startFadeLen);
    strokeSplineSlice(ctx, points, curX, curY, 1, startSplit, tailGrad);

    if (startSplit + 1 <= headStart - 1) {
      strokeSplineSlice(ctx, points, curX, curY, startSplit + 1, headStart - 1, displaySettings.trailColor);
    }

    const headStartX = (points[headStart - 1].x + points[headStart].x) * 0.5;
    const headStartY = (points[headStart - 1].y + points[headStart].y) * 0.5;
    const headGrad = makeHeadGradient(ctx, headStartX, headStartY, curX, curY, headFadeLen);
    strokeSplineSlice(ctx, points, curX, curY, headStart, len - 1, headGrad);
  }

  function scheduleTrailRender() {
    if (!trail || trail.rafId) return;
    trail.rafId = requestAnimationFrame(renderTrail);
  }

  function createTrail(startX, startY, curX, curY) {
    removeTrail();

    const root = document.documentElement || document.body;
    if (!root) return;

    const overlay = document.createElement("div");
    overlay.style.cssText = HOST_CSS;

    const shadowRoot = overlay.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = SHADOW_CSS;
    shadowRoot.appendChild(styleEl);

    const canvas = document.createElement("canvas");
    canvas.className = "mg-canvas";
    canvas.style.display = displaySettings.showTrail ? "" : "none";

    const hud = document.createElement("div");
    hud.className = "mg-hud";
    hud.dataset.theme = resolveHudTheme();
    hud.dataset.size = displaySettings.hudSize || "medium";

    const iconSvg = document.createElementNS(SVG_NS, "svg");
    iconSvg.setAttribute("class", "mg-icon");
    iconSvg.setAttribute("viewBox", "0 0 44 30");

    const labelText = document.createElement("span");
    labelText.className = "mg-label";

    hud.appendChild(iconSvg);
    hud.appendChild(labelText);

    shadowRoot.appendChild(canvas);
    shadowRoot.appendChild(hud);
    root.appendChild(overlay);

    const rect = overlay.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));

    canvas.width = pixelW;
    canvas.height = pixelH;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      overlay.remove();
      return;
    }

    ctx.setTransform(pixelW / cssW, 0, 0, pixelH / cssH, 0, 0);
    ctx.imageSmoothingEnabled = true;
    applyTrailStyleToCtx(ctx);

    const sx = startX - rect.left;
    const sy = startY - rect.top;
    const cx = curX - rect.left;
    const cy = curY - rect.top;

    trail = {
      overlay,
      canvas,
      ctx,
      hud,
      iconSvg,
      labelText,
      offsetX: rect.left,
      offsetY: rect.top,
      points: [{ x: sx, y: sy, d: 0 }],
      curX: cx,
      curY: cy,
      minX: Math.min(sx, cx),
      minY: Math.min(sy, cy),
      maxX: Math.max(sx, cx),
      maxY: Math.max(sy, cy),
      rafId: 0,
      renderedAction: null,
      hudShown: false
    };

    const segDist = Math.hypot(cx - sx, cy - sy);
    if (segDist * segDist >= SPINE_SPACING_SQUARED) {
      trail.points.push({ x: cx, y: cy, d: segDist });
    }
    renderTrail();
  }

  function updateTrailFromEvent(event) {
    if (!trail) return;
    const coalesced = typeof event.getCoalescedEvents === "function"
      ? event.getCoalescedEvents()
      : null;
    const list = coalesced && coalesced.length ? coalesced : [event];

    let changed = false;
    let pts = trail.points;
    let last = pts[pts.length - 1];

    for (let i = 0; i < list.length; i++) {
      const px = list[i].clientX - trail.offsetX;
      const py = list[i].clientY - trail.offsetY;
      if (px === trail.curX && py === trail.curY) continue;

      trail.curX = px;
      trail.curY = py;
      if (px < trail.minX) trail.minX = px;
      if (py < trail.minY) trail.minY = py;
      if (px > trail.maxX) trail.maxX = px;
      if (py > trail.maxY) trail.maxY = py;
      changed = true;

      const dx = px - last.x;
      const dy = py - last.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= SPINE_SPACING_SQUARED) {
        if (pts.length >= MAX_SPINE_POINTS) {
          const reduced = [pts[0]];
          for (let j = 2; j < pts.length; j += 2) {
            reduced.push(pts[j]);
          }
          if (reduced[reduced.length - 1] !== last) reduced.push(last);
          pts = reduced;
          trail.points = reduced;
        }
        last = { x: px, y: py, d: last.d + Math.sqrt(distSq) };
        pts.push(last);
      }
    }

    if (changed) scheduleTrailRender();
  }

  function hideLabel() {
    if (!trail) return;
    trail.hud.classList.remove("mg-visible", "mg-pulse");
    trail.hudShown = false;
  }

  function updateTrailLabel() {
    if (!trail || !displaySettings.showGestureName || !gesture) return;

    const action = gesture.matchedAction || null;
    if (action === trail.renderedAction) return;
    trail.renderedAction = action;

    const name = action ? ACTION_LABELS[action] : null;
    if (!name) {
      hideLabel();
      return;
    }

    const iconDef = ACTION_ICONS[action] || {
      anim: "mg-anim-pulse",
      svg: '<circle cx="20" cy="14" r="4"/>'
    };

    trail.labelText.textContent = name;
    trail.iconSvg.setAttribute("class", `mg-icon ${iconDef.anim}`);
    trail.iconSvg.innerHTML = iconDef.svg;

    if (!trail.hudShown) {
      trail.hudShown = true;
      requestAnimationFrame(() => {
        if (trail && trail.hudShown) {
          trail.hud.classList.add("mg-visible");
        }
      });
    } else {
      trail.hud.classList.remove("mg-pulse");
      void trail.hud.offsetWidth;
      trail.hud.classList.add("mg-pulse");
    }
  }

  function removeTrail(fade = false) {
    if (trailRemovalTimer) {
      clearTimeout(trailRemovalTimer);
      trailRemovalTimer = null;
    }
    if (fadingOverlay) {
      fadingOverlay.remove();
      fadingOverlay = null;
    }
    if (!trail) return;

    if (trail.rafId) {
      cancelAnimationFrame(trail.rafId);
      trail.rafId = 0;
    }

    const currentTrail = trail;
    trail = null;
    if (fade) {
      fadingOverlay = currentTrail.overlay;
      currentTrail.canvas.classList.add("mg-fade");
      if (currentTrail.hudShown) {
        currentTrail.hud.classList.remove("mg-visible", "mg-pulse");
        currentTrail.hud.classList.add("mg-exit");
      }
      trailRemovalTimer = setTimeout(() => {
        if (fadingOverlay) {
          fadingOverlay.remove();
          fadingOverlay = null;
        }
        trailRemovalTimer = null;
      }, 200);
    } else {
      currentTrail.overlay.remove();
    }
  }

  function directionFor(dx, dy) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SEGMENT_THRESHOLD) {
      return null;
    }

    if (Math.abs(dx) > Math.abs(dy) * 1.25) {
      return dx > 0 ? "R" : "L";
    }
    if (Math.abs(dy) > Math.abs(dx) * 1.25) {
      return dy > 0 ? "D" : "U";
    }
    return Math.abs(dx) >= Math.abs(dy)
      ? (dx > 0 ? "R" : "L")
      : (dy > 0 ? "D" : "U");
  }

  function addDirection(direction) {
    if (!direction || !gesture) return false;
    const last = gesture.directions[gesture.directions.length - 1];
    if (direction !== last && gesture.directions.length < MAX_GESTURE_SEGMENTS) {
      gesture.directions.push(direction);
      return true;
    }
    return false;
  }

  function recognizedGesture() {
    if (!gesture || gesture.distanceSquared < MIN_GESTURE_DISTANCE_SQUARED) return null;
    return gestureMap[gesture.directions.join("")] || null;
  }

  function sendAction(action, attempt = 0) {
    let pending;
    try {
      pending = chrome.runtime.sendMessage({ action });
    } catch (error) {
      pending = Promise.reject(error);
    }

    Promise.resolve(pending).then(
      (response) => { if (!response?.ok) retryAction(action, attempt); },
      () => retryAction(action, attempt)
    );
  }

  const RETRY_DELAYS = [100, 200, 400, 800];

  function retryAction(action, attempt) {
    const delay = RETRY_DELAYS[attempt];
    if (delay !== undefined) setTimeout(() => sendAction(action, attempt + 1), delay);
  }

  function warmServiceWorker() {
    if (!gesture || gesture.warmed) return;
    gesture.warmed = true;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ action: "wake" })).catch(() => {});
    } catch (error) {}
  }

  function execute(action) {
    if (action === "back") {
      window.history.back();
    } else if (action === "forward") {
      window.history.forward();
    } else if (action === "scroll-up") {
      window.scrollBy({ top: -Math.round(window.innerHeight * .8), behavior: "smooth" });
    } else if (action === "scroll-down") {
      window.scrollBy({ top: Math.round(window.innerHeight * .8), behavior: "smooth" });
    } else if (action === "scroll-left") {
      window.scrollBy({ left: -Math.round(window.innerWidth * .8), behavior: "smooth" });
    } else if (action === "scroll-right") {
      window.scrollBy({ left: Math.round(window.innerWidth * .8), behavior: "smooth" });
    } else if (action === "scroll-top") {
      window.scrollTo({ top: 0, left: window.scrollX, behavior: "smooth" });
    } else if (action === "scroll-bottom") {
      window.scrollTo({ top: document.documentElement.scrollHeight, left: window.scrollX, behavior: "smooth" });
    } else {
      sendAction(action);
    }
  }

  function cancelGesture() {
    window.removeEventListener("pointermove", move, { capture: true });
    gesture = null;
    removeTrail(true);
  }

  function begin(event) {
    loadSettings();
    if (event.button !== 2) return;
    gesture = {
      startX: event.clientX,
      startY: event.clientY,
      anchorX: event.clientX,
      anchorY: event.clientY,
      distanceSquared: 0,
      directions: [],
      matchedAction: null
    };
    window.addEventListener("pointermove", move, { capture: true, passive: true });
  }

  function move(event, isRelease = false) {
    if (!gesture) return;
    if (!isRelease && !(event.buttons & 2)) {
      cancelGesture();
      return;
    }

    const fromStartX = event.clientX - gesture.startX;
    const fromStartY = event.clientY - gesture.startY;
    gesture.distanceSquared = fromStartX * fromStartX + fromStartY * fromStartY;

    if (gesture.distanceSquared >= START_THRESHOLD_SQUARED && !trail) {
      createTrail(gesture.startX, gesture.startY, event.clientX, event.clientY);
      warmServiceWorker();
      updateTrailLabel();
    } else {
      updateTrailFromEvent(event);
    }

    const direction = directionFor(event.clientX - gesture.anchorX, event.clientY - gesture.anchorY);
    if (direction) {
      const changed = addDirection(direction);
      gesture.anchorX = event.clientX;
      gesture.anchorY = event.clientY;
      if (changed) {
        gesture.matchedAction = gestureMap[gesture.directions.join("")] || null;
        updateTrailLabel();
      }
    }
  }

  function end(event) {
    if (!gesture || event.button !== 2) return;
    window.removeEventListener("pointermove", move, { capture: true });

    move(event, true);
    const action = recognizedGesture();
    const isGesture = gesture.distanceSquared >= MIN_GESTURE_DISTANCE_SQUARED;
    const menuConsumed = gesture.menuConsumed;
    gesture = null;

    lastPlainClickTime = isGesture ? 0 : event.timeStamp;
    if (isGesture) {
      suppressNextContextMenu = !menuConsumed;
      suppressNextAuxClick = true;
    }

    if (action) {
      execute(action);
      removeTrail(true);
    } else {
      removeTrail(true);
    }
  }

  window.addEventListener("mousedown", begin, true);
  window.addEventListener("mouseup", end, true);
  window.addEventListener("mouseover", loadSettings, { capture: true, once: true, passive: true });

  window.addEventListener("auxclick", (event) => {
    if (suppressNextAuxClick) {
      suppressNextAuxClick = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  window.addEventListener("contextmenu", (event) => {
    if (MENU_ON_PRESS && gesture && lastPlainClickTime &&
        event.timeStamp - lastPlainClickTime < DOUBLE_CLICK_MS) {
      lastPlainClickTime = 0;
      return;
    }
    if (gesture && (MENU_ON_PRESS || gesture.distanceSquared >= START_THRESHOLD_SQUARED)) {
      gesture.menuConsumed = true;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (suppressNextContextMenu) {
      suppressNextContextMenu = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  window.addEventListener("pointercancel", () => {
    if (gesture) cancelGesture();
  }, true);

  window.addEventListener("blur", () => {
    window.removeEventListener("pointermove", move, { capture: true });
    gesture = null;
    removeTrail();
  });

  window.addEventListener("pagehide", () => {
    window.removeEventListener("pointermove", move, { capture: true });
    gesture = null;
    removeTrail();
  });
})();
