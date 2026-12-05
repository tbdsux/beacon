import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { migrationChecksum, splitStatements } from "./migrate";

describe("splitStatements", () => {
  it("splits on trailing semicolons and drops comment-only chunks", () => {
    const sql = `-- header comment
CREATE TABLE a (x UInt8) ENGINE = Memory;

CREATE VIEW v AS
SELECT x -- inline; comment
FROM a;
-- trailing comment
`;

    expect(splitStatements(sql)).toEqual([
      "-- header comment\nCREATE TABLE a (x UInt8) ENGINE = Memory",
      "CREATE VIEW v AS\nSELECT x -- inline; comment\nFROM a",
    ]);
  });
});

describe("migrationChecksum", () => {
  it("hashes CRLF files like LF and keeps the raw hash of LF files", () => {
    const lf = "CREATE TABLE a (x UInt8) ENGINE = Memory;\n";
    const raw = createHash("sha256").update(lf).digest("hex");

    expect(migrationChecksum(lf)).toBe(raw);
    expect(migrationChecksum(lf.replace(/\n/g, "\r\n"))).toBe(raw);
  });
});
