export interface Diagnosis {
  kind: string;
  /** What broke, in one sentence. */
  title: string;
  fix: string;
  errorLine: string;
  excerpt: string[];
  file?: string;
  line?: number;
  missingFile?: string;
}
export function diagnose(log: string[] | string): Diagnosis | null;
/** The log without times, colours and the lines of the machine itself. */
export function tidy(log: string[] | string): string[];
