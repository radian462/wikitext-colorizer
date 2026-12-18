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

// プリセットボタンを生成
for (const color of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset-btn";
  btn.dataset.color = color;
  btn.style.background = color;
  btn.title = color;
  presetsEl.appendChild(btn);
}

function render() {
  outputEl.value = wtColorize(inputEl.value, currentColor);
}

function setColor(color: string, fromText = false) {
  currentColor = color.trim() || "blue";
  colorDot.style.background = currentColor;
  colorLabel.textContent = currentColor;
  if (!fromText) {
    colorText.value = currentColor;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(currentColor)) {
    colorPicker.value = currentColor;
  }
  render();
}

// ドロップダウン開閉
triggerBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  dropdown.classList.toggle("is-active");
});

document.addEventListener("click", (e) => {
  if (!dropdown.contains(e.target as Node)) {
    dropdown.classList.remove("is-active");
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    dropdown.classList.remove("is-active");
  }
});

// プリセット・ピッカー・テキスト入力
presetsEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
    ".preset-btn",
  );
  if (!btn?.dataset.color) return;
  setColor(btn.dataset.color);
  dropdown.classList.remove("is-active");
});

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
  await navigator.clipboard.writeText(outputEl.value);
  copyBtn.textContent = "Copied!";
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyBtn.textContent = "Copy";
  }, 1500);
});
