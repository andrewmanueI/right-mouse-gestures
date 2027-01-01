const gestureList = document.querySelector("#gestureList");
const customizeBtn = document.querySelector("#customizeBtn");
const introLoopCanvas = document.querySelector("#introLoopCanvas");
const brandReveal = document.querySelector("#brandReveal");

const INTRO_LOOP_POINTS = (() => {
  const ctrl = [
    { x: 4, y: 19 },
    { x: 22, y: 14 },
    { x: 44, y: 14 },
    { x: 66, y: 19 },
    { x: 86, y: 19 },
    { x: 102, y: 14 },
    { x: 106, y: 5 },
    { x: 96, y: 3 },
    { x: 86, y: 9 },
    { x: 88, y: 19 },
    { x: 104, y: 23 },
    { x: 132, y: 21 },
    { x: 162, y: 19 },
    { x: 188, y: 22 },
  ];
  const pts = [ctrl[0]];
  const steps = 7;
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

function playTitleIntro() {
  if (!brandReveal) return;
  if (!introLoopCanvas || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    brandReveal.classList.add("revealed");
    if (introLoopCanvas) introLoopCanvas.classList.add("done");
    return;
  }

  const stage = introLoopCanvas.parentElement;
  const cssW = Math.max(1, stage.clientWidth || 196);
  const cssH = Math.max(1, stage.clientHeight || 28);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  introLoopCanvas.width = Math.round(cssW * dpr);
  introLoopCanvas.height = Math.round(cssH * dpr);

  const ctx = introLoopCanvas.getContext("2d");
  if (!ctx) {
    brandReveal.classList.add("revealed");
    return;
  }

  const scaleX = cssW / 196;
  const scaleY = cssH / 28;
  const drawMs = 580;
  let start = 0;

  function step(now) {
    if (!start) start = now;
    const raw = Math.min(1, (now - start) / drawMs);
    const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
    const exactPos = eased * (INTRO_LOOP_POINTS.length - 1);
    const whole = Math.floor(exactPos);
    const frac = exactPos - whole;

    ctx.setTransform(introLoopCanvas.width / cssW, 0, 0, introLoopCanvas.height / cssH, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.strokeStyle = "#F37420";
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(INTRO_LOOP_POINTS[0].x * scaleX, INTRO_LOOP_POINTS[0].y * scaleY);
    for (let i = 1; i <= whole; i++) {
      ctx.lineTo(INTRO_LOOP_POINTS[i].x * scaleX, INTRO_LOOP_POINTS[i].y * scaleY);
    }
    if (whole < INTRO_LOOP_POINTS.length - 1 && frac > 0) {
      const a = INTRO_LOOP_POINTS[whole];
      const b = INTRO_LOOP_POINTS[whole + 1];
      ctx.lineTo((a.x + (b.x - a.x) * frac) * scaleX, (a.y + (b.y - a.y) * frac) * scaleY);
    }
    ctx.stroke();

    if (raw < 1) {
      requestAnimationFrame(step);
    } else {
      introLoopCanvas.classList.add("done");
      brandReveal.classList.add("revealed");
    }
  }

  requestAnimationFrame(step);
}

const ARROW_MAP = {
  U: "↑",
  D: "↓",
  L: "←",
  R: "→",
};

function formatGestureArrows(gesture) {
  return (gesture || "")
    .split("")
    .map((dir) => ARROW_MAP[dir] || dir)
    .join("");
}

function applyTheme(theme) {
  const value = theme === "light" || theme === "dark" ? theme : "auto";
  if (value === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
}

if (/Linux|Mac/.test(navigator.platform) && !/Android|iPhone|iPad/.test(navigator.userAgent)) {
  document.querySelector("#linuxHint").hidden = false;
}

function openOptions() {
  if (chrome.runtime.openOptionsPage) {
    chrome.runtime.openOptionsPage();
  } else {
    window.open(chrome.runtime.getURL("options.html"));
  }
}

if (customizeBtn) {
  customizeBtn.addEventListener("click", openOptions);
}

function renderGestures(gestures) {
  gestureList.innerHTML = "";
  const usable = (gestures || DEFAULT_GESTURES).filter(isUsableGesture);

  if (!usable.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No gestures";
    gestureList.appendChild(empty);
    return;
  }

  usable.forEach((item) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "gesture-row";
    const label = ACTION_LABELS[item.action] || item.action;

    const name = document.createElement("span");
    name.className = "gesture-name";
    name.textContent = label;

    const key = document.createElement("span");
    key.className = "gesture-key";
    key.textContent = formatGestureArrows(item.gesture);

    row.appendChild(name);
    row.appendChild(key);
    row.addEventListener("click", openOptions);
    gestureList.appendChild(row);
  });
}

renderGestures(DEFAULT_GESTURES);

chrome.storage.sync.get(
  { gestures: DEFAULT_GESTURES, theme: "auto" },
  (result) => {
    applyTheme(result.theme);
    renderGestures(result.gestures || DEFAULT_GESTURES);
    playTitleIntro();
  },
);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.theme) {
    applyTheme(changes.theme.newValue);
  }
  if (changes.gestures) {
    renderGestures(changes.gestures.newValue || DEFAULT_GESTURES);
  }
});
