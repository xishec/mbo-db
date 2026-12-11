import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import templateUrl from "../../../assets/seg-permit-template.xlsx?url";
import type { BirdEvent, ProgramsMap, SpeciesAliasesMap } from "../../../types";
import { buildSEGExcelRows } from "./segPermitUtils";

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const SHEET_NAMESPACE = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

export async function buildSEGWorkbook(captures: BirdEvent[], programs: ProgramsMap, aliases: SpeciesAliasesMap) {
  const response = await fetch(templateUrl);
  if (!response.ok) throw new Error("Unable to load the Ministry spreadsheet template.");

  // Fill only the worksheet data; keep the Ministry's styles, column widths,
  // default font, header notes and other workbook parts byte-for-byte intact.
  const parts = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const sheet = new DOMParser().parseFromString(strFromU8(parts[SHEET_PATH]), "application/xml");
  const data = sheet.getElementsByTagNameNS(SHEET_NAMESPACE, "sheetData")[0];
  const sampleRow = data?.children[1];
  if (!data || !sampleRow) throw new Error("The Ministry template is missing its sample row.");
  const sampleCells = new Map(Array.from(sampleRow.children).map((cell) => [cell.getAttribute("r")?.replace(/\d+$/, ""), cell]));

  data.removeChild(sampleRow);
  const rows = buildSEGExcelRows(captures, programs, aliases);
  rows.forEach((values, index) => {
    const rowNumber = index + 2;
    const row = sampleRow.cloneNode(false) as Element;
    row.setAttribute("r", String(rowNumber));
    // A:N contain the Ministry fields; O:P are blank styled template cells.
    for (let column = 0; column < 16; column++) {
      const letter = String.fromCharCode(65 + column);
      const sampleCell = sampleCells.get(letter);
      const value = values[column];
      if (value == null && !sampleCell) continue;
      const cell = sampleCell ? sampleCell.cloneNode(false) as Element : sheet.createElementNS(SHEET_NAMESPACE, "c");
      cell.setAttribute("r", `${letter}${rowNumber}`);
      cell.removeAttribute("t");
      if (typeof value === "number") {
        const contents = sheet.createElementNS(SHEET_NAMESPACE, "v");
        contents.textContent = String(value);
        cell.appendChild(contents);
      } else if (value != null && value !== "") {
        cell.setAttribute("t", "inlineStr");
        const inlineString = sheet.createElementNS(SHEET_NAMESPACE, "is");
        const contents = sheet.createElementNS(SHEET_NAMESPACE, "t");
        contents.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
        contents.textContent = value;
        inlineString.appendChild(contents);
        cell.appendChild(inlineString);
      }
      row.appendChild(cell);
    }
    data.appendChild(row);
  });

  sheet.getElementsByTagNameNS(SHEET_NAMESPACE, "dimension")[0].setAttribute("ref", `A1:P${rows.length + 1}`);
  parts[SHEET_PATH] = strToU8(new XMLSerializer().serializeToString(sheet));
  return new Blob([new Uint8Array(zipSync(parts))], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
