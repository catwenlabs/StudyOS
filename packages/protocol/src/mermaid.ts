const MERMAID_HEADER_RE =
  /^(flowchart(?:\s+(?:TB|TD|BT|RL|LR))?|graph(?:\s+(?:TB|TD|BT|RL|LR))?|sequenceDiagram|stateDiagram(?:-v2)?)\b/i;

const FLOWCHART_HEADER_RE = /^(flowchart|graph)\b/i;

/**
 * Clean inner ASCII double quotes inside an already double-quoted Mermaid label.
 * Mermaid's flowchart lexer rejects nested `"` (including CSV-style `""...""`).
 */
function escapeInnerQuotes(inner: string): string {
  if (!inner.includes('"')) return inner;

  // Normalize escaped quotes `\"` first so paired replacement sees plain quotes.
  let cleaned = inner.replace(/\\"/g, '"');

  // Replace doubled-quote spans `""text""` -> `「text」`
  cleaned = cleaned.replace(/""([^"\n]+?)""/g, "「$1」");

  // Replace single paired inner quotes `"text"` -> `「text」`
  cleaned = cleaned.replace(/"([^"\n]+?)"/g, "「$1」");

  // Replace any remaining stray ASCII double quote with HTML entity `&quot;`
  cleaned = cleaned.replace(/"/g, "&quot;");
  return cleaned;
}

/**
 * Sanitize a single Mermaid flowchart line for the most common LLM syntax bugs:
 * 1. Full-width arrow typos (`——>`, `—->`)
 * 2. Hybrid/broken pipe edge labels like `C -.->|"两回事".- G` or `A -->|text|--> B`
 * 3. Nested ASCII double quotes inside double-quoted node shapes or edge labels
 */
function sanitizeFlowchartLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("%%")) return line;

  let out = line;

  // 1. Normalize full-width dash arrows accidentally produced by LLMs
  out = out.replace(/—+>/g, "-->");

  // 2. Fix malformed pipe-labeled edges where the LLM forgot closing `|` and appended `.->`/`.-`/`-->`
  //    e.g. `C -.->|"两回事".- G` -> `C -.->|"两回事"| G`
  out = out.replace(
    /(-+\.-*>?|--+>|==+>|---+|-+\.-)\s*\|([^|\n]+?)\s*(?:\.->|\.-|-->|==>)\s+/g,
    "$1|$2| "
  );
  //    e.g. `C -.->|"两回事"|.- G` -> `C -.->|"两回事"| G`
  out = out.replace(
    /(-+\.-*>?|--+>|==+>|---+|-+\.-)\s*\|([^|\n]+?)\|\s*(?:\.->|\.-|-->|==>)\s+/g,
    "$1|$2| "
  );

  // 3. Clean nested double quotes inside quoted edge labels:
  //    a) `A -- "label""quoted""" --> B`
  out = out.replace(
    /(--|-\.|==)\s+"([^\n]*?)"\s+(-->|---|==>|===|\.-|\.->)/g,
    (_m, left: string, inner: string, right: string) =>
      `${left} "${escapeInnerQuotes(inner)}" ${right}`
  );
  //    b) `A -->|"label""quoted"""| B`
  out = out.replace(
    /\|"([^\n|]*?)"\|/g,
    (_m, inner: string) => `|"${escapeInnerQuotes(inner)}"|`
  );

  // 4. Clean nested double quotes inside quoted node shape labels.
  //    Order multi-character delimiters before single-character ones.
  const nodeShapePatterns: Array<[RegExp, string, string]> = [
    [/\(\(\("([^\n]*?)"\)\)\)/g, '((("', '")))'],
    [/\(\["([^\n]*?)"\]\)/g, '(["', '"])'],
    [/\[\["([^\n]*?)"\]\]/g, '[["', '"]]'],
    [/\(\("([^\n]*?)"\)\)/g, '(("', '"))'],
    [/\[\("([^\n]*?)"\)\]/g, '[("', '")]'],
    [/\{\{"([^\n]*?)"\}\}/g, '{{"', '"}}'],
    [/\[\/"([^\n]*?)"\/\]/g, '[/"', '"/]'],
    [/\[\\"([^\n]*?)"\\\]/g, '[\\"', '"\\]'],
    [/\[\/"([^\n]*?)"\\\]/g, '[/"', '"\\]'],
    [/\[\\"([^\n]*?)"\/\]/g, '[\\"', '"/]'],
    [/\["([^\n]*?)"\]/g, '["', '"]'],
    [/\{"([^\n]*?)"\}/g, '{"', '"}'],
    [/\("([^\n]*?)"\)/g, '("', '")'],
  ];

  for (const [re, open, close] of nodeShapePatterns) {
    out = out.replace(re, (_m, inner: string) => `${open}${escapeInnerQuotes(inner)}${close}`);
  }

  return out;
}

/**
 * Clean up markdown fences, line endings, and common LLM-induced Mermaid syntax issues.
 * Safe to run idempotently on both backend (save/review) and frontend (render).
 */
export function sanitizeMermaidCode(raw: string): string {
  let code = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  if (!code) return "";

  const lines = code.split("\n").map((line) => line.replace(/^\u3000+/g, "  "));
  const firstNonEmpty = lines.find((l) => l.trim().length > 0)?.trim() ?? "";

  if (FLOWCHART_HEADER_RE.test(firstNonEmpty)) {
    return lines
      .map((line, idx) => (idx === 0 ? line.trim() : sanitizeFlowchartLine(line)))
      .join("\n")
      .trim();
  }

  return lines.join("\n").trim();
}

export interface MermaidValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Lightweight, DOM-free structural syntax check for Mermaid diagrams.
 * Catches common LLM errors early in Node (API L1/L2 review) without needing a browser.
 */
export function validateMermaidSyntax(code: string): MermaidValidationResult {
  const trimmed = String(code ?? "").trim();
  const errors: string[] = [];

  if (!trimmed) {
    return { valid: false, errors: ["diagram 的 mermaid 内容为空"] };
  }

  const lines = trimmed
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("%%"));

  if (lines.length === 0 || !MERMAID_HEADER_RE.test(lines[0])) {
    errors.push("diagram 的 mermaid 语法缺少合法图类型声明");
    return { valid: false, errors };
  }

  if (lines.length < 2) {
    errors.push("diagram 的 mermaid 图表缺少节点或连线内容");
    return { valid: false, errors };
  }

  if (FLOWCHART_HEADER_RE.test(lines[0])) {
    let subgraphDepth = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];

      if (/^subgraph\b/i.test(line)) {
        subgraphDepth += 1;
        continue;
      }
      if (/^end\s*$/i.test(line)) {
        subgraphDepth -= 1;
        if (subgraphDepth < 0) {
          errors.push(`第 ${i + 1} 行存在多余的 end 闭合关键字`);
          subgraphDepth = 0;
        }
        continue;
      }

      // Skip styling/class directives
      if (/^(style|classDef|class|linkStyle|click|direction)\b/i.test(line)) {
        continue;
      }

      // Detect unescaped doubled quotes `""` anywhere on the line
      if (/""/.test(line)) {
        errors.push(`第 ${i + 1} 行包含非法嵌套双引号（""），请改用中文引号「」`);
      }

      // Count unescaped double quotes (must be even on single-line definitions)
      const quoteCount = (line.match(/"/g) ?? []).length;
      if (quoteCount % 2 !== 0) {
        errors.push(`第 ${i + 1} 行双引号未成对闭合`);
      }

      // Detect malformed pipe edge labels: hybrid arrow like `-.->|"text".-` or unclosed `|label`
      if (/(-+\.-*>?|--+>|==+>|---+|-+\.-)\s*\|[^|\n]*?(?:\.->|\.-|-->|==>)\s+/.test(line)) {
        errors.push(`第 ${i + 1} 行连线箭头语法混拼（如 -.->|...|.-），请改为 -.->|"说明"|`);
      } else if (/(-+\.-*>?|--+>|==+>|---+|-+\.-)\s*\|[^|\n]+$/.test(line)) {
        errors.push(`第 ${i + 1} 行连线文字标签缺少闭合竖线 |`);
      }
    }

    if (subgraphDepth > 0) {
      errors.push(`subgraph 缺少 ${subgraphDepth} 个对应的 end 闭合`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
