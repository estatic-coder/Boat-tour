const REDACT_KEYS = /(secret|token|password|apikey|api_key|authorization|sig)/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACT_KEYS.test(k) ? '[REDACTED]' : redact(v);
    }
    return out;
  }
  return value;
}

export class StructuredLogger {
  constructor(private readonly serviceName: string) {}

  info(message: string, meta?: Record<string, unknown>): void {
    console.log(
      JSON.stringify({
        level: 'info',
        service: this.serviceName,
        ts: new Date().toISOString(),
        message,
        ...(meta ? (redact(meta) as Record<string, unknown>) : {}),
      }),
    );
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    console.warn(
      JSON.stringify({
        level: 'warn',
        service: this.serviceName,
        ts: new Date().toISOString(),
        message,
        ...(meta ? (redact(meta) as Record<string, unknown>) : {}),
      }),
    );
  }

  error(message: string, meta?: Record<string, unknown>): void {
    console.error(
      JSON.stringify({
        level: 'error',
        service: this.serviceName,
        ts: new Date().toISOString(),
        message,
        ...(meta ? (redact(meta) as Record<string, unknown>) : {}),
      }),
    );
  }
}
