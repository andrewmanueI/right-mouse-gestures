const list = document.querySelector("#list"),
  tpl = document.querySelector("#row"),
  showTrail = document.querySelector("#showTrail"),
  showGestureName = document.querySelector("#showGestureName"),
  saved = document.querySelector("#saved"),
  themeCards = document.querySelectorAll(".visual-theme-card"),
  colorSwatches = document.querySelectorAll(".swatch[data-color]"),
  customColorBtn = document.querySelector("#customColorBtn"),
  colorPopover = document.querySelector("#colorPopover"),
  colorPad = document.querySelector("#colorPad"),
  colorPadThumb = document.querySelector("#colorPadThumb"),
  hueBar = document.querySelector("#hueBar"),
  hueThumb = document.querySelector("#hueThumb"),
  colorPreviewDot = document.querySelector("#colorPreviewDot"),
  colorHexInput = document.querySelector("#colorHexInput"),
  styleControl = document.querySelector("#styleControl"),
  widthControl = document.querySelector("#widthControl"),
  hudSizeControl = document.querySelector("#hudSizeControl"),
  styleButtons = document.querySelectorAll(".style-btn"),
  widthButtons = document.querySelectorAll(".width-btn"),
  hudSizeButtons = document.querySelectorAll(".hud-size-btn"),
  trailPreviewCard = document.querySelector("#trailPreviewCard"),
  trailPreviewCanvas = document.querySelector("#trailPreviewCanvas"),
  howCanvasWrap = document.querySelector("#howCanvasWrap"),
  howDemoCanvas = document.querySelector("#howDemoCanvas"),
  demoMouseSvg = document.querySelector("#demoMouseSvg"),
  demoMouseTag = document.querySelector("#demoMouseTag"),
  introLoopCanvas = document.querySelector("#introLoopCanvas"),
  titleReveal = document.querySelector("#titleReveal"),
  rateLink = document.querySelector("#rateLink");

if (rateLink && chrome?.runtime?.id) {
  rateLink.href = `https://chromewebstore.google.com/detail/${chrome.runtime.id}/reviews`;
}

let settings = [];
let trailConfig = {
  color: "#F37420",
  style: "smooth",
  width: 3.6,
};

const PREVIEW_W = 280;
const PREVIEW_H = 96;
const LOOP_POINTS = (() => {
  const ctrl = [
    { x: 24, y: 63 },
    { x: 38, y: 50 },
    { x: 58, y: 48 },
    { x: 78, y: 54 },
    { x: 100, y: 61 },
    { x: 126, y: 61 },
    { x: 148, y: 52 },
    { x: 160, y: 38 },
    { x: 160, y: 20 },
    { x: 147, y: 14 },
    { x: 132, y: 21 },
    { x: 123, y: 37 },
    { x: 124, y: 54 },
    { x: 136, y: 65 },
    { x: 152, y: 74 },
    { x: 174, y: 76 },
    { x: 196, y: 70 },
    { x: 218, y: 69 },
    { x: 238, y: 75 },
    { x: 256, y: 79 },
  ];
  const pts = [ctrl[0]];
  const steps = 8;
  for (let i = 1; i < ctrl.length - 1; i++) {
    const p0 = i === 1 ? ctrl[0] : { x: (ctrl[i - 1].x + ctrl[i].x) * 0.5, y: (ctrl[i - 1].y + ctrl[i].y) * 0.5 };
    const p1 = ctrl[i];
    const p2 = i === ctrl.length - 2 ? ctrl[ctrl.length - 1] : { x: (ctrl[i].x + ctrl[i + 1].x) * 0.5, y: (ctrl[i].y + ctrl[i + 1].y) * 0.5 };
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      pts.push({
        x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
        y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      });
    }
  }
  return pts;
})();

const reduceMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
let previewHover = false;
let previewRaf = 0;
let previewStartTime = 0;
let previewProgress = 1;
let previewAlpha = 1;

