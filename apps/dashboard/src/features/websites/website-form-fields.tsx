import { withForm } from "@/components/form/use-app-form";
import { defaultWebsiteInput } from "@/lib/schemas/websites";

const TIME_ZONES = [
  "UTC",
  ...Intl.supportedValuesOf("timeZone").filter((tz) => tz !== "UTC"),
];

export type WebsiteFieldSection = "general" | "tracking" | "filtering";

/** Fields shared by the create dialog and the settings cards. */
export const WebsiteFormFields = withForm({
  defaultValues: defaultWebsiteInput,
  props: { sections: [] as readonly WebsiteFieldSection[] },
  render: ({ form, sections }) => (
    <div className="grid gap-4">
      {sections.includes("general") && (
        <>
          <form.AppField name="name">
            {(f) => <f.TextField label="Name" placeholder="My blog" />}
          </form.AppField>
          <form.AppField name="domain">
            {(f) => <f.TextField label="Domain" placeholder="example.com" />}
          </form.AppField>
          <form.AppField name="timezone">
            {(f) => (
              <f.SelectField
                label="Reporting timezone"
                // Keep a zone this browser doesn't list selectable, e.g. Asia/Kolkata saved by Firefox
                // (Chrome lists Asia/Calcutta) or a detected Etc/GMT+5 (Chrome lists no Etc/* zones).
                options={(TIME_ZONES.includes(f.state.value)
                  ? TIME_ZONES
                  : [f.state.value, ...TIME_ZONES]
                ).map((tz) => ({ value: tz, label: tz }))}
              />
            )}
          </form.AppField>
        </>
      )}
      {sections.includes("tracking") && (
        <>
          <form.AppField name="trackOutbound">
            {(f) => (
              <f.SwitchField
                label="Outbound link clicks"
                description="Track clicks to other domains."
              />
            )}
          </form.AppField>
          <form.AppField name="trackDownloads">
            {(f) => (
              <f.SwitchField
                label="File downloads"
                description="Track clicks on links to PDFs, ZIPs and other files."
              />
            )}
          </form.AppField>
          <form.AppField name="trackWebVitals">
            {(f) => (
              <f.SwitchField
                label="Core Web Vitals"
                description="Collect LCP, INP, CLS and TTFB from real visitors."
              />
            )}
          </form.AppField>
          <form.AppField name="trackNotFound">
            {(f) => (
              <f.SwitchField
                label="404 pages"
                description="Record visits to pages that do not exist."
              />
            )}
          </form.AppField>
          <form.AppField name="trackForms">
            {(f) => (
              <f.SwitchField
                label="Form submits"
                description="Record which form was submitted, never what was typed into it."
              />
            )}
          </form.AppField>
          <form.AppField name="trackErrors">
            {(f) => (
              <f.SwitchField
                label="JavaScript errors"
                description="Collect uncaught errors with their stack traces. An error message can contain whatever your code puts in it."
              />
            )}
          </form.AppField>
        </>
      )}
      {sections.includes("filtering") && (
        <>
          <form.AppField name="respectDnt">
            {(f) => (
              <f.SwitchField
                label="Respect Do Not Track / GPC"
                description="Drop events from browsers that send DNT: 1 or Sec-GPC: 1."
              />
            )}
          </form.AppField>
          <form.AppField name="excludeDatacenters">
            {(f) => (
              <f.SwitchField
                label="Exclude datacenter traffic"
                description="Drop visits from cloud provider IPs, which are mostly bots. Also drops people on a VPN hosted there. Events sent with an API key are kept."
              />
            )}
          </form.AppField>
          <form.AppField name="allowedHostnames">
            {(f) => (
              <f.ListField
                label="Allowed hostnames"
                placeholder={"example.com\nstaging.example.com"}
                description="One per line; subdomains are included. Empty means the domain above."
              />
            )}
          </form.AppField>
          <form.AppField name="excludedPaths">
            {(f) => (
              <f.ListField
                label="Excluded paths"
                placeholder={"/admin/*\n/preview"}
                description="Exact paths, or prefixes ending in *."
              />
            )}
          </form.AppField>
          <form.AppField name="excludedIps">
            {(f) => (
              <f.ListField
                label="Excluded IPs"
                placeholder={"203.0.113.7\n10.0.0.0/8"}
                description="IPs or CIDR ranges, checked in memory and never stored."
              />
            )}
          </form.AppField>
        </>
      )}
    </div>
  ),
});
