import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import bandingAuxUrl from "../../../assets/banding-uploads/Banding_Data_Upload_Template_AUX_MARKERS_12022026.xlsx?url";
import bandingNoMarkersUrl from "../../../assets/banding-uploads/Banding_Data_Upload_Template_NO_MARKERS_12022026.xlsx?url";
import recapsAuxUrl from "../../../assets/banding-uploads/Recaps_Data_Upload_Template_AUX_MARKERS_12022026.xlsx?url";
import recapsNoMarkersUrl from "../../../assets/banding-uploads/Recaps_Data_Upload_Template_NO_MARKERS_12022026.xlsx?url";
import type { BirdEvent, SpeciesAliasesMap } from "../../../types";
import { BANDING_UPLOAD_ROW_LIMIT, buildBandingUploadRow, type BandingUploadKind, type BandingUploadCellValue } from "./bandingUploadUtils";

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const SHEET_NAMESPACE = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const TEMPLATE_URLS: Record<BandingUploadKind, string> = {
  "banding-aux": bandingAuxUrl,
  "banding-no-markers": bandingNoMarkersUrl,
  "recaps-aux": recapsAuxUrl,
  "recaps-no-markers": recapsNoMarkersUrl,
};

function columnNumber(column: string): number {
  return [...column].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
}

function fillCell(sheet: Document, row: Element, column: string, value: BandingUploadCellValue): void {
  const reference = `${column}${row.getAttribute("r")}`;
  let cell = Array.from(row.children).find((child) => child.getAttribute("r") === reference);
  if (!cell) {
    cell = sheet.createElementNS(SHEET_NAMESPACE, "c");
    cell.setAttribute("r", reference);
    const nextCell = Array.from(row.children).find((child) =>
      columnNumber(child.getAttribute("r")!.replace(/\d+$/, "")) > columnNumber(column));
    row.insertBefore(cell, nextCell ?? null);
  }

  const formula = cell.getElementsByTagNameNS(SHEET_NAMESPACE, "f")[0];
  if (formula) {
    // Keep the template formula and cache the expected result for upload readers
    // that do not recalculate Excel formulas before reading a workbook.
    cell.setAttribute("t", "str");
    let cached = cell.getElementsByTagNameNS(SHEET_NAMESPACE, "v")[0];
    if (!cached) {
      cached = sheet.createElementNS(SHEET_NAMESPACE, "v");
      cell.appendChild(cached);
    }
    cached.textContent = String(value);
    return;
  }

  cell.replaceChildren();
  if (typeof value === "number") {
    cell.removeAttribute("t");
    const contents = sheet.createElementNS(SHEET_NAMESPACE, "v");
    contents.textContent = String(value);
    cell.appendChild(contents);
  } else {
    cell.setAttribute("t", "inlineStr");
    const inlineString = sheet.createElementNS(SHEET_NAMESPACE, "is");
    const contents = sheet.createElementNS(SHEET_NAMESPACE, "t");
    contents.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    contents.textContent = value;
    inlineString.appendChild(contents);
    cell.appendChild(inlineString);
  }
}

export async function buildBandingUploadWorkbook(
  kind: BandingUploadKind,
  captures: BirdEvent[],
  aliases: SpeciesAliasesMap
): Promise<Blob> {
  if (captures.length > BANDING_UPLOAD_ROW_LIMIT) {
    throw new Error(`This export contains ${captures.length.toLocaleString()} records. The template accepts at most 3,000. Choose a shorter date range.`);
  }
  const response = await fetch(TEMPLATE_URLS[kind]);
  if (!response.ok) throw new Error("Unable to load the banding upload template.");

  // Keep every workbook part except the populated upload worksheet unchanged.
  // In that worksheet retain all headers, existing rows, formulas and validation.
  const parts = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const parser = new DOMParser();
  const sheet = parser.parseFromString(strFromU8(parts[SHEET_PATH]), "application/xml");
  const sharedStrings = parser.parseFromString(strFromU8(parts["xl/sharedStrings.xml"]), "application/xml");
  const strings = Array.from(sharedStrings.getElementsByTagNameNS(SHEET_NAMESPACE, "si"))
    .map((item) => item.textContent ?? "");
  const data = sheet.getElementsByTagNameNS(SHEET_NAMESPACE, "sheetData")[0];
  if (!data || sheet.getElementsByTagName("parsererror").length) {
    throw new Error("The banding upload template is invalid.");
  }
  const headers = new Map<string, string>();
  const rows = new Map(Array.from(data.children).map((row) => [Number(row.getAttribute("r")), row]));
  const headerRow = rows.get(1);
  if (!headerRow) throw new Error("The banding upload template is missing its headers.");
  for (const cell of Array.from(headerRow.children)) {
    const value = cell.getElementsByTagNameNS(SHEET_NAMESPACE, "v")[0]?.textContent ?? "";
    const header = cell.getAttribute("t") === "s" ? strings[Number(value)] : cell.textContent ?? "";
    headers.set(header, cell.getAttribute("r")!.replace(/\d+$/, ""));
  }

  captures.forEach((capture, index) => {
    const row = rows.get(index + 2);
    if (!row) throw new Error("The banding upload template is missing a data row.");
    for (const [header, value] of Object.entries(buildBandingUploadRow(capture, aliases))) {
      const column = headers.get(header);
      if (column && value !== "") fillCell(sheet, row, column, value);
    }
  });
  parts[SHEET_PATH] = strToU8(new XMLSerializer().serializeToString(sheet));
  return new Blob([new Uint8Array(zipSync(parts))], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
