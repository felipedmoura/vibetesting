/**
 * Structured JSON-lines logger writing to stderr (stdout is reserved for the
 * RPC protocol). Values under sensitive-looking keys are always redacted.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /**
   * Registers a secret value: it is scrubbed from every log line until the returned
   * function is called. Key-based redaction cannot catch a value echoed inside a message.
   */
  trackSecret(value: string): () => void;
}

const sensitiveKey = /pass(word)?|secret|token|cookie|authorization|api[-_]?key|credential/i;
const REDACTED = '[REDACTED]';

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      sensitiveKey.test(key) ? REDACTED : redact(item, depth + 1),
    ]),
  );
}

export function createLogger(
  write: (line: string) => void = (line) => process.stderr.write(line),
): Logger {
  const secrets = new Set<string>();
  const scrub = (line: string): string => {
    let result = line;
    for (const secret of secrets) {
      // The line is JSON, so a secret may appear in its escaped form.
      for (const form of new Set([secret, JSON.stringify(secret).slice(1, -1)])) {
        result = result.split(form).join(REDACTED);
      }
    }
    return result;
  };
  const log = (level: LogLevel, message: string, fields: LogFields = {}): void => {
    const entry = {
      level,
      time: new Date().toISOString(),
      message,
      ...(redact(fields) as LogFields),
    };
    write(`${scrub(JSON.stringify(entry))}\n`);
  };
  return {
    debug: (message, fields) => log('debug', message, fields),
    info: (message, fields) => log('info', message, fields),
    warn: (message, fields) => log('warn', message, fields),
    error: (message, fields) => log('error', message, fields),
    trackSecret: (value) => {
      if (value === '') return () => undefined;
      secrets.add(value);
      return () => void secrets.delete(value);
    },
  };
}
