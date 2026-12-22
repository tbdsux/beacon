// A fake Google and Umami for trying imports and Search Console without real accounts, plus a sample
// Plausible export. Set IMPORT_TEST_SERVER to the printed address for the dashboard and the worker.
// Usage: pnpm --filter @beacon/scripts fake-sources [port] [zip path]
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FAKE_CLIENT,
  FAKE_UMAMI_KEY,
  FAKE_UMAMI_WEBSITE,
  plausibleExport,
  startFakeSources,
  storedZip,
} from "@beacon/shared/testing";

const [port = "4010", zip = join(tmpdir(), "plausible-sample.zip")] =
  process.argv.slice(2);
const fake = await startFakeSources(Number(port));

await writeFile(zip, storedZip(plausibleExport()));

console.log(`IMPORT_TEST_SERVER=${fake.url}

Google (Settings → Google)
  client ID      ${FAKE_CLIENT.clientId}
  client secret  ${FAKE_CLIENT.clientSecret}
Umami
  address        ${fake.url}/umami
  website ID     ${FAKE_UMAMI_WEBSITE}
  API key        ${FAKE_UMAMI_KEY}
Plausible        ${zip}

Refuse the next 3 data requests for quota, or revoke every token:
  curl -d '{"quotaErrors":3}' ${fake.url}/control
  curl -d '{"revoke":true}' ${fake.url}/control`);
