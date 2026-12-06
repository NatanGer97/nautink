/** A plan file Nautink cannot read at all, such as a `plan.md` with broken front matter. */
export class PlanFormatError extends Error {
  override name: string = 'PlanFormatError';
  readonly file: string;
  readonly line: number;

  constructor(file: string, line: number, message: string) {
    super(`${file}:${String(line)}: ${message}`);
    this.file = file;
    this.line = line;
  }
}
