const GESTURE_ACTIONS = [
  ["back", "Go back"],
  ["forward", "Go forward"],
  ["scroll-up", "Scroll up"],
  ["scroll-down", "Scroll down"],
  ["scroll-left", "Scroll left"],
  ["scroll-right", "Scroll right"],
  ["scroll-top", "Scroll to top"],
  ["scroll-bottom", "Scroll to bottom"],
  ["close-tab", "Close tab"],
  ["close-tabs-left", "Close tabs on the left"],
  ["close-tabs-right", "Close tabs on the right"],
  ["close-other-tabs", "Close other tabs"],
  ["reopen-tab", "Reopen closed tab"],
  ["new-tab", "Open new tab"],
  ["reload", "Reload page"],
  ["reload-bypass-cache", "Reload without cache"],
  ["duplicate-tab", "Duplicate tab"]
];

const ACTION_LABELS = Object.fromEntries(GESTURE_ACTIONS);

const DEFAULT_GESTURES = [
  { gesture: "L", action: "back" },
  { gesture: "R", action: "forward" },
  { gesture: "U", action: "scroll-top" },
  { gesture: "D", action: "scroll-bottom" },
  { gesture: "DR", action: "close-tab" },
  { gesture: "LU", action: "reopen-tab" }
];

function isUsableGesture(entry) {
  return Boolean(entry && entry.gesture && entry.action && entry.action !== "screenshot");
}

function toGestureMap(list) {
  const map = {};
  (list || []).forEach((entry) => {
    if (isUsableGesture(entry)) map[entry.gesture] = entry.action;
  });
  return map;
}
