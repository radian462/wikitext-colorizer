import { wtColorize } from "./colorizer";

const PRESETS = ["blue", "red", "green", "purple", "orange"] as const;

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const inputEl = $<HTMLTextAreaElement>("input");
const outputEl = $<HTMLTextAreaElement>("output");
const copyBtn = $<HTMLButtonElement>("copy");
const dropdown = $<HTMLDivElement>("color-dropdown");
const triggerBtn = $<HTMLButtonElement>("color-trigger");
const colorDot = $<HTMLSpanElement>("color-dot");
const colorLabel = $<HTMLSpanElement>("color-label");
const colorPicker = $<HTMLInputElement>("color-picker");
const colorText = $<HTMLInputElement>("color-text");
const presetsEl = $<HTMLDivElement>("color-presets");

let currentColor = "blue";
let copyTimer: ReturnType<typeof setTimeout> | undefined;

const canvasCtx = document.createElement("canvas").getContext("2d");

function cssColorToHex(cssColor: string): string | null {
  if (!canvasCtx) return null;
  canvasCtx.fillStyle = "#000000";
  canvasCtx.fillStyle = cssColor;
  const normalized = canvasCtx.fillStyle;
  return /^#[0-9a-fA-F]{6}$/.test(normalized) ? normalized : null;
}

type ParsedColor =
  | { valid: true; wikidot: string; css: string; hex: string }
  | { valid: false };

function parseColorInput(raw: string): ParsedColor {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, wikidot: "blue", css: "blue", hex: "#0000ff" };
  }

  const cleaned = trimmed.replace(/^#+/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const hex6 = cleaned
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase();
    return { valid: true, wikidot: hex6, css: `#${hex6}`, hex: `#${hex6}` };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const hex6 = cleaned.toLowerCase();
    return { valid: true, wikidot: hex6, css: `#${hex6}`, hex: `#${hex6}` };
  }
  if (/^[a-zA-Z]+$/.test(cleaned) && CSS.supports("color", cleaned)) {
    const name = cleaned.toLowerCase();
    const hex = cssColorToHex(name) ?? "#0000ff";
    return { valid: true, wikidot: name, css: name, hex };
  }

  return { valid: false };
}

function setDropdownOpen(open: boolean) {
  dropdown.classList.toggle("is-active", open);
  triggerBtn.setAttribute("aria-expanded", String(open));
}

function render() {
  outputEl.value = wtColorize(inputEl.value, currentColor);
  copyBtn.disabled = !outputEl.value;
}

function setColor(raw: string, fromText = false) {
  const parsed = parseColorInput(raw);
  if (!parsed.valid) {
    colorText.classList.add("is-danger");
    colorDot.style.background = "transparent";
    return;
  }

  colorText.classList.remove("is-danger");
  currentColor = parsed.wikidot;
  colorDot.style.background = parsed.css;
  colorLabel.textContent = parsed.wikidot;
  colorPicker.value = parsed.hex;
  if (!fromText) {
    colorText.value = parsed.wikidot;
  }
  render();
}

// プリセットボタンを生成
for (const color of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset-btn";
  btn.style.background = color;
  btn.title = color;
  btn.setAttribute("aria-label", `${color}を選択`);
  btn.addEventListener("click", () => {
    setColor(color);
    setDropdownOpen(false);
  });
  presetsEl.appendChild(btn);
}

// ドロップダウン開閉
triggerBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  setDropdownOpen(!dropdown.classList.contains("is-active"));
});

document.addEventListener("click", (e) => {
  if (!dropdown.contains(e.target as Node)) {
    setDropdownOpen(false);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    setDropdownOpen(false);
  }
});

// ピッカー・テキスト入力
colorPicker.addEventListener("input", () => setColor(colorPicker.value));
colorText.addEventListener("input", () => setColor(colorText.value, true));

// リアルタイム変換 & スクロール連動 & コピー
inputEl.addEventListener("input", render);

let syncing = false;
function syncScroll(from: HTMLTextAreaElement, to: HTMLTextAreaElement) {
  if (syncing) return;
  syncing = true;
  const maxFrom = from.scrollHeight - from.clientHeight;
  const maxTo = to.scrollHeight - to.clientHeight;
  to.scrollTop = maxFrom > 0 ? (from.scrollTop / maxFrom) * maxTo : 0;
  requestAnimationFrame(() => {
    syncing = false;
  });
}

inputEl.addEventListener("scroll", () => syncScroll(inputEl, outputEl));
outputEl.addEventListener("scroll", () => syncScroll(outputEl, inputEl));

copyBtn.addEventListener("click", async () => {
  if (!outputEl.value) return;
  await navigator.clipboard.writeText(outputEl.value);
  copyBtn.textContent = "Copied!";
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyBtn.textContent = "Copy";
  }, 1500);
});

// 初期状態の反映
copyBtn.disabled = !outputEl.value;
