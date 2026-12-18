import { tokenize } from "@wdprlib/parser";
import type { TokenType } from "@wdprlib/parser";

// 疑似テキストを定義
const TEXT_LIKE = new Set<TokenType>([
  // 基本テキスト
  "TEXT",
  "IDENTIFIER", // 英数字の塊
  "WHITESPACE", // 空白

  // テキストに混ざる記号
  "PIPE", // | (テーブルはTABLE_MARKER、リンク/タグ内は別モード)
  "COLON", // :
  "SLASH", // / ("5370/NULL"的な)
  "STAR", // * (行頭リストはLIST_BULLET)
  "HASH", // # (行頭番号はLIST_NUMBER、## は COLOR_MARKER)
  "AT", // @
  "AMPERSAND", // &
  "BACKSLASH", // \ (行末改行はBACKSLASH_BREAK)
  "QUOTED_STRING", // "..." (タグ内はinTag)
  "LEFT_DOUBLE_ANGLE", // <<
  "RIGHT_DOUBLE_ANGLE", // >>

  // 装飾構文
  "BOLD_MARKER", // **
  "ITALIC_MARKER", // //
  "UNDERLINE_MARKER", // __
  "STRIKE_MARKER", // --
  "SUPER_MARKER", // ^^
  "SUB_MARKER", // ,,
  "MONO_MARKER", // {{
  "MONO_CLOSE", // }}
]);

const SKIP_SCOPES = new Map<TokenType, TokenType>([
  ["COMMENT_OPEN", "COMMENT_CLOSE"], // [!-- ... --]
  ["LINK_OPEN", "LINK_CLOSE"], // [[[ ... ]]]
  ["BRACKET_OPEN", "BRACKET_CLOSE"], // [URL テキスト]
  ["BRACKET_STAR", "BRACKET_CLOSE"], // [*URL テキスト]
  ["RAW_OPEN", "RAW_OPEN"], // @@ ... @@（両方RAW_OPENなのは仕様）
  ["RAW_BLOCK_OPEN", "RAW_BLOCK_CLOSE"], // @< ... >@
  ["CODE_OPEN", "CODE_CLOSE"], // [[code]]...[[/code]]
  ["BRACKET_ANCHOR", "BRACKET_CLOSE"], // [#名前]
]);

const RAW_BLOCKS = new Set(["code", "html"]);

type MODE = "normal" | "scope" | "raw_block" | "tag";

export function wtColorize(text: string, color = "blue"): string {
  color = color.replace(/^#/, "");
  const tokens = tokenize(text);
  let output = "";
  let buf = "";
  let mode: MODE = "normal";

  let scopeEnd: TokenType | null = null;
  let tagIsClose = false;
  let tagName: string | null = null;
  let subName: string | null = null;
  let rawBlockTag: string | null = null;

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
    if (token.type == "EOF") break;

    switch (mode) {
      case "normal": {
        if (TEXT_LIKE.has(token.type)) {
          buf += token.value;
          break;
        }

        flush();
        output += token.value;

        const end = SKIP_SCOPES.get(token.type);
        if (end) {
          mode = "scope";
          scopeEnd = end;
        } else if (
          token.type === "BLOCK_OPEN" ||
          token.type === "BLOCK_END_OPEN"
        ) {
          mode = "tag";
          tagIsClose = token.type === "BLOCK_END_OPEN";
          tagName = null;
          subName = null;
        }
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

        if (token.type == "BLOCK_CLOSE") {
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

if (import.meta.main) {
  const text = await Bun.file("temp/SCP-6718.txt").text();
  console.log(wtColorize(text));
}
