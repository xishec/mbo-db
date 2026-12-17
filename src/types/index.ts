import type { DET } from "./DET";
import type { SpeciesMap } from "./species";
export type { DET } from "./DET";
export type { Species, SpeciesMap } from "./species";

// Database structure types
export type YearToProgramMap = Record<string, string[]>;
export type ProgramsMap = Record<string, Program>;
export type BandGroupsMap = Record<string, BandGroup>;
export type BandGroupSizesMap = Record<string, BandSize>;
// Bird events are stored outside React state in birdEventsStore (a singleton
// Map). This type alias is the shape consumers see when they call
// birdEventsStore.getAll(). We keep the name BirdEventsMap for continuity.
export type BirdEventsMap = Map<string, BirdEvent>;
export type BandIdToBirdEventIdsMap = Record<string, string[]>;
export type BandSizeToBandIdMap = Record<BandSize, string>;
export type DismissedConflictsMap = Record<string, boolean>;
// Current DET storage: one date can contain one DET per program.
export type DETsByDateMap = Record<string, Record<string, DET>>;
export type VolunteersMap = Record<string, Volunteer>;
export type VolunteerStatsMap = Record<string, VolunteerStats>;
export type SpeciesAliasesMap = Record<string, string>;
export interface BandReset {
  generationId: string;
  resetAt: number;
}
export type BandResetsMap = Record<string, BandReset>;
export type ObserverClass = 1 | 2 | 3;

export interface Volunteer {
  fullName: string;
  observerClass: ObserverClass;
}

export interface VolunteerStats extends Volunteer {
  code: string;
  totalBanded: number;
  totalScribed: number;
}

export interface Program {
  id: string;
  displayName: string;
  defaultLocation?: string;
  isMultiLocation?: boolean;
  bandGroupIds: string[];
  recaptureIds: string[];
  startDate?: string;
  endDate?: string;
  firstCaptureDate?: string;
  lastCaptureDate?: string;
}

export class Band {
  id: string;
  bandGroupId: string;
  last2digits: string;
  bandPrefix: string;
  bandSuffix: string;
  bandSize: BandSize | null;

  constructor(bandPrefix: string, bandSuffix: string, bandSize: BandSize | null = null) {
    this.bandPrefix = bandPrefix;
    this.bandSuffix = bandSuffix;
    this.last2digits = bandSuffix.slice(-2);
    // Band group is always the first 7 digits (no adjustment)
    this.bandGroupId = bandPrefix + bandSuffix.slice(0, 3);
    this.id = this.bandGroupId + this.last2digits;
    this.bandSize = bandSize;
  }
}

/**
 * Get the correct bandGroupsMap key for a band
 *
 * Business rule: -00 bands belong to the PREVIOUS band group
 * - 2991468-00 and 2991467-99 should be in the SAME group
 * - Both stored under bandGroupsMap["2991467"]
 *
 * Examples:
 * - Band 2991468-00: bandGroupId="2991468" → map key "2991467"
 * - Band 2991467-99: bandGroupId="2991467" → map key "2991467"
 */
export function getBandGroupMapKey(band: Band): string {
  if (band.last2digits !== "00") return band.bandGroupId;

  // Subtract 1 and preserve leading zeros (7 digits)
  const numericValue = parseInt(band.bandGroupId, 10) - 1;
  return numericValue.toString().padStart(7, "0");
}

export interface BandGroup {
  id: string;
  newCaptureIds: string[];
}

export interface BirdEvent {
  id: string;
  programId: string;
  band: Band;
  species: string;
  wing: number;
  age: string;
  howAged: string;
  sex: string;
  howSexed: string;
  fat: number;
  weight: number;
  date: string;
  time: string;
  bander: string;
  scribe: string;
  net: string;
  location?: string;
  birdStatus: string;
  notes: string;
  reminder?: boolean;
  // Email address of the signed-in user who created this version of the event.
  // A modification creates a new version, so this also identifies its editor.
  modifiedBy?: string;
  // Present on events created after a band reset. Only events matching the
  // band's current generation remain active.
  bandGenerationId?: string;
  updatedAt: string;

  previousEventId: string | null;
  modifiedEventId: string | null;
  birdEventType: BirdEventType;
  // Populated by syncQueue when the event reaches RTDB. Present on
  // synced-from-RTDB reads, absent on locally-queued events until sync.
  syncedAt?: number;
}

export function generateBirdEventId(
  bandId: string,
  date: string,
  net: string,
  wing: string,
  weight: string,
  isModification: boolean = false
): string {
  return `${bandId}${date}${net}${wing}${weight}${isModification ? "ModAt" + Date.now() : ""}`.replace(".", "");
}

export enum BirdEventType {
  Banded = "Banded",
  None = "None",
  Alien = "Alien",
  Repeat = "Repeat",
  Return = "Return",
}

