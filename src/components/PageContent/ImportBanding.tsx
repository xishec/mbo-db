import { useRef, useState } from "react";
import {
  Autocomplete, AutocompleteItem, Button, Checkbox, Progress,
  Table, TableBody, TableCell, TableColumn, TableHeader, TableRow,
} from "@heroui/react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { birdEventsStore } from "../../services/birdEventsStore";
import { useActions, useAppStore } from "../../stores/useAppStore";
import { getSpeciesDisplayCode } from "../../types/species";
import { BIRD_STATUS_CODES, DEFAULT_BIRD_STATUS } from "../../types/birdStatus";
import { buildBandingImport, getActiveBandEvents, isBandingEvent, type BandingImportRow } from "../../utils/bandingImport";
import { readExcel, type ExcelRow } from "../../utils/readExcel";
import { parseCsv } from "../../utils/csv";
import { modalInputProps } from "../Modals/modalDefaults";
import BirdStatusModal from "../Modals/BirdStatusModal";
import PageHeader from "./PageHeader";

export default function ImportBanding() {
  const programs = useAppStore((state) => state.programsMap);
  const aliases = useAppStore((state) => state.speciesAliasesMap);
  const userId = useAppStore((state) => state.user?.uid);
  const isOnline = useAppStore((state) => state.isOnline);
  const isSaving = useAppStore((state) => state.isSaving);
  const isSyncing = useAppStore((state) => state.isSyncing);
  const pendingCount = useAppStore((state) => state.pendingCount);
  const { addBirdEvent } = useActions();
  const fileInput = useRef<HTMLInputElement>(null);
  const importInProgress = useRef(false);
  const [programId, setProgramId] = useState("");
  const [source, setSource] = useState<ExcelRow[] | null>(null);
  const [filename, setFilename] = useState("");
  const [preview, setPreview] = useState<BandingImportRow[] | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [isStatusPickerOpen, setIsStatusPickerOpen] = useState(false);
  const [statusOverride, setStatusOverride] = useState<string>();
  const [reviewedWarnings, setReviewedWarnings] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const busy = isReading || isImporting;
  const canImport = !!userId && isOnline && !isSaving && !isSyncing && pendingCount === 0;
  const errorCount = preview?.filter((row) => row.errors.length > 0).length ?? 0;
  const warningCount = preview?.filter((row) => row.warnings.length > 0).length ?? 0;
  const currentStatus = statusOverride ?? preview?.[0]?.formData.birdStatus ?? DEFAULT_BIRD_STATUS;
  const previewRows = preview ? [...preview].sort((left, right) => Number(right.errors.length > 0) - Number(left.errors.length > 0)) : [];

  const clearPreview = () => {
    setPreview(null);
    setReviewedWarnings(false);
    setError("");
    setSuccess("");
  };

  const chooseFile = async (file: File | undefined) => {
    clearPreview();
    setSource(null);
    setStatusOverride(undefined);
    setFilename(file?.name ?? "");
    if (!file) return;
    setIsReading(true);
    try {
      if (/\.csv$/i.test(file.name)) {
        setSource(parseCsv(await file.text()).map((cells, index) => ({ rowNumber: index + 1, cells })));
      } else if (/\.xlsx$/i.test(file.name)) {
        setSource(await readExcel(file));
      } else {
        throw new Error("Choose an .xlsx or .csv file. Save older Excel files as .xlsx or CSV first.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to read the file.");
    } finally {
      setIsReading(false);
    }
  };

  const showPreview = (override: string | undefined, rows = source) => {
    if (!rows) return;
    clearPreview();
    try {
      setPreview(buildBandingImport(rows, programId, useAppStore.getState(), birdEventsStore.getAll(), override));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to preview these records.");
    }
  };

  const removeRow = (rowNumber: number) => {
    if (!source || !preview || busy || importInProgress.current) return;
    if (preview.length === 1) {
      void chooseFile(undefined);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const remaining = source.filter((row) => row.rowNumber !== rowNumber);
    setSource(remaining);
    showPreview(statusOverride, remaining);
  };

  const importRecords = async () => {
    if (!source || !preview || !canImport || errorCount > 0 || error || importInProgress.current) return;
    setError("");
    setSuccess("");
    let rows: BandingImportRow[];
    try {
      rows = buildBandingImport(source, programId, useAppStore.getState(), birdEventsStore.getAll(), statusOverride);
      setPreview(rows);
      if (rows.some((row) => row.errors.length)) return;
      const warningsChanged = JSON.stringify(rows.map((row) => row.warnings)) !== JSON.stringify(preview.map((row) => row.warnings));
      if (rows.some((row) => row.warnings.length) && (!reviewedWarnings || warningsChanged)) {
        setReviewedWarnings(false);
        throw new Error("Review and acknowledge the warnings before importing.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to import these records.");
      return;
    }

    importInProgress.current = true;
    setIsImporting(true);
    setSavedCount(0);
    const savedRows = new Set<number>();
    let currentRow = rows[0];
    try {
      for (const row of rows) {
        currentRow = row;
        const state = useAppStore.getState();
        if (state.user?.uid !== userId) throw new Error("The signed-in user changed. Sign in and try again.");
        if (getActiveBandEvents(row.bandId, state, birdEventsStore.getAll()).some(isBandingEvent)) {
          throw new Error(`Band ${row.bandId} already has a banding record.`);
        }
        await addBirdEvent(row.formData, row.bandSize, undefined, true);
        savedRows.add(row.rowNumber);
        setSavedCount(savedRows.size);
      }
      const pending = useAppStore.getState().pendingCount;
      setSuccess(`Imported ${savedRows.size} new banding record${savedRows.size === 1 ? "" : "s"}.${pending > 0
        ? ` Saved on this device; ${pending} capture${pending === 1 ? " is" : "s are"} waiting to sync.` : ""}`);
      setSource(null);
      setPreview(null);
      setFilename("");
      if (fileInput.current) fileInput.current.value = "";
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unable to save the record.";
      setError(`Saved ${savedRows.size} of ${rows.length} records. Row ${currentRow.rowNumber}: ${reason} The remaining rows can be retried.`);
      // Keep only unsaved rows so a retry cannot add the successful rows again.
      const remaining = source.filter((row) => !savedRows.has(row.rowNumber));
      setSource(remaining);
      setPreview(null);
      setReviewedWarnings(false);
    } finally {
      importInProgress.current = false;
      setIsImporting(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 pt-4 sm:p-8 sm:pt-4">
      <PageHeader title="Import Banding" subtitle="Choose a program and upload an Excel or CSV file." />
      {!canImport && !isImporting && (
        <p role="status" className="text-sm text-warning-700">
          {!userId || !isOnline ? "Sign in online to import records." : "Wait for pending captures to finish syncing before importing."}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Autocomplete {...modalInputProps} label="Program" placeholder="Search programs" className="max-w-sm"
          selectedKey={programId || null} isDisabled={busy}
          onSelectionChange={(key) => { setProgramId(key ? String(key) : ""); clearPreview(); }}>
          {Object.values(programs)
            .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))
            .map((program) => (
              <AutocompleteItem key={program.id} textValue={program.displayName || program.id}>{program.displayName || program.id}</AutocompleteItem>
            ))}
        </Autocomplete>
        <div className="flex flex-col gap-1">
          <label htmlFor="banding-import-file" className="text-sm text-default-700">Excel or CSV file</label>
          <input ref={fileInput} id="banding-import-file" type="file" accept=".xlsx,.csv,text/csv" disabled={busy}
            className="max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-default-100 file:px-3 file:py-2 file:text-default-900"
            onChange={(event) => { void chooseFile(event.target.files?.[0]); }} />
        </div>
        <Button color="primary" variant="bordered" isLoading={isReading}
          isDisabled={!source || !programId || busy} onPress={() => showPreview(statusOverride)}>Preview</Button>
      </div>
      {error && <p role="alert" className="whitespace-pre-wrap text-sm text-danger-600">{error}</p>}
      {success && <p role="status" className="text-sm text-success-700">{success}</p>}
      {preview && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-default-700">{preview.length} records · {errorCount} with errors · {warningCount} with warnings</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="bordered" isDisabled={busy} onPress={() => setIsStatusPickerOpen(true)}>
                {statusOverride ? `All statuses: ${statusOverride}` : "Set all statuses"}
              </Button>
              {statusOverride !== undefined && (
                <Button variant="light" isDisabled={busy} onPress={() => {
                  setStatusOverride(undefined);
                  showPreview(undefined);
                }}>Use file statuses</Button>
              )}
              <Button color="primary" isLoading={isImporting}
                isDisabled={!canImport || busy || !!error || errorCount > 0 || (warningCount > 0 && !reviewedWarnings)}
                onPress={() => { void importRecords(); }}>Import {preview.length} records</Button>
            </div>
          </div>
          {errorCount > 0 && <p role="alert" className="text-sm text-danger-600">Import blocked. Remove the rows with errors or upload a corrected file.</p>}
          {errorCount === 0 && warningCount > 0 && (
            <Checkbox isSelected={reviewedWarnings} isDisabled={busy} onValueChange={(value) => {
              setReviewedWarnings(value);
              setError("");
            }}>I reviewed the warnings.</Checkbox>
          )}
          {isImporting && <Progress aria-label="Import progress" value={savedCount} maxValue={preview.length}
            label={`Saving ${savedCount} of ${preview.length} records…`} showValueLabel />}
          <div className="max-h-[32rem] overflow-auto rounded-xl border border-default-200">
            <Table aria-label="Banding import preview" removeWrapper isHeaderSticky>
              <TableHeader>
                <TableColumn>ROW</TableColumn><TableColumn>BAND / SPECIES</TableColumn><TableColumn>DATE / TIME</TableColumn>
                <TableColumn>STATUS</TableColumn><TableColumn>DETAILS</TableColumn><TableColumn>CHECKS</TableColumn>
                <TableColumn align="end">REMOVE</TableColumn>
              </TableHeader>
              <TableBody items={previewRows}>
                {(row) => {
                  const issues = [
                    ...row.errors.map((text) => ({ text, className: "text-danger-600" })),
                    ...row.warnings.map((text) => ({ text, className: "text-warning-700" })),
                  ];
                  return (
                  <TableRow key={row.rowNumber}>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell><p>{row.bandId}</p><p>{getSpeciesDisplayCode(row.formData.species, aliases)}</p></TableCell>
                    <TableCell className="whitespace-nowrap"><p>{row.formData.date}</p><p>{row.formData.time || "—"}</p></TableCell>
                    <TableCell>{row.formData.birdStatus || "—"}</TableCell>
                    <TableCell className="text-xs">
                      <details>
                        <summary className="cursor-pointer whitespace-nowrap text-default-600">View</summary>
                        <div className="min-w-64 pt-2">
                          <p>Age {row.formData.age || "—"} ({row.formData.howAged || "—"}) · Sex {row.formData.sex || "—"} ({row.formData.howSexed || "—"})</p>
                          <p>Wing {row.formData.wing || "—"} · Mass {row.formData.weight || "—"} · Fat {row.formData.fat || "—"} · Size {row.bandSize}</p>
                          <p>{row.formData.bander || "—"} / {row.formData.scribe || "—"} · Net {row.formData.net || "—"} · {row.formData.location}</p>
                          <p className="whitespace-pre-wrap">{row.formData.notes}</p>
                        </div>
                      </details>
                    </TableCell>
                    <TableCell className="min-w-64 max-w-md text-xs">
                      {issues.length ? <p className={issues[0].className}>{issues[0].text}</p> : "Ready"}
                      {issues.length > 1 && (
                        <details className="pt-1">
                          <summary className="cursor-pointer text-default-600">{issues.length - 1} more</summary>
                          {issues.slice(1).map((issue, index) => <p key={index} className={issue.className}>{issue.text}</p>)}
                        </details>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button isIconOnly size="sm" variant="light" color="danger" isDisabled={busy}
                        aria-label={`Remove row ${row.rowNumber} from import`} title="Remove from import"
                        onPress={() => removeRow(row.rowNumber)}>
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                  );
                }}
              </TableBody>
            </Table>
          </div>
          <details className="text-sm text-default-600">
            <summary className="cursor-pointer">Import details</summary>
            <div className="space-y-1 pt-2">
              <p className="break-all">{filename}</p>
              <p>Use the supplied headers in a comma-separated CSV or the first Excel worksheet. Rows without a Band Number are skipped.</p>
              <p>Age and sex letters are converted to database codes. How Aged and How Sexed keep the supplied codes.</p>
              <p>User Field 1 and columns without a capture field are kept in notes.</p>
              <p>Disposition 8 sets species to BALO; 4 sets it to BADE. Disposition is excluded from notes.</p>
              <p>Existing band group sizes are reused; other bands use size Other. Blank measurements are saved as 0.</p>
            </div>
          </details>
        </>
      )}
      <BirdStatusModal
        isOpen={isStatusPickerOpen}
        onOpenChange={setIsStatusPickerOpen}
        currentStatus={BIRD_STATUS_CODES[currentStatus] ? currentStatus : DEFAULT_BIRD_STATUS}
        saveLabel="Apply to all"
        onStatusChange={(status) => {
          setStatusOverride(status);
          showPreview(status);
        }}
      />
    </div>
  );
}
