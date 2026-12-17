import { Band, BandSize, BirdEventType, getBandGroupMapKey, type BirdEvent, type CaptureFormData } from "../types";
import { AGE_CODE_MAP, getAgeCodeByAlphaCode } from "../types/ageCodes";
import { validateBirdEventForm } from "../types/birdEventErrors";
import { resolveSpeciesKey, SPECIES_MAP } from "../types/species";
import { isActiveBirdEvent } from "../stores/derive";
import type { AppState } from "../stores/useAppStore";
import { isValidDateString } from "./dateUtils";
import type { ExcelCell, ExcelRow } from "./readExcel";

export interface BandingImportRow {
  rowNumber: number;
  bandId: string;
  formData: CaptureFormData;
  bandSize: BandSize;
  errors: string[];
  warnings: string[];
}

type ImportContext = Pick<AppState,
  "programsMap" | "bandIdToBirdEventIdsMap" | "bandResetsMap" | "bandGroupSizesMap" |
  "speciesAliasesMap" | "magicTable" | "volunteersMap" | "volunteerStatsMap"
>;

const REQUIRED_HEADERS = ["Band Number", "Species", "Banding Year", "Banding Month", "Banding Day"];
const MAPPED_HEADERS = new Set([
  ...REQUIRED_HEADERS, "Disposition", "Age", "How Aged", "Sex", "How Sexed", "Bird Status", "Location", "Bander ID", "Scribe",
  "Wing Chord", "Bird Weight", "Weight Time Enter or Paste Here", "Weight Time", "Fat Score",
  "Net Nest Cavity Number", "User Field 1",
].map(normalizeHeader));

