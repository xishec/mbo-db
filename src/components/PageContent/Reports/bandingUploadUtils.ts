import { BirdEventType, type BandResetsMap, type BirdEvent, type SpeciesAliasesMap } from "../../../types";
import { isActiveBirdEvent } from "../../../stores/derive";
import { AGE_CODE_MAP } from "../../../types/ageCodes";
import { getSpeciesDisplayCode, resolveSpeciesKey } from "../../../types/species";
import { isValidDateString } from "../../../utils/dateUtils";
import { formatTime } from "../../../utils/time";

export const BANDING_UPLOAD_TYPES = [
  { id: "banding-aux", label: "Banding — auxiliary markers" },
  { id: "banding-no-markers", label: "Banding — no markers" },
  { id: "recaps-aux", label: "Recaptures — auxiliary markers" },
  { id: "recaps-no-markers", label: "Recaptures — no markers" },
] as const;

export type BandingUploadKind = typeof BANDING_UPLOAD_TYPES[number]["id"];
export const BANDING_UPLOAD_ROW_LIMIT = 3000;

const MARKER_NOTES = /motus|tag|blubird|bluebird/i;
const AGE_CODES = new Set(["U", "AHY", "HY", "L", "SY", "ASY", "TY", "ATY"]);
const HOW_AGED_CODES = new Set([
  "AM", "BP", "BU", "CA", "CC", "CL", "EG", "EY", "FB", "FF", "IC", "LP", "MB", "MR", "NA", "NF", "NL", "NN", "OT", "PC", "PL", "RC", "SK", "TL", "TS", "BO",
]);
const HOW_SEXED_CODES = new Set([
  "BO", "BP", "CC", "CL", "DN", "EG", "EY", "FS", "IC", "LL", "MB", "NA", "OT", "PL", "RC", "TL", "WL", "FF",
]);

export function getBandingUploadCaptures(
  events: Iterable<BirdEvent>,
  kind: BandingUploadKind,
  startDate: string,
  endDate: string,
  bandResetsMap: BandResetsMap
): BirdEvent[] {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    throw new Error("Enter a valid start date and end date.");
  }
  if (startDate > endDate) throw new Error("The start date must be on or before the end date.");

  const banding = kind.startsWith("banding-");
  const markers = kind.endsWith("-aux");
  const captures: BirdEvent[] = [];
  for (const event of events) {
    if (!isActiveBirdEvent(event, bandResetsMap) || !isValidDateString(event.date)) continue;
    if (event.date < startDate || event.date > endDate) continue;
    if (banding ? event.birdEventType !== BirdEventType.Banded
      : event.birdEventType !== BirdEventType.Return && event.birdEventType !== BirdEventType.Repeat) continue;
    const hasMarkers = String(event.birdStatus).trim() === "381" || MARKER_NOTES.test(event.notes || "");
    if (hasMarkers === markers) captures.push(event);
  }

  return captures.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}

export type BandingUploadCellValue = string | number;

/** Map only fields whose meaning is known; unavailable fields remain blank in the supplied template. */
export function buildBandingUploadRow(event: BirdEvent, aliases: SpeciesAliasesMap): Record<string, BandingUploadCellValue> {
  const [year, month, day] = event.date.split("-");
  const age = String(event.age ?? "").trim().toUpperCase();
  const ageCode = AGE_CODE_MAP[age]?.alphaCode ?? age;
  const sex = String(event.sex ?? "").trim().toUpperCase();
  const howAged = String(event.howAged ?? "").trim().toUpperCase();
  const howSexed = String(event.howSexed ?? "").trim().toUpperCase();
  const time = formatTime(event.time);
  const values: Record<string, BandingUploadCellValue> = {
    "Band Number": event.band.id,
    "Species": getSpeciesDisplayCode(resolveSpeciesKey(event.species, aliases), aliases),
    "Banding Year": Number(year),
    "Banding Month": month,
    "Banding Day": day,
    "Recapture Year": Number(year),
    "Recapture Month": month,
    "Recapture Day": day,
    "Age": AGE_CODES.has(ageCode) ? ageCode : "",
    "How Aged": HOW_AGED_CODES.has(howAged) ? howAged : "",
    "Sex": sex === "4" ? "M" : sex === "5" ? "F" : sex === "0" ? "U" : /^[MFU]$/.test(sex) ? sex : "",
    "How Sexed": HOW_SEXED_CODES.has(howSexed) ? howSexed : "",
    "Bird Status": String(event.birdStatus ?? ""),
    "Remarks": event.notes ?? "",
    "Bander ID": event.bander ?? "",
    "Scribe": event.scribe ?? "",
    "Net Nest Cavity Designator": event.net ? "Net" : "",
    "Net Nest Cavity Number": event.net ?? "",
  };

  if (Number.isFinite(event.wing) && event.wing > 0) values["Wing Chord"] = event.wing;
  if (Number.isFinite(event.weight) && event.weight > 0) values["Bird Weight"] = event.weight;
  if (Number.isFinite(event.fat) && event.fat >= 0) values["Fat Score"] = event.fat;
  // Legacy imports name this field WeightTime. Preserve that meaning in the upload.
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    values["Weight Time Enter or Paste Here"] = time.replace(":", "");
    values["Weight Time"] = time;
  }
  return values;
}
