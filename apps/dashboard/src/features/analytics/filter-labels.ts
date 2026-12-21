import {
  PROP_FILTER_PREFIX,
  type Filter,
  type FilterField,
  type FilterKey,
  type FilterOperator,
} from "@beacon/shared";
import { countryLabel } from "@/lib/format";

export const FILTER_LABELS: Record<FilterKey, string> = {
  path: "Page",
  hostname: "Hostname",
  title: "Page title",
  channel: "Channel",
  referrer: "Referrer",
  referrerUrl: "Referrer URL",
  utmSource: "UTM source",
  utmMedium: "UTM medium",
  utmCampaign: "UTM campaign",
  utmTerm: "UTM term",
  utmContent: "UTM content",
  browser: "Browser",
  browserVersion: "Browser version",
  os: "OS",
  osVersion: "OS version",
  device: "Device",
  screen: "Screen size",
  country: "Country",
  region: "Region",
  city: "City",
  language: "Language",
  event: "Event",
};

export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  is: "is",
  isNot: "is not",
  contains: "contains",
  notContains: "does not contain",
};

export function fieldLabel(field: FilterField): string {
  return field.startsWith(PROP_FILTER_PREFIX)
    ? field.slice(PROP_FILTER_PREFIX.length)
    : FILTER_LABELS[field as FilterKey];
}

/** "Country is not United States, Germany" */
export function describeFilter(field: FilterField, filter: Filter): string {
  // Countries are stored as codes, but a substring of a code is not a country.
  const values =
    field === "country" && (filter.op === "is" || filter.op === "isNot")
      ? filter.values.map(countryLabel)
      : filter.values;

  return `${fieldLabel(field)} ${OPERATOR_LABELS[filter.op]} ${values.join(", ")}`;
}
