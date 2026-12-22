import type { ImportedRow } from "@beacon/db-clickhouse";

/** A failure that a retry would only repeat. Its message is shown to the person who started the import. */
export class ImportError extends Error {
  override name = "ImportError";
}

/** The source did not answer or failed; worth retrying. The message is safe to show. */
export class SourceDownError extends Error {
  override name = "SourceDownError";
}

/** The source asked us to slow down. */
export class WaitError extends Error {
  override name = "WaitError";

  constructor(readonly ms: number) {
    super("The source is rate limiting Beacon");
  }
}

/** Reads one source in numbered steps. Steps must be the same on every attempt: a retry skips finished ones. */
export interface ImportReader {
  steps: number;
  read(step: number, out: ImportWriter): Promise<void>;
}

export interface StepTally {
  rows: number;
  skipped: number;
  issues: string[];
}

const BATCH_ROWS = 10_000;
/** Same limit as ingest puts on text fields, in code points. */
const MAX_TEXT = 500;
const MAX_ISSUES_PER_STEP = 5;

// What the tools write when they have no value.
const MISSING = new Set([
  "",
  "(not set)",
  "(none)",
  "(not provided)",
  "(other)",
  "(direct)",
  "(data not available)",
]);

function clip(value: string): string {
  return value.length > MAX_TEXT
    ? [...value].slice(0, MAX_TEXT).join("")
    : value;
}

/** Collects one step's rows and inserts them in batches. */
export class ImportWriter {
  readonly tally: StepTally = { rows: 0, skipped: 0, issues: [] };
  private batch: ImportedRow[] = [];

  constructor(
    private readonly insert: (rows: ImportedRow[]) => Promise<void>,
  ) {}

  /** The day's totals. */
  async total(row: Omit<ImportedRow, "dimension" | "value">): Promise<void> {
    await this.push({ ...row, dimension: "", value: "" });
  }

  /** A breakdown row; a missing value or an empty count is left out, like in Beacon's own breakdowns. */
  async add(
    row: Omit<ImportedRow, "value"> & { value: string | null | undefined },
  ): Promise<void> {
    const value = row.value?.trim() ?? "";

    if (!MISSING.has(value) && row.visitors + row.count > 0) {
      await this.push({ ...row, value: clip(value) });
    }
  }

  /** Counts a row that could not be read; the first few are listed for the person. */
  skip(reason: string): void {
    this.tally.skipped++;
    this.note(reason);
  }

  /** Something the person should know about the result. */
  note(issue: string): void {
    const { issues } = this.tally;

    if (issues.length < MAX_ISSUES_PER_STEP && !issues.includes(issue)) {
      issues.push(issue);
    }
  }

  async flush(): Promise<void> {
    if (this.batch.length > 0) {
      const batch = this.batch;

      this.batch = [];
      await this.insert(batch);
    }
  }

  private async push(row: ImportedRow): Promise<void> {
    this.batch.push(row);
    this.tally.rows++;

    if (this.batch.length >= BATCH_ROWS) {
      await this.flush();
    }
  }
}

export interface ImportStore {
  /** Steps finished by earlier attempts. */
  cursor: number;
  /** Deletes what an interrupted attempt wrote for this and later steps. */
  clearFrom(step: number): Promise<void>;
  insert(step: number, rows: ImportedRow[]): Promise<void>;
  /** Records a finished step; false when the import was deleted meanwhile. */
  finishStep(step: number, tally: StepTally): Promise<boolean>;
}

/**
 * Runs the steps that are left. A step counts only once it is recorded, and whatever an unrecorded
 * one wrote is deleted first, so stopping anywhere and running again never counts a row twice.
 */
export async function runSteps(
  reader: ImportReader,
  store: ImportStore,
  shouldPause: () => boolean,
): Promise<"done" | "paused" | "deleted"> {
  await store.clearFrom(store.cursor);

  for (let step = store.cursor; step < reader.steps; step++) {
    if (shouldPause()) {
      return "paused";
    }

    const out = new ImportWriter((rows) => store.insert(step, rows));

    await reader.read(step, out);
    await out.flush();

    if (!(await store.finishStep(step, out.tally))) {
      return "deleted";
    }
  }

  return "done";
}
