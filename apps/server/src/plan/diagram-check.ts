import type { DiagramCheckResponse } from '@nautink/contracts/plan-events';

// `validate_diagram` (ADR-006): Mermaid's own parser, run on the server, so an agent can fix its
// code before it proposes it. Mermaid loads on the first check only.

interface MermaidParser {
  parse: (code: string) => Promise<unknown>;
}

let parser: Promise<MermaidParser> | null = null;

async function loadParser(): Promise<MermaidParser> {
  const loaded: { default: MermaidParser } = await import('mermaid');
  return loaded.default;
}

/** The line Mermaid names in its error (`Parse error on line 3:`), or `null`. */
function lineOf(message: string): number | null {
  const found: string | undefined = /line (\d+)/i.exec(message)?.[1];
  return found === undefined ? null : Number(found);
}

/** Parses the code with Mermaid and says whether it is valid, and if not, why and where. */
export async function checkDiagram(code: string): Promise<DiagramCheckResponse> {
  parser ??= loadParser();
  try {
    await (await parser).parse(code);
    return { isValid: true, error: null, line: null };
  } catch (err) {
    const message: string = err instanceof Error ? err.message : String(err);
    return { isValid: false, error: message, line: lineOf(message) };
  }
}