function parseHexRgb(hex) {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [243, 116, 32];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function playHeaderIntro(color = "#FFD60A") {
  if (!titleReveal) return;
  if (!introLoopCanvas || (reduceMotionQuery && reduceMotionQuery.matches)) {
    titleReveal.classList.add("revealed");
    if (introLoopCanvas) introLoopCanvas.classList.add("done");
    return;
  }

  const cssW = Math.max(1, introLoopCanvas.clientWidth || 280);
  const cssH = Math.max(1, introLoopCanvas.clientHeight || 44);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  introLoopCanvas.width = Math.round(cssW * dpr);
  introLoopCanvas.height = Math.round(cssH * dpr);

  const ctx = introLoopCanvas.getContext("2d");
  if (!ctx) {
    titleReveal.classList.add("revealed");
    return;
  }

  const scaleX = cssW / PREVIEW_W;
  const scaleY = cssH / PREVIEW_H;
  const drawMs = 640;
  let start = 0;

  function step(now) {
    if (!start) start = now;
    const raw = Math.min(1, (now - start) / drawMs);
    const eased = easeInOutCubic(raw);
    const exactPos = eased * (LOOP_POINTS.length - 1);
    const whole = Math.floor(exactPos);
    const frac = exactPos - whole;

    ctx.setTransform(introLoopCanvas.width / cssW, 0, 0, introLoopCanvas.height / cssH, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.strokeStyle = "#F37420";
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(LOOP_POINTS[0].x * scaleX, LOOP_POINTS[0].y * scaleY);
    for (let i = 1; i <= whole; i++) {
      ctx.lineTo(LOOP_POINTS[i].x * scaleX, LOOP_POINTS[i].y * scaleY);
    }
    if (whole < LOOP_POINTS.length - 1 && frac > 0) {
      const a = LOOP_POINTS[whole];
      const b = LOOP_POINTS[whole + 1];
      ctx.lineTo((a.x + (b.x - a.x) * frac) * scaleX, (a.y + (b.y - a.y) * frac) * scaleY);
    }
    ctx.stroke();

    if (raw < 1) {
      requestAnimationFrame(step);
    } else {
      introLoopCanvas.classList.add("done");
      titleReveal.classList.add("revealed");
    }
  }

  requestAnimationFrame(step);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function drawPreviewFrame(progress, alpha = 1) {
  if (!trailPreviewCanvas || !trailPreviewCard) return;
  const cssW = Math.max(1, trailPreviewCard.clientWidth || PREVIEW_W);
  const cssH = Math.max(1, trailPreviewCard.clientHeight || PREVIEW_H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.round(cssW * dpr);
  const pxH = Math.round(cssH * dpr);
  if (trailPreviewCanvas.width !== pxW || trailPreviewCanvas.height !== pxH) {
    trailPreviewCanvas.width = pxW;
    trailPreviewCanvas.height = pxH;
  }

  const ctx = trailPreviewCanvas.getContext("2d");
  if (!ctx) return;

  const scale = Math.min(cssW / PREVIEW_W, cssH / PREVIEW_H);
  const offX = (cssW - PREVIEW_W * scale) * 0.5;
  const offY = (cssH - PREVIEW_H * scale) * 0.5;

  ctx.setTransform(pxW / cssW, 0, 0, pxH / cssH, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  const guideColor = getComputedStyle(document.documentElement).getPropertyValue("--preview-guide").trim() || "rgba(128,128,128,0.12)";
  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(LOOP_POINTS[0].x, LOOP_POINTS[0].y);
  for (let i = 1; i < LOOP_POINTS.length; i++) {
    ctx.lineTo(LOOP_POINTS[i].x, LOOP_POINTS[i].y);
  }
  ctx.stroke();

  const exactPos = Math.max(0, Math.min(1, progress)) * (LOOP_POINTS.length - 1);
  if (exactPos > 0.01 && alpha > 0.01) {
    const color = trailConfig.color || "#F37420";
    const style = trailConfig.style || "smooth";
    const width = Number(trailConfig.width) || 3.6;
    const rgb = parseHexRgb(color);

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (style === "dashed") {
      ctx.setLineDash([width * 2.5, width * 2.1]);
      ctx.shadowBlur = 0;
    } else if (style === "glow") {
      ctx.setLineDash([]);
      ctx.shadowColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.6)`;
      ctx.shadowBlur = Math.max(6, width * 2.2);
    } else {
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    }

    const whole = Math.floor(exactPos);
    const frac = exactPos - whole;
    ctx.beginPath();
    ctx.moveTo(LOOP_POINTS[0].x, LOOP_POINTS[0].y);
    for (let i = 1; i <= whole; i++) {
      ctx.lineTo(LOOP_POINTS[i].x, LOOP_POINTS[i].y);
    }
    if (whole < LOOP_POINTS.length - 1 && frac > 0) {
      const a = LOOP_POINTS[whole];
      const b = LOOP_POINTS[whole + 1];
      ctx.lineTo(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function tickPreview(now) {
  previewRaf = 0;
  if (!previewStartTime) previewStartTime = now;
  const elapsed = now - previewStartTime;
  const drawMs = 1250;
  const holdMs = 380;
  const fadeMs = 260;
  const cycleMs = drawMs + holdMs + fadeMs;

  if (previewHover) {
    const t = elapsed % cycleMs;
    if (t < drawMs) {
      previewProgress = easeInOutCubic(t / drawMs);
      previewAlpha = 1;
    } else if (t < drawMs + holdMs) {
      previewProgress = 1;
      previewAlpha = 1;
    } else {
      previewProgress = 1;
      previewAlpha = Math.max(0, 1 - (t - drawMs - holdMs) / fadeMs);
    }
    drawPreviewFrame(previewProgress, previewAlpha);
    previewRaf = requestAnimationFrame(tickPreview);
    return;
  }

  if (elapsed < drawMs) {
    previewProgress = easeInOutCubic(elapsed / drawMs);
    previewAlpha = 1;
    drawPreviewFrame(previewProgress, 1);
    previewRaf = requestAnimationFrame(tickPreview);
  } else {
    previewProgress = 1;
    previewAlpha = 1;
    drawPreviewFrame(1, 1);
  }
}

function drawMiniCursor(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 14);
  ctx.lineTo(3.6, 10.6);
  ctx.lineTo(6.2, 15.6);
  ctx.lineTo(8.5, 14.4);
  ctx.lineTo(5.9, 9.5);
  ctx.lineTo(10.6, 9.5);
  ctx.closePath();
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = "#111314";
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

let howDemoStart = 0;

function drawHowDemoFrame(progress, lineAlpha, cursorPt) {
  if (!howDemoCanvas || !howCanvasWrap) return;
  const cssW = Math.max(1, howCanvasWrap.clientWidth || PREVIEW_W);
  const cssH = Math.max(1, howCanvasWrap.clientHeight || 108);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.round(cssW * dpr);
  const pxH = Math.round(cssH * dpr);
  if (howDemoCanvas.width !== pxW || howDemoCanvas.height !== pxH) {
    howDemoCanvas.width = pxW;
    howDemoCanvas.height = pxH;
  }

  const ctx = howDemoCanvas.getContext("2d");
  if (!ctx) return;

  const scale = Math.min(cssW / PREVIEW_W, cssH / PREVIEW_H);
  const offX = (cssW - PREVIEW_W * scale) * 0.5;
  const offY = (cssH - PREVIEW_H * scale) * 0.5;

  ctx.setTransform(pxW / cssW, 0, 0, pxH / cssH, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  const exactPos = Math.max(0, Math.min(1, progress)) * (LOOP_POINTS.length - 1);
  if (exactPos > 0.01 && lineAlpha > 0.01) {
    ctx.globalAlpha = lineAlpha;
    ctx.strokeStyle = "#F37420";
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const whole = Math.floor(exactPos);
    const frac = exactPos - whole;
    ctx.beginPath();
    ctx.moveTo(LOOP_POINTS[0].x, LOOP_POINTS[0].y);
    for (let i = 1; i <= whole; i++) {
      ctx.lineTo(LOOP_POINTS[i].x, LOOP_POINTS[i].y);
    }
    if (whole < LOOP_POINTS.length - 1 && frac > 0) {
      const a = LOOP_POINTS[whole];
      const b = LOOP_POINTS[whole + 1];
      ctx.lineTo(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (cursorPt) {
    drawMiniCursor(ctx, cursorPt.x, cursorPt.y);
  }

  ctx.restore();
}

function sampleLoopAt(progress) {
  const exactPos = Math.max(0, Math.min(1, progress)) * (LOOP_POINTS.length - 1);
  const whole = Math.floor(exactPos);
  const frac = exactPos - whole;
  if (whole >= LOOP_POINTS.length - 1) return LOOP_POINTS[LOOP_POINTS.length - 1];
  const a = LOOP_POINTS[whole];
  const b = LOOP_POINTS[whole + 1];
  return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
}

function setDemoMousePressed(pressed) {
  if (demoMouseSvg) demoMouseSvg.classList.toggle("pressing", pressed);
  if (demoMouseTag) demoMouseTag.classList.toggle("active", pressed);
}

function tickHowDemo(now) {
  if (!howDemoCanvas) return;
  if (!howDemoStart) howDemoStart = now;
  const pressMs = 520;
  const drawMs = 1380;
  const releaseMs = 460;
  const resetMs = 540;
  const totalMs = pressMs + drawMs + releaseMs + resetMs;
  const t = (now - howDemoStart) % totalMs;

  if (t < pressMs) {
    const p = t / pressMs;
    setDemoMousePressed(p > 0.25);
    drawHowDemoFrame(0, 0, LOOP_POINTS[0]);
  } else if (t < pressMs + drawMs) {
    const raw = (t - pressMs) / drawMs;
    const eased = easeInOutCubic(raw);
    setDemoMousePressed(true);
    drawHowDemoFrame(eased, 1, sampleLoopAt(eased));
  } else if (t < pressMs + drawMs + releaseMs) {
    const fade = 1 - (t - pressMs - drawMs) / releaseMs;
    setDemoMousePressed(false);
    drawHowDemoFrame(1, Math.max(0, fade), LOOP_POINTS[LOOP_POINTS.length - 1]);
  } else {
    const ret = easeInOutCubic((t - pressMs - drawMs - releaseMs) / resetMs);
    const endPt = LOOP_POINTS[LOOP_POINTS.length - 1];
    const startPt = LOOP_POINTS[0];
    setDemoMousePressed(false);
    drawHowDemoFrame(0, 0, {
      x: endPt.x + (startPt.x - endPt.x) * ret,
      y: endPt.y + (startPt.y - endPt.y) * ret,
    });
  }

  requestAnimationFrame(tickHowDemo);
}

function startHowDemo() {
  if (!howDemoCanvas) return;
  if (reduceMotionQuery && reduceMotionQuery.matches) {
    setDemoMousePressed(true);
    drawHowDemoFrame(1, 1, LOOP_POINTS[LOOP_POINTS.length - 1]);
    return;
  }
  howDemoStart = 0;
  requestAnimationFrame(tickHowDemo);
}

function startPreviewAnimation() {
  if (previewRaf) {
    cancelAnimationFrame(previewRaf);
    previewRaf = 0;
  }
  if (reduceMotionQuery && reduceMotionQuery.matches) {
    previewProgress = 1;
    previewAlpha = 1;
    drawPreviewFrame(1, 1);
    return;
  }
  previewStartTime = 0;
  previewRaf = requestAnimationFrame(tickPreview);
}

const ARROW_MAP = { U: "↑", D: "↓", L: "←", R: "→" };

function formatArrows(code) {
  return (code || "")
    .split("")
    .map((d) => ARROW_MAP[d] || d)
    .join("") || "—";
}

function applyHudSize(size) {
  const value = size === "small" || size === "medium" ? size : "large";
  let idx = 2;
  hudSizeButtons.forEach((btn) => {
    const active = btn.dataset.size === value;
    if (active) idx = Number(btn.dataset.idx) || 0;
    btn.setAttribute("aria-pressed", String(active));
  });
  if (hudSizeControl) hudSizeControl.style.setProperty("--seg-idx", String(idx));
}

function applyTheme(theme, animate = false) {
  const value = theme === "light" || theme === "dark" ? theme : "auto";
  if (animate) {
    document.body.classList.remove("theme-fade");
    void document.body.offsetWidth;
    document.body.classList.add("theme-fade");
  }
  if (value === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
  themeCards.forEach((card) => {
    card.setAttribute("aria-pressed", String(card.dataset.themeValue === value));
  });
  drawPreviewFrame(previewProgress, previewAlpha);
}

let pickerHsv = { h: 24, s: 0.87, v: 0.95 };

function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToHex(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function syncColorPickerUI() {
  const hex = trailConfig.color || "#F37420";
  colorPad.style.setProperty("--picker-hue", String(Math.round(pickerHsv.h)));
  colorPadThumb.style.left = `${pickerHsv.s * 100}%`;
  colorPadThumb.style.top = `${(1 - pickerHsv.v) * 100}%`;
  colorPadThumb.style.background = hex;
  hueThumb.style.left = `${(pickerHsv.h / 360) * 100}%`;
  colorPreviewDot.style.background = hex;
  if (document.activeElement !== colorHexInput) {
    colorHexInput.value = hex;
  }
}

function syncHsvFromHex(hex) {
  const [r, g, b] = parseHexRgb(hex);
  const next = rgbToHsv(r, g, b);
  if (next.s === 0) next.h = pickerHsv.h;
  pickerHsv = next;
  syncColorPickerUI();
}

function closeColorPopover() {
  if (!colorPopover || colorPopover.hidden) return;
  colorPopover.hidden = true;
  customColorBtn.setAttribute("aria-expanded", "false");
}

function applyTrailPreview(replay = false) {
  const color = trailConfig.color || "#F37420";
  const style = trailConfig.style || "smooth";
  const width = Number(trailConfig.width) || 3.6;

  let matchedPreset = false;
  const upper = color.toUpperCase();
  colorSwatches.forEach((btn) => {
    const isMatch = btn.dataset.color.toUpperCase() === upper;
    if (isMatch) matchedPreset = true;
    btn.setAttribute("aria-pressed", String(isMatch));
  });
  customColorBtn.setAttribute("aria-pressed", String(!matchedPreset));
  syncColorPickerUI();

  let styleIdx = 0;
  styleButtons.forEach((btn) => {
    const active = btn.dataset.style === style;
    if (active) styleIdx = Number(btn.dataset.idx) || 0;
    btn.setAttribute("aria-pressed", String(active));
  });
  if (styleControl) styleControl.style.setProperty("--seg-idx", String(styleIdx));

  let widthIdx = 1;
  widthButtons.forEach((btn) => {
    const active = Number(btn.dataset.width) === width;
    if (active) widthIdx = Number(btn.dataset.idx) || 0;
    btn.setAttribute("aria-pressed", String(active));
  });
  if (widthControl) widthControl.style.setProperty("--seg-idx", String(widthIdx));

  if (replay) startPreviewAnimation();
  else drawPreviewFrame(previewProgress, previewAlpha);
}

function saveTrailConfig() {
  chrome.storage.sync.set({
    trailColor: trailConfig.color,
    trailStyle: trailConfig.style,
    trailWidth: trailConfig.width,
  });
  flashSaved();
}

let savedTimer;
function flashSaved() {
  saved.classList.add("show");
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => saved.classList.remove("show"), 1600);
}

function persist() {
  settings = settings.filter(isUsableGesture);
  chrome.storage.sync.set({ gestures: settings });
}

function save() {
  persist();
  flashSaved();
}

function saveDisplaySettings() {
  chrome.storage.sync.set({
    showTrail: showTrail.checked,
    showGestureName: showGestureName.checked,
  });
  flashSaved();
}

function closeActionMenus(except) {
  document.querySelectorAll(".action-menu").forEach((menu) => {
    if (menu === except) return;
    menu.hidden = true;
    const trigger = menu.previousElementSibling;
    trigger.setAttribute("aria-expanded", "false");
    menu.classList.remove("open-up");
  });
}

document.addEventListener("click", () => {
  closeActionMenus();
  closeColorPopover();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeActionMenus();
    closeColorPopover();
  }
});

function render() {
  list.innerHTML = "";
  settings.forEach((item, i) => {
    const row = tpl.content.firstElementChild.cloneNode(true),
      trigger = row.querySelector(".action-trigger"),
      value = row.querySelector(".action-value"),
      menu = row.querySelector(".action-menu");
    row.querySelector(".code").textContent = formatArrows(item.gesture);
    row.querySelectorAll("[data-dir]").forEach((b) => {
      b.classList.toggle("active", item.gesture.includes(b.dataset.dir));
      b.onclick = () => {
        let g = settings[i].gesture;
        g = g.includes(b.dataset.dir)
          ? g.replace(b.dataset.dir, "")
          : g.length < 3
            ? g + b.dataset.dir
            : g;
        settings[i].gesture = g;
        render();
        save();
      };
    });
    const currentAction = GESTURE_ACTIONS.find(([v]) => v === item.action);
    value.textContent = currentAction ? currentAction[1] : item.action;
    GESTURE_ACTIONS.forEach(([v, t]) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "action-option";
      option.role = "option";
      option.dataset.value = v;
      option.textContent = t;
      option.setAttribute("aria-selected", String(v === item.action));
      option.onclick = (event) => {
        event.stopPropagation();
        settings[i].action = v;
        closeActionMenus();
        render();
        save();
      };
      menu.append(option);
    });
    trigger.onclick = (event) => {
      event.stopPropagation();
      const isOpen = !menu.hidden;
      closeActionMenus(menu);
      menu.hidden = isOpen;
      trigger.setAttribute("aria-expanded", String(!isOpen));
      if (!isOpen) {
        menu.classList.toggle(
          "open-up",
          trigger.getBoundingClientRect().bottom + 280 > window.innerHeight,
        );
      }
    };
    trigger.onkeydown = (event) => {
      if (event.key === "Escape") {
        closeActionMenus();
        trigger.focus();
      }
    };
    row.querySelector(".remove").onclick = () => {
      settings.splice(i, 1);
      render();
      save();
    };
    list.append(row);
  });
}

function preset(name) {
  const profiles = {
    navigation: DEFAULT_GESTURES.slice(0, 4),
  };
  settings = (profiles[name] || DEFAULT_GESTURES).map((x) => ({ ...x }));
  render();
  save();
}

document.querySelector("#add").onclick = () => {
  const choices = ["RU", "RD", "UL", "UR", "DL", "UD", "DU", "RUL"],
    gesture =
      choices.find((g) => !settings.some((x) => x.gesture === g)) || "U",
    actions = [
      "reload",
      "new-tab",
      "duplicate-tab",
      "close-tabs-left",
      "close-tabs-right",
    ];
  settings.push({ gesture, action: actions[settings.length % actions.length] });
  render();
  save();
};

document
  .querySelectorAll(".preset")
  .forEach((b) => (b.onclick = () => preset(b.dataset.preset)));

showTrail.onchange = saveDisplaySettings;
showGestureName.onchange = saveDisplaySettings;

themeCards.forEach((card) => {
  card.onclick = () => {
    const theme = card.dataset.themeValue || "auto";
    applyTheme(theme, true);
    chrome.storage.sync.set({ theme });
    flashSaved();
  };
});

colorSwatches.forEach((btn) => {
  btn.onclick = () => {
    trailConfig.color = btn.dataset.color;
    syncHsvFromHex(trailConfig.color);
    applyTrailPreview(true);
    saveTrailConfig();
  };
});

customColorBtn.onclick = (event) => {
  event.stopPropagation();
  closeActionMenus();
  const willOpen = colorPopover.hidden;
  colorPopover.hidden = !willOpen;
  customColorBtn.setAttribute("aria-expanded", String(willOpen));
  if (willOpen) syncHsvFromHex(trailConfig.color);
};

colorPopover.onclick = (event) => event.stopPropagation();

function updatePadFromPointer(event) {
  const rect = colorPad.getBoundingClientRect();
  const s = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const v = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
  pickerHsv.s = s;
  pickerHsv.v = v;
  trailConfig.color = hsvToHex(pickerHsv.h, pickerHsv.s, pickerHsv.v);
  applyTrailPreview(false);
}

colorPad.addEventListener("pointerdown", (event) => {
  colorPad.setPointerCapture(event.pointerId);
  updatePadFromPointer(event);
});
colorPad.addEventListener("pointermove", (event) => {
  if (event.buttons & 1) updatePadFromPointer(event);
});
colorPad.addEventListener("pointerup", () => {
  saveTrailConfig();
});

function updateHueFromPointer(event) {
  const rect = hueBar.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  pickerHsv.h = ratio * 360;
  trailConfig.color = hsvToHex(pickerHsv.h, pickerHsv.s, pickerHsv.v);
  applyTrailPreview(false);
}

hueBar.addEventListener("pointerdown", (event) => {
  hueBar.setPointerCapture(event.pointerId);
  updateHueFromPointer(event);
});
hueBar.addEventListener("pointermove", (event) => {
  if (event.buttons & 1) updateHueFromPointer(event);
});
hueBar.addEventListener("pointerup", () => {
  saveTrailConfig();
});

colorHexInput.addEventListener("input", () => {
  const raw = colorHexInput.value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    trailConfig.color = `#${raw.toUpperCase()}`;
    syncHsvFromHex(trailConfig.color);
    applyTrailPreview(false);
  }
});

colorHexInput.addEventListener("change", () => {
  const raw = colorHexInput.value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    trailConfig.color = `#${raw.toUpperCase()}`;
    syncHsvFromHex(trailConfig.color);
    applyTrailPreview(true);
    saveTrailConfig();
  } else {
    colorHexInput.value = trailConfig.color;
  }
});

styleButtons.forEach((btn) => {
  btn.onclick = () => {
    trailConfig.style = btn.dataset.style;
    applyTrailPreview(true);
    saveTrailConfig();
  };
});

widthButtons.forEach((btn) => {
  btn.onclick = () => {
    trailConfig.width = Number(btn.dataset.width);
    applyTrailPreview(true);
    saveTrailConfig();
  };
});

hudSizeButtons.forEach((btn) => {
  btn.onclick = () => {
    const hudSize = btn.dataset.size || "large";
    applyHudSize(hudSize);
    chrome.storage.sync.set({ hudSize });
    flashSaved();
  };
});

if (trailPreviewCard) {
  trailPreviewCard.addEventListener("mouseenter", () => {
    previewHover = true;
    startPreviewAnimation();
  });
  trailPreviewCard.addEventListener("mouseleave", () => {
    previewHover = false;
    if (previewRaf) {
      cancelAnimationFrame(previewRaf);
      previewRaf = 0;
    }
    previewProgress = 1;
    previewAlpha = 1;
    drawPreviewFrame(1, 1);
  });
}

window.addEventListener("resize", () => {
  drawPreviewFrame(previewProgress, previewAlpha);
});

chrome.storage.sync.get(
  {
    gestures: DEFAULT_GESTURES,
    showTrail: true,
    showGestureName: true,
    theme: "auto",
    hudSize: "large",
    trailColor: "#F37420",
    trailStyle: "smooth",
    trailWidth: 3.6,
  },
  (r) => {
    showTrail.checked = r.showTrail;
    showGestureName.checked = r.showGestureName;
    applyTheme(r.theme);
    applyHudSize(r.hudSize);
    trailConfig = {
      color: r.trailColor || "#F37420",
      style: r.trailStyle || "smooth",
      width: Number(r.trailWidth) || 3.6,
    };
    syncHsvFromHex(trailConfig.color);
    applyTrailPreview(true);
    playHeaderIntro();
    startHowDemo();
    const stored = r.gestures || DEFAULT_GESTURES;
    settings = stored.filter(isUsableGesture).map((x) => ({ ...x }));
    render();
    if (settings.length !== stored.length) persist();
  },
);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.showTrail && showTrail.checked !== changes.showTrail.newValue) {
    showTrail.checked = changes.showTrail.newValue;
  }
  if (changes.showGestureName && showGestureName.checked !== changes.showGestureName.newValue) {
    showGestureName.checked = changes.showGestureName.newValue;
  }
  if (changes.theme) {
    applyTheme(changes.theme.newValue);
  }
  if (changes.hudSize) {
    applyHudSize(changes.hudSize.newValue);
  }
  let trailChanged = false;
  if (changes.trailColor) {
    trailConfig.color = changes.trailColor.newValue || "#F37420";
    syncHsvFromHex(trailConfig.color);
    trailChanged = true;
  }
  if (changes.trailStyle) {
    trailConfig.style = changes.trailStyle.newValue || "smooth";
    trailChanged = true;
  }
  if (changes.trailWidth) {
    trailConfig.width = Number(changes.trailWidth.newValue) || 3.6;
    trailChanged = true;
  }
  if (trailChanged) applyTrailPreview(false);
  if (changes.gestures) {
    const stored = changes.gestures.newValue || DEFAULT_GESTURES;
    settings = stored.filter(isUsableGesture).map((x) => ({ ...x }));
    render();
  }
});
