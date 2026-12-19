import { tokenize } from "@wdprlib/parser";
import type { Token, TokenType } from "@wdprlib/parser";

// 疑似テキストを定義
// prettier-ignore
const TEXT_LIKE = new Set<TokenType>([
  // 基本テキスト
  "TEXT",
  "IDENTIFIER",         // 英数字の塊
  "WHITESPACE",         // 空白

  // テキストに混ざる記号
  "PIPE",               // | (テーブルはTABLE_MARKER、リンク/タグ内は別モード)
  "SLASH",              // / ("Thaumiel/Neutralized"的な)
  "STAR",               // * (行頭リストはLIST_BULLET)
  "HASH",               // # (行頭番号はLIST_NUMBER、## は COLOR_MARKER)
  "AT",                 // @
  "AMPERSAND",          // &
  "BACKSLASH",          // \ (行末改行はBACKSLASH_BREAK)
  "QUOTED_STRING",      // "..." (タグ内はinTag)
  "LEFT_DOUBLE_ANGLE",  // <<
  "RIGHT_DOUBLE_ANGLE", // >>
  "BRACKET_CLOSE",      // 単体の ]

  // 装飾構文
  "BOLD_MARKER",        // **
  "ITALIC_MARKER",      // //
  "UNDERLINE_MARKER",   // __
  "STRIKE_MARKER",      // --
  "SUPER_MARKER",       // ^^
  "SUB_MARKER",         // ,,
  "MONO_MARKER",        // {{
  "MONO_CLOSE",         // }}
]);

// prettier-ignore
const INLINE_SCOPES = new Map<TokenType, TokenType>([
  ["LINK_OPEN",      "LINK_CLOSE"],    // [[[ ... ]]]
  ["BRACKET_STAR",   "BRACKET_CLOSE"], // [*URL テキスト]
  ["BRACKET_ANCHOR", "BRACKET_CLOSE"], // [#名前]
]);

// prettier-ignore
const BLOCK_SCOPES = new Map<TokenType, TokenType>([
  ["COMMENT_OPEN",   "COMMENT_CLOSE"],   // [!-- ... --]
  ["RAW_BLOCK_OPEN", "RAW_BLOCK_CLOSE"], // @< ... >@
  ["CODE_OPEN",      "CODE_CLOSE"],      // [[code]]...[[/code]]
]);

const RAW_BLOCKS = new Set([
  "code",
  "html",
  "math",
  "embed",
  "gallery",
  "bibliography",
]);

type MODE = "normal" | "scope" | "raw_block" | "tag";

export function normalizeColor(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return cleaned || "blue";
}

function findClosing(
  tokens: Token[],
  startIdx: number,
  endType: TokenType,
  sameLine: boolean,
): number {
  for (let j = startIdx + 1; j < tokens.length; j++) {
    const t = tokens[j]!;
    if (t.type === "EOF") return -1;
    if (sameLine && t.type === "NEWLINE") return -1;
    if (t.type === endType) return j;
  }
  return -1;
}

function isUrlBracket(
  tokens: Token[],
  openIdx: number,
  closeIdx: number,
): boolean {
  let inner = "";
  for (let j = openIdx + 1; j < closeIdx; j++) {
    inner += tokens[j]!.value;
  }
  return /^(?:https?:\/\/|\/)/i.test(inner);
}

function isSeparatorLine(tokens: Token[], startIdx: number): boolean {
  let count = 0;
  for (let j = startIdx; j < tokens.length; j++) {
    const t = tokens[j]!;
    if (t.type === "NEWLINE" || t.type === "EOF") break;
    if (t.type !== "EQUALS") return false;
    count++;
  }
  return count >= 4;
}

