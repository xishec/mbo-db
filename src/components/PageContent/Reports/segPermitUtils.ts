import { BirdEventType, type BandResetsMap, type BirdEvent, type ProgramsMap, type SpeciesAliasesMap } from "../../../types";
import { isActiveBirdEvent } from "../../../stores/derive";
import { getSpeciesDisplayCode, resolveSpeciesKey } from "../../../types/species";

export const SEG_SPECIES = [
  { code: "AMCR", name: "Corneille d’Amérique" },
  { code: "AMKE", name: "Crécerelle d’Amérique" },
  { code: "BANO", name: "Chouette rayée" },
  { code: "BEKI", name: "Martin-pêcheur d’Amérique" },
  { code: "BHCO", name: "Vacher à tête brune" },
  { code: "BLJA", name: "Geai bleu" },
  { code: "BWHA", name: "Petite Buse" },
  { code: "CAJA", name: "Mésangeai du Canada" },
  { code: "COGR", name: "Quiscale bronzé" },
  { code: "COHA", name: "Épervier de Cooper" },
  { code: "EASO", name: "Petit-duc maculé" },
  { code: "EUST", name: "Étourneau sansonnet (introduit)" },
  { code: "HOSP", name: "Moineau domestique (introduit)" },
  { code: "LEOW", name: "Hibou moyen-duc" },
  { code: "MERL", name: "Faucon émerillon" },
  { code: "NHOW", name: "Chouette épervière" },
  { code: "NOHA", name: "Busard Saint-Martin" },
  { code: "NSWO", name: "Petite nyctale" },
  { code: "RLHA", name: "Buse pattue" },
  { code: "RSHA", name: "Buse à épaulettes" },
  { code: "RTHA", name: "Buse à queue rousse" },
  { code: "RUBL", name: "Quiscale rouilleux" },
  { code: "RWBL", name: "Carouge à épaulettes" },
  { code: "SSHA", name: "Épervier brun" },
  { code: "YHBL", name: "Carouge à tête jaune" },
] as const;

export interface SEGSpeciesSummary {
  code: string;
  name: string;
  newCaptures: number;
  recaptures: number;
  total: number;
}

const CAPTURE_TYPES = new Set([BirdEventType.Banded, BirdEventType.Alien, BirdEventType.Repeat, BirdEventType.Return]);

export function buildSEGReport(
  events: Iterable<BirdEvent>,
  year: string,
  bandResetsMap: BandResetsMap,
  aliases: SpeciesAliasesMap,
  programs: ProgramsMap
) {
  const summary: SEGSpeciesSummary[] = SEG_SPECIES.map((species) => ({
    ...species,
    newCaptures: 0,
    recaptures: 0,
    total: 0,
  }));
  const falconSummary: SEGSpeciesSummary = {
    code: "PEFA", name: "Faucon pèlerin", newCaptures: 0, recaptures: 0, total: 0,
  };
  const bySpecies = new Map([...summary, falconSummary].map((row) => [resolveSpeciesKey(row.code, aliases), row]));
  const captures: BirdEvent[] = [];
  const missingLocationEvents: BirdEvent[] = [];

  for (const event of events) {
    if (!event.date.startsWith(`${year}-`) || !CAPTURE_TYPES.has(event.birdEventType)) continue;
    if (event.programId.trim().toUpperCase() === "NONE" || !isActiveBirdEvent(event, bandResetsMap)) continue;
    const row = bySpecies.get(resolveSpeciesKey(event.species, aliases));
    if (!row) continue;
    const location = getSEGLocation(event, programs);
    if (!location) missingLocationEvents.push(event);
    if (location !== (row === falconSummary ? "UDEM" : "MBO")) continue;

    captures.push(event);
    if (event.birdEventType === BirdEventType.Banded) row.newCaptures++;
    else row.recaptures++;
    row.total++;
  }

  captures.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  return { captures, summary, falconSummary, missingLocationEvents, missingLocationCount: missingLocationEvents.length };
}

export function getSEGLocation(event: BirdEvent, programs: ProgramsMap): string {
  const program = programs[event.programId];
  return (event.location || (!program?.isMultiLocation ? program?.defaultLocation : "") || "").trim().toUpperCase();
}

// Coordinates come from the supplied SEG workbook.
const SEG_LOCATIONS: Record<string, { city: string; latitude: string; longitude: string }> = {
  MBO: { city: "Sainte-Anne-de-Bellevue", latitude: "45,42", longitude: "-73,94" },
  UDEM: { city: "Montréal", latitude: "45,5042", longitude: "-73,615" },
};

export function buildSEGExcelRows(captures: BirdEvent[], programs: ProgramsMap, aliases: SpeciesAliasesMap) {
  // The Ministry examples group MBO rows by species, followed by UDEM rows.
  const ordered = [...captures].sort((a, b) =>
    getSEGLocation(a, programs).localeCompare(getSEGLocation(b, programs)) ||
    resolveSpeciesKey(a.species, aliases).localeCompare(resolveSpeciesKey(b.species, aliases)) ||
    a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.band.id.localeCompare(b.band.id)
  );
  return ordered.map((event) => {
    const [year, month, day] = event.date.split("-");
    const locationCode = getSEGLocation(event, programs);
    const location = SEG_LOCATIONS[locationCode];
    return [
      event.birdEventType === BirdEventType.Banded ? "C" : "R",
      year,
      Number(month),
      Number(day),
      getSpeciesDisplayCode(resolveSpeciesKey(event.species, aliases), aliases),
      event.band.id,
      event.weight ?? null,
      event.wing ?? null,
      null, // Tarsus length is not recorded in MBO DB.
      event.bander || "",
      location?.city ?? locationCode,
      location?.latitude ?? "",
      location?.longitude ?? "",
      event.notes || "",
    ];
  });
}
