import { BirdEventType, type BandResetsMap, type BirdEvent, type DET, type DETsByDateMap, type ProgramsMap, type SpeciesAliasesMap } from "../../../types";
import { isActiveBirdEvent } from "../../../stores/derive";
import { getSpeciesDisplayCode, resolveSpeciesKey } from "../../../types/species";
import { AGE_CODE_MAP } from "../../../types/ageCodes";
import { isValidDateString } from "../../../utils/dateUtils";
import { getAllDETs, isOWLProgramId } from "../../../utils/detIdentity";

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

export function getSEGLocation(event: Pick<BirdEvent, "programId" | "location">, programs: ProgramsMap): string {
  const program = programs[event.programId];
  return (event.location || (!program?.isMultiLocation ? program?.defaultLocation : "") || "").trim().toUpperCase();
}

export function getSEGReportDETs(dets: DETsByDateMap, year: string, programs: ProgramsMap): DET[] {
  return getAllDETs(dets)
    .filter((det) => isValidDateString(det.date) && det.date.startsWith(`${year}-`) && getSEGLocation(det, programs) === "MBO")
    .sort((a, b) => a.date.localeCompare(b.date) || a.programId.localeCompare(b.programId));
}

const FRENCH_COUNTS = ["Aucun", "Un", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept", "Huit", "Neuf", "Dix", "Onze", "Douze", "Treize", "Quatorze", "Quinze", "Seize"];
const REPORT_DATE_FORMAT = new Intl.DateTimeFormat("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function captureDates(events: BirdEvent[]) {
  return [...new Set(events.map((event) => event.date).filter(isValidDateString))].sort();
}

function formatReportDate(date: string) {
  return REPORT_DATE_FORMAT.format(new Date(`${date}T00:00:00Z`)).replace(/^1 /, "1er ");
}

function captureDateText(events: BirdEvent[], year: string) {
  const dates = captureDates(events).map(formatReportDate);
  if (dates.length === 0) return `en ${year}`;
  return `${dates.length === 1 ? "le" : "les"} ${new Intl.ListFormat("fr-CA").format(dates)}`;
}

function datePeriod(dates: string[], year: string): string {
  if (dates.length === 0) return `en ${year}`;
  if (dates.length === 1) return `le ${formatReportDate(dates[0])}`;
  return `du ${formatReportDate(dates[0])} au ${formatReportDate(dates[dates.length - 1])}`;
}

function effortText(dets: DET[], year: string): string {
  const active = dets.map((det) => ({ date: det.date, hours: Number(det.netHours?.total) }))
    .filter((det) => Number.isFinite(det.hours) && det.hours > 0);
  if (active.length === 0) return "";
  const dates = [...new Set(active.map((det) => det.date))].sort();
  const total = new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 2 }).format(active.reduce((sum, det) => sum + det.hours, 0));
  return `Les fiches DET recensent ${dates.length} journée${dates.length > 1 ? "s" : ""} avec un effort de capture positif, ${datePeriod(dates, year)}, pour un total consigné de ${total} heures-filets.`;
}

