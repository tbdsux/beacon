/** Minimal JSON logger: one line per entry, matching the Go service's slog output. */
function write(
  level: string,
  msg: string,
  fields: Record<string, unknown> = {},
) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    msg,
    ...fields,
  });

  if (level === "ERROR") {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const log = {
  info: (msg: string, fields?: Record<string, unknown>) =>
    write("INFO", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) =>
    write("WARN", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) =>
    write("ERROR", msg, fields),
};
