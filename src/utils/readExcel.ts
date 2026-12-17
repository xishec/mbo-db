import { strFromU8, unzipSync } from "fflate";

export type ExcelCell = string | number;
export interface ExcelRow {
  rowNumber: number;
  cells: ExcelCell[];
}

const SPREADSHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIP_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Read the first worksheet, including cached Excel formula results. */
export async function readExcel(file: File): Promise<ExcelRow[]> {
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error("Choose an .xlsx workbook. Save older Excel files as .xlsx first.");
  }

  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error("Unable to read this workbook. Choose an unencrypted .xlsx file.");
  }

  const parser = new DOMParser();
  const readXml = (path: string): Document => {
    if (!parts[path]) throw new Error(`The workbook is missing ${path}.`);
    const document = parser.parseFromString(strFromU8(parts[path]), "application/xml");
    if (document.getElementsByTagName("parsererror").length) {
      throw new Error("The workbook contains invalid worksheet data.");
    }
    return document;
  };

  const workbook = readXml("xl/workbook.xml");
  const firstSheet = workbook.getElementsByTagNameNS(SPREADSHEET_NS, "sheet")[0];
  const relationshipId = firstSheet?.getAttributeNS(RELATIONSHIP_NS, "id");
  const relationships = readXml("xl/_rels/workbook.xml.rels");
  const relationship = Array.from(relationships.documentElement.children)
    .find((entry) => entry.getAttribute("Id") === relationshipId);
  const target = relationship?.getAttribute("Target");
  if (!target || relationship?.getAttribute("TargetMode") === "External") {
    throw new Error("The workbook has no readable first worksheet.");
  }
  const sheetPath = new URL(target, "https://workbook.local/xl/workbook.xml").pathname.slice(1);
  const sheet = readXml(sheetPath);
  const strings = parts["xl/sharedStrings.xml"]
    ? Array.from(readXml("xl/sharedStrings.xml").getElementsByTagNameNS(SPREADSHEET_NS, "si"))
      .map((entry) => Array.from(entry.getElementsByTagNameNS(SPREADSHEET_NS, "t"))
        .map((text) => text.textContent ?? "").join(""))
    : [];

  return Array.from(sheet.getElementsByTagNameNS(SPREADSHEET_NS, "row")).map((row, index) => {
    const cells: ExcelCell[] = [];
    for (const cell of Array.from(row.getElementsByTagNameNS(SPREADSHEET_NS, "c"))) {
      const letters = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
      if (!letters) continue;
      const column = [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      const raw = cell.getElementsByTagNameNS(SPREADSHEET_NS, "v")[0]?.textContent ?? "";
      const type = cell.getAttribute("t");
      let value: ExcelCell = raw;
      if (type === "s") value = strings[Number(raw)] ?? "";
      else if (type === "inlineStr") {
        value = Array.from(cell.getElementsByTagNameNS(SPREADSHEET_NS, "t"))
          .map((text) => text.textContent ?? "").join("");
      } else if ((!type || type === "n") && raw !== "") {
        value = Number(raw);
      }
      if (type !== "str" && raw === "" && cell.getElementsByTagNameNS(SPREADSHEET_NS, "f").length) {
        value = "#UNCALCULATED!";
      }
      cells[column] = value;
    }
    return { rowNumber: Number(row.getAttribute("r")) || index + 1, cells };
  });
}