// Captures have already been filtered to the selected year, eligible sites and active records.
export function buildSEGReportText(captures: BirdEvent[], year: string, aliases: SpeciesAliasesMap, dets: DET[] = [], programs: ProgramsMap = {}) {
  const falcons = captures.filter((event) => resolveSpeciesKey(event.species, aliases) === resolveSpeciesKey("PEFA", aliases));
  const banded = falcons.filter((event) => event.birdEventType === BirdEventType.Banded);
  const recaptures = falcons.filter((event) => event.birdEventType !== BirdEventType.Banded);
  const allYoung = banded.length > 0 && banded.every((event) => ["2", "3", "4", "HY", "J", "L"].includes(String(event.age ?? "").toUpperCase()));
  const count = FRENCH_COUNTS[banded.length] ?? String(banded.length);
  const subject = `${count}${allYoung ? " jeunes" : ""} faucons`;
  let falconMethods = banded.length === 0
    ? `Aucun baguage de faucon n’est enregistré à la tour de l’université de Montréal en ${year}.`
    : banded.length === 1
      ? `Un${allYoung ? " jeune" : ""} faucon fut bagué à la tour de l’université de Montréal ${captureDateText(banded, year)}.`
      : `${subject} furent bagués à la tour de l’université de Montréal ${captureDateText(banded, year)}.`;
  if (recaptures.length > 0) {
    falconMethods += ` ${recaptures.length} événement${recaptures.length > 1 ? "s" : ""} de recapture ${recaptures.length > 1 ? "ont été enregistrés" : "a été enregistré"} ${captureDateText(recaptures, year)}.`;
  }
  const hasWeight = falcons.some((event) => event.weight > 0);
  const hasWing = falcons.some((event) => event.wing > 0);
  if (hasWeight && hasWing) falconMethods += " Des mesures du poids et de la longueur de l’aile ont été enregistrées.";
  else if (hasWeight) falconMethods += " Seul le poids a été enregistré.";
  else if (hasWing) falconMethods += " Seule la longueur de l’aile a été enregistrée.";

  const owls = captures.filter((event) => resolveSpeciesKey(event.species, aliases) === resolveSpeciesKey("NSWO", aliases));
  const owlDates = captureDates(owls);
  const owlPeriod = datePeriod(owlDates, year);
  const owlIntro = owls.length > 0
    ? `Dans le cadre du projet de suivi de la petite nyctale, des captures ont été enregistrées à l’OOM ${owlPeriod}.`
    : `Aucune capture de petite nyctale n’a été enregistrée à l’OOM en ${year}.`;

  const mbo = captures.filter((event) => resolveSpeciesKey(event.species, aliases) !== resolveSpeciesKey("PEFA", aliases));
  const mboDETs = dets.filter((det) => getSEGLocation(det, programs) === "MBO");
  const newCaptures = mbo.filter((event) => event.birdEventType === BirdEventType.Banded).length;
  const repeats = mbo.length - newCaptures;
  const speciesCount = new Set(mbo.map((event) => resolveSpeciesKey(event.species, aliases))).size;
  const ageCount = mbo.filter((event) => { const code = String(event.age ?? ""); return code !== "0" && Boolean(AGE_CODE_MAP[code]); }).length;
  const sexCount = mbo.filter((event) => ["4", "5"].includes(String(event.sex))).length;
  const wingCount = mbo.filter((event) => event.wing > 0 && Number.isFinite(Number(event.wing))).length;
  const weightCount = mbo.filter((event) => event.weight > 0 && Number.isFinite(Number(event.weight))).length;
  const biologicalFields = [
    ageCount > 0 ? "âge" : "", sexCount > 0 ? "sexe" : "",
    wingCount > 0 ? "longueur de l’aile" : "", weightCount > 0 ? "poids" : "",
  ].filter(Boolean);
  const knownPermits: Record<string, string> = { "2024": "2024-SF-3645R06 OOM", "2025": "2025-03-26-3910-06-S-G" };
  const nonOwlEffort = effortText(mboDETs.filter((det) => !isOWLProgramId(det.programId)), year);
  const owlEffort = effortText(mboDETs.filter((det) => isOWLProgramId(det.programId)), year);

  return {
    permitNumber: knownPermits[year] ?? "",
    passerineMethods: nonOwlEffort ? `À l’OOM, pour les programmes hors suivi nocturne : ${nonOwlEffort}` : "",
    owlMethods: `${owlIntro}${owlEffort ? ` Pour les programmes de suivi nocturne à l’OOM : ${owlEffort}` : ""}`,
    specimenSummary: `En ${year}, ${mbo.length} événement${mbo.length !== 1 ? "s" : ""} de capture des espèces visées par le permis ${mbo.length !== 1 ? "ont été enregistrés" : "a été enregistré"} à l’OOM, dont ${newCaptures} nouvelle${newCaptures !== 1 ? "s" : ""} capture${newCaptures !== 1 ? "s" : ""} et ${repeats} recapture${repeats !== 1 ? "s" : ""}, pour ${speciesCount} espèce${speciesCount !== 1 ? "s" : ""}. Chaque événement est compté, y compris les captures répétées d’un même oiseau. Les résultats par espèce figurent au tableau 1 et les données brutes dans le fichier Excel.`,
    biologicalData: biologicalFields.length > 0
      ? `Données renseignées : ${biologicalFields.join(", ")}.`
      : "",
    mortality: "",
    falconMethods,
  };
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