function normalizeHeader(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function cellText(value: ExcelCell | undefined): string {
  return String(value ?? "").trim();
}

function readTime(value: ExcelCell | undefined): string {
  if (value === undefined || value === "") return "";
  if (typeof value === "number" && value >= 0 && value < 1) {
    const minutes = Math.round(value * 24 * 60) % (24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  const text = cellText(value);
  const match = text.match(/^(\d{1,2}):(\d{2})(?::00)?$/);
  if (match) return `${match[1].padStart(2, "0")}:${match[2]}`;
  if (/^\d{1,4}$/.test(text)) {
    const padded = text.padStart(4, "0");
    return `${padded.slice(0, 2)}:${padded.slice(2)}`;
  }
  return text;
}

export function getActiveBandEvents(bandId: string, state: ImportContext, events: ReadonlyMap<string, BirdEvent>): BirdEvent[] {
  return (state.bandIdToBirdEventIdsMap[bandId] ?? [])
    .map((id) => events.get(id))
    .filter((event): event is BirdEvent => !!event && isActiveBirdEvent(event, state.bandResetsMap));
}

export function isBandingEvent(event: BirdEvent): boolean {
  return event.birdEventType === BirdEventType.Banded || event.birdEventType === BirdEventType.None;
}

/** Map the supplied banding template without changing existing captures. */
export function buildBandingImport(
  source: ExcelRow[],
  programId: string,
  state: ImportContext,
  events: ReadonlyMap<string, BirdEvent>,
  statusOverride?: string
): BandingImportRow[] {
  const program = state.programsMap[programId];
  if (!program) throw new Error("Choose a program for these banding records.");
  const headerIndex = source.findIndex((row) => row.cells.some((value) => cellText(value) !== ""));
  const header = source[headerIndex];
  if (!header) throw new Error("The file is empty.");
  const headers = header.cells.map((value) => normalizeHeader(cellText(value)));
  const missing = REQUIRED_HEADERS.filter((name) => !headers.includes(normalizeHeader(name)));
  if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}. Put the headers on the first row of the file (the first worksheet for Excel).`);
  const namedHeaders = headers.filter(Boolean);
  if (new Set(namedHeaders).size !== namedHeaders.length) throw new Error("The file contains duplicate column headers.");

  const seenBands = new Map<string, number>();
  const rows: BandingImportRow[] = [];
  for (const row of source.slice(headerIndex + 1)) {
    const raw = (name: string) => row.cells[headers.indexOf(normalizeHeader(name))];
    const text = (name: string) => cellText(raw(name));
    if (!text("Band Number")) continue;
    const upper = (name: string) => text(name).toUpperCase();
    const errors: string[] = [];
    const warnings: string[] = [];
    if (row.cells.some((value, index) => cellText(value) !== "" && !headers[index])) {
      errors.push("A populated column has no header.");
    }
    if (row.cells.some((value, index) => !(statusOverride !== undefined && headers[index] === "bird status") &&
      /^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!|UNCALCULATED!)$/.test(cellText(value)))) {
      errors.push("A cell contains an Excel error or an uncalculated formula. Recalculate and save the workbook in Excel.");
    }
    const number = (name: string): string => {
      const value = text(name);
      if (value && (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))) {
        errors.push(`${name} must be a nonnegative number.`);
      }
      return value;
    };
    const rawBandId = text("Band Number").replace(/[\s-]/g, "");
    const bandId = /^\d{8,9}$/.test(rawBandId) ? rawBandId.padStart(9, "0") : rawBandId;
    if (!/^\d{9}$/.test(bandId)) errors.push("Band Number must contain 9 digits (8 digits are padded with a leading zero).");
    const disposition = text("Disposition");
    const speciesCode = disposition === "8" ? "BALO" : disposition === "4" ? "BADE" : upper("Species");
    const species = resolveSpeciesKey(speciesCode, state.speciesAliasesMap);
    if (!SPECIES_MAP[species]) errors.push(`Unknown species: ${speciesCode || "(blank)"}.`);
    const year = text("Banding Year");
    const month = text("Banding Month");
    const day = text("Banding Day");
    const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day) || !isValidDateString(date)) {
      errors.push("Banding Year, Month and Day must form a valid date.");
    }
    const rawAge = upper("Age");
    const age = getAgeCodeByAlphaCode(rawAge) ?? rawAge;
    if (age && !AGE_CODE_MAP[age]) errors.push(`Unknown age: ${rawAge}.`);
    const rawSex = upper("Sex");
    const sex = ({ M: "4", F: "5", U: "0" } as Record<string, string>)[rawSex] ?? rawSex;
    if (sex && !["0", "4", "5"].includes(sex)) errors.push(`Unknown sex: ${rawSex}. Use M, F or U.`);
    const enteredTime = raw("Weight Time Enter or Paste Here");
    const time = readTime(cellText(enteredTime) ? enteredTime : raw("Weight Time"));
    if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.push("Weight Time must be a valid 24-hour time.");
    const notes = [text("User Field 1")];
    header.cells.forEach((name, index) => {
      const value = cellText(row.cells[index]);
      if (value && cellText(name) && !MAPPED_HEADERS.has(normalizeHeader(cellText(name)))) {
        notes.push(`${cellText(name)}: ${value}`);
      }
    });
    const formData: CaptureFormData = {
      programId,
      bandGroup: bandId.slice(0, 7),
      bandLastTwoDigits: bandId.slice(7),
      species,
      wing: number("Wing Chord"),
      age,
      howAged: upper("How Aged"),
      sex,
      howSexed: upper("How Sexed"),
      fat: number("Fat Score"),
      weight: number("Bird Weight"),
      date,
      time,
      bander: upper("Bander ID"),
      scribe: upper("Scribe"),
      net: upper("Net Nest Cavity Number"),
      location: upper("Location") || (program.defaultLocation ?? "").toUpperCase(),
      birdStatus: statusOverride ?? text("Bird Status"),
      birdEventType: BirdEventType.Banded,
      notes: notes.filter(Boolean).join("\n"),
    };
    if (formData.wing && !Number.isInteger(Number(formData.wing))) errors.push("Wing Chord must be a whole number.");
    if (!formData.location) errors.push("Location is required. Fill the Location column or set the program's default location.");
    if (formData.birdStatus && !/^\d{3}$/.test(formData.birdStatus)) errors.push("Bird Status must contain 3 digits.");
    // Net and measurement values are also part of the persisted event ID.
    if (/[.#$[\]/]/.test(formData.net)) errors.push("Net Nest Cavity Number contains a character that cannot be saved.");
    const firstRow = seenBands.get(bandId);
    if (firstRow !== undefined) errors.push(`Duplicate Band Number in this file (first appears on row ${firstRow}).`);
    seenBands.set(bandId, firstRow ?? row.rowNumber);
    const related = getActiveBandEvents(bandId, state, events);
    const existingBanding = related.find(isBandingEvent);
    if (existingBanding) errors.push(`Band already has a banding record on ${existingBanding.date} in ${existingBanding.programId}.`);
    if (!errors.length) {
      for (const { text, severity } of validateBirdEventForm(formData, related, state.magicTable, state.speciesAliasesMap)) {
        (severity === "danger" ? errors : warnings).push(text);
      }
    }
    for (const code of new Set([formData.bander, formData.scribe].filter(Boolean))) {
      if (!state.volunteersMap[code] && !state.volunteerStatsMap[code]) {
        warnings.push(`Unknown volunteer ${code}; saving will add this code to the volunteer list.`);
      }
    }
    const band = new Band(bandId.slice(0, 4), bandId.slice(4));
    rows.push({ rowNumber: row.rowNumber, bandId, formData, errors, warnings,
      bandSize: state.bandGroupSizesMap[getBandGroupMapKey(band)] ?? BandSize.Other });
  }
  if (!rows.length) throw new Error("The file has no banding records.");
  return rows;
}