export enum BandSize {
  Size0a = "0a",
  Size0 = "0",
  Size1 = "1",
  Size1b = "1b",
  Size1a = "1a",
  Size1d = "1d",
  Size2 = "2",
  Size2a = "2a",
  Size3 = "3",
  Size3b = "3b",
  Size3a = "3a",
  Size4 = "4",
  Size4a = "4a",
  Size4s = "4s",
  Size5 = "5",
  Size5a = "5a",
  Size6 = "6",
  Size7a = "7a",
  Size7 = "7",
  Size7b = "7b",
  Size7d = "7d",
  Size8 = "8",
  Size8a = "8a",
  Size9 = "9",
  Size9a = "9a",
  Size9c = "9c",
  Other = "other",
}

export enum HEADERS {
  Program = "Program",
  BandPrefix = "BandPrefix",
  BandSuffix = "BandSuffix",
  Species = "Species",
  WingChord = "WingChord",
  Age = "Age",
  HowAged = "HowAged",
  Sex = "Sex",
  HowSexed = "HowSexed",
  Fat = "Fat",
  Weight = "Weight",
  WeightTime = "WeightTime",
  CaptureDate = "CaptureDate",
  Bander = "Bander",
  Scribe = "Scribe",
  Net = "Net",
  NotesForMBO = "NotesForMBO",
  D18 = "D18",
  BirdStatus = "BirdStatus",
}

export interface SpeciesRange {
  fWeightLower: number;
  fWeightUpper: number;
  fWingLower: number;
  fWingUpper: number;
  mWeightLower: number;
  mWeightUpper: number;
  mWingLower: number;
  mWingUpper: number;
  unknownWeightLower: number;
  unknownWeightUpper: number;
  unknownWingLower: number;
  unknownWingUpper: number;
}

export interface MagicTable {
  pyle: Record<string, SpeciesRange>;
  species: SpeciesMap;
}

// Database root type. IndexedDB keeps birdEventsMap as a plain record for
// compat with existing caches. The live, in-memory form is a Map held in
// birdEventsStore — conversion happens at the read/write boundary.
export interface DatabaseData {
  yearsToProgramMap: YearToProgramMap;
  programsMap: ProgramsMap;
  bandIdToBirdEventIdsMap: BandIdToBirdEventIdsMap;
  birdEventsMap: Record<string, BirdEvent>;
  bandGroupsMap: BandGroupsMap;
  bandGroupSizesMap?: BandGroupSizesMap;
  bandSizeToBandIdMap: BandSizeToBandIdMap;
  dismissedConflictsMap: DismissedConflictsMap;
  DETsByDateMap?: DETsByDateMap;
  volunteersMap?: VolunteersMap;
  magicTable?: MagicTable;
  bandGroupNotesMap?: Record<string, string>;
  speciesAliasesMap?: SpeciesAliasesMap;
  bandResetsMap?: BandResetsMap;
  // Legacy volunteer metadata maps. Kept only so older IndexedDB caches can
  // be upgraded into volunteersMap on load.
  volunteersFullNameMap?: Record<string, string>;
  volunteersObserverClassMap?: Record<string, ObserverClass>;
}

// Form types
export interface CaptureFormData {
  programId: string;
  bandGroup: string;
  bandLastTwoDigits: string;
  species: string;
  wing: string;
  age: string;
  howAged: string;
  sex: string;
  howSexed: string;
  fat: string;
  weight: string;
  date: string;
  time: string;
  bander: string;
  scribe: string;
  net: string;
  location: string;
  birdEventType: string;
  birdStatus: string;
  notes: string;
  reminder?: boolean;
}

export interface CaptureColumn {
  key: keyof CaptureFormData | "actions" | "updatedAt";
  label: string;
  type: string;
  tableClassName?: string;
  inputClassName?: string;
  maxLength?: number;
  minLength?: number;
}

// Queue types for offline support
export interface PendingBirdEvent {
  id: string;
  type: "bird-event";
  pendingEvent: BirdEvent;
  timestamp: number;
  environment: string;
  action: "added" | "modified";
  // Present only when this event established a previously unknown physical
  // band group's size. Sync writes this one map leaf with the event.
  bandGroupSizeSeed?: { groupId: string; size: BandSize };
}

export interface PendingDETEvent {
  id: string;
  type: "det";
  det: DET;
  timestamp: number;
  environment: string;
}

export type PendingEvent = PendingBirdEvent | PendingDETEvent;

export interface SpeciesInfo {
  totalCaptures: number;
  speciesCode: string;
  biggest: BirdEvent;
  fattest: BirdEvent;
  dummiest: BirdEvent;
  dummiestCount: number;
  oldest: BirdEvent | null; // null if no band has multiple events
  oldestSpanDays: number; // Span in days for the oldest individual (-1 if n/a)
  favoriteBander: string;
  favoriteBanderRate: number;
  favoriteNet: string;
  favoriteNetRate: number;
}

export type SpeciesInfoMap = Record<string, SpeciesInfo>;
