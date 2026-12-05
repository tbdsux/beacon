import { describe, expect, it } from "vitest";
import { csvSafe, exportColumns } from "./exports.worker";

describe("exportColumns", () => {
  it("neutralizes visitor text in CSV exports only", () => {
    const csv = exportColumns(true);

    for (const column of ["event_name", "page_title", "url_query", "city"]) {
      expect(csv).toContain(csvSafe(column));
    }

    expect(csv.match(/match\(/g)).toHaveLength(21);
    expect(csv).not.toContain(csvSafe("event_type"));
    expect(csv).not.toContain(csvSafe("visit_id"));
    expect(exportColumns(false)).not.toContain("match(");
  });

  it("quotes cells starting with formula triggers", () => {
    expect(csvSafe("city")).toBe(
      "if(match(city, '^[ \\t\\r\\n]*[=+@-]|^[\\t\\r\\n]'), concat('''', city), city) AS city",
    );
  });
});
