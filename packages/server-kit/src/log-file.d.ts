export class LogFile {
  constructor(path: string, maxBytes: number, keep: number);
  write(line: string): void;
  close(): Promise<void>;
}