export function wtColorize(text: string, color = "blue"): string {
  color = normalizeColor(color);
  const tokens = tokenize(text);
  let output = "";
  let buf = "";
  let mode: MODE = "normal";

  let scopeEnd: TokenType | null = null;
  let tagIsClose = false;
  let tagDepth = 0;
  let tagName: string | null = null;
  let subName: string | null = null;
  let rawBlockTag: string | null = null;
  let inDefList = false;

  function flush() {
    if (!buf) return;

    const core = buf.trim();
    if (!core) {
      output += buf;
      buf = "";
      return;
    }

    const start = buf.indexOf(core);
    const lead = buf.slice(0, start);
    const trail = buf.slice(start + core.length);

    output += `${lead}##${color}|${core}##${trail}`;
    buf = "";
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.type === "EOF") break;

    switch (mode) {
      case "normal": {
        const prev = tokens[i - 1];
        const next = tokens[i + 1];

        if (token.type === "NEWLINE") {
          inDefList = false;
          flush();
          output += token.value;
          break;
        }

        // 文中の _ は通常テキスト（行末の「 _」のみ強制改行として素通し）
        if (token.type === "UNDERSCORE") {
          const isLineBreak =
            prev?.type === "WHITESPACE" &&
            (!next || next.type === "NEWLINE" || next.type === "EOF");
          if (isLineBreak) {
            flush();
            output += token.value;
          } else {
            buf += token.value;
          }
          break;
        }

        // = は行頭の「= 」（中央揃え）と「====」（区切り）のみ構文扱い
        if (token.type === "EQUALS") {
          if (token.lineStart && next?.type === "WHITESPACE") {
            flush();
            output += token.value;
          } else if (token.lineStart && isSeparatorLine(tokens, i)) {
            flush();
            while (tokens[i]?.type === "EQUALS") {
              output += tokens[i]!.value;
              i++;
            }
            i--;
          } else {
            buf += token.value;
          }
          break;
        }

        // : は定義リスト（行頭「: 」とその後の「 : 」）のみ構文扱い
        if (token.type === "COLON") {
          if (token.lineStart && next?.type === "WHITESPACE") {
            flush();
            output += token.value;
            inDefList = true;
          } else if (
            inDefList &&
            prev?.type === "WHITESPACE" &&
            next?.type === "WHITESPACE"
          ) {
            flush();
            output += token.value;
            inDefList = false;
          } else {
            buf += token.value;
          }
          break;
        }

        // 行頭見出し（+ / ++ / +*）は後ろに空白（または * + 空白）があるときのみ
        if (token.type === "HEADING_MARKER") {
          if (next?.type === "WHITESPACE") {
            flush();
            output += token.value;
          } else if (
            next?.type === "STAR" &&
            tokens[i + 2]?.type === "WHITESPACE"
          ) {
            flush();
            output += token.value + next.value;
            i++;
          } else {
            buf += token.value;
          }
          break;
        }

        // 行頭リスト（* / #）は後ろに空白があるときのみ
        if (token.type === "LIST_BULLET" || token.type === "LIST_NUMBER") {
          if (next?.type === "WHITESPACE") {
            flush();
            output += token.value;
          } else {
            buf += token.value;
          }
          break;
        }

        // 行頭引用（>）は後ろが空白・改行・EOF のときのみ
        if (token.type === "BLOCKQUOTE_MARKER") {
          if (
            !next ||
            next.type === "WHITESPACE" ||
            next.type === "NEWLINE" ||
            next.type === "EOF"
          ) {
            flush();
            output += token.value;
          } else {
            buf += token.value;
          }
          break;
        }

        // 既存の色指定 ##color|text## はスキップ
        if (token.type === "COLOR_MARKER") {
          const closeIdx = findClosing(tokens, i, "COLOR_MARKER", true);
          let hasPipe = false;
          if (closeIdx !== -1) {
            for (let j = i + 1; j < closeIdx; j++) {
              if (tokens[j]!.type === "PIPE") {
                hasPipe = true;
                break;
              }
            }
          }
          if (closeIdx !== -1 && hasPipe) {
            flush();
            output += token.value;
            mode = "scope";
            scopeEnd = "COLOR_MARKER";
          } else {
            flush();
            output += token.value;
          }
          break;
        }

        // [URL テキスト] のみ外部リンクとしてスキップ（[データ削除済] や未閉じ [ は通常テキスト）
        if (token.type === "BRACKET_OPEN") {
          const closeIdx = findClosing(tokens, i, "BRACKET_CLOSE", true);
          if (closeIdx !== -1 && isUrlBracket(tokens, i, closeIdx)) {
            flush();
            output += token.value;
            mode = "scope";
            scopeEnd = "BRACKET_CLOSE";
          } else {
            buf += token.value;
          }
          break;
        }

        // @@ ... @@（空白のみはスキップ、文字があれば外から色付け）
        if (token.type === "RAW_OPEN") {
          const closeIdx = findClosing(tokens, i, "RAW_OPEN", true);
          if (closeIdx === -1) {
            buf += token.value;
            break;
          }
          let inner = "";
          let hasColorMarker = false;
          for (let j = i + 1; j < closeIdx; j++) {
            const t = tokens[j]!;
            inner += t.value;
            if (t.type === "COLOR_MARKER") hasColorMarker = true;
          }
          if (!inner.trim() || hasColorMarker) {
            flush();
            output += token.value;
            mode = "scope";
            scopeEnd = "RAW_OPEN";
          } else {
            for (let j = i; j <= closeIdx; j++) {
              buf += tokens[j]!.value;
            }
            i = closeIdx;
          }
          break;
        }

        if (TEXT_LIKE.has(token.type)) {
          buf += token.value;
          break;
        }

        // インラインスコープ（同一行に閉じがある場合のみ）
        const inlineEnd = INLINE_SCOPES.get(token.type);
        if (inlineEnd) {
          if (findClosing(tokens, i, inlineEnd, true) !== -1) {
            flush();
            output += token.value;
            mode = "scope";
            scopeEnd = inlineEnd;
          } else {
            buf += token.value;
          }
          break;
        }

        // ブロックスコープ（閉じが存在する場合のみ）
        const blockEnd = BLOCK_SCOPES.get(token.type);
        if (blockEnd) {
          if (findClosing(tokens, i, blockEnd, false) !== -1) {
            flush();
            output += token.value;
            mode = "scope";
            scopeEnd = blockEnd;
          } else {
            buf += token.value;
          }
          break;
        }

        // [[ ... ]] タグ（閉じが存在する場合のみ）
        if (token.type === "BLOCK_OPEN" || token.type === "BLOCK_END_OPEN") {
          if (findClosing(tokens, i, "BLOCK_CLOSE", false) !== -1) {
            flush();
            output += token.value;
            mode = "tag";
            tagIsClose = token.type === "BLOCK_END_OPEN";
            tagDepth = 1;
            tagName = null;
            subName = null;
          } else {
            buf += token.value;
          }
          break;
        }

        flush();
        output += token.value;
        break;
      }

      case "scope": {
        output += token.value;
        if (token.type === scopeEnd) {
          mode = "normal";
          scopeEnd = null;
        }
        break;
      }

      case "tag": {
        output += token.value;

        if (token.type === "IDENTIFIER") {
          if (!tagName) {
            tagName = token.value.toLowerCase();
          } else if (!subName) {
            subName = token.value.toLowerCase();
          }
        }

        if (token.type === "BLOCK_OPEN" || token.type === "BLOCK_END_OPEN") {
          tagDepth++;
        } else if (token.type === "BLOCK_CLOSE") {
          tagDepth--;
          if (tagDepth === 0) {
            if (
              !tagIsClose &&
              tagName &&
              (RAW_BLOCKS.has(tagName) ||
                (tagName === "module" && subName === "css"))
            ) {
              mode = "raw_block";
              rawBlockTag = tagName;
            } else {
              mode = "normal";
            }
            tagName = null;
            subName = null;
          }
        }
        break;
      }

      case "raw_block": {
        output += token.value;
        const nextToken = tokens[i + 1];

        if (
          token.type === "BLOCK_END_OPEN" &&
          nextToken?.value.toLowerCase() === rawBlockTag
        ) {
          mode = "tag";
          tagIsClose = true;
          tagDepth = 1;
          tagName = null;
          subName = null;
          rawBlockTag = null;
        }
        break;
      }
    }
  }

  flush();
  return output;
}
