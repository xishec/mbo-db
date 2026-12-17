import { useRef, useState } from "react";
import {
  Button, Card, CardBody, Checkbox, Input, Progress, Select, SelectItem,
  Table, TableBody, TableCell, TableColumn, TableHeader, TableRow,
} from "@heroui/react";
import { birdEventsStore } from "../../services/birdEventsStore";
import { useActions, useAppStore } from "../../stores/useAppStore";
import { getSpeciesDisplayCode } from "../../types/species";
import { buildBandingImport, getActiveBandEvents, isBandingEvent, type BandingImportRow } from "../../utils/bandingImport";
import { readExcel, type ExcelRow } from "../../utils/readExcel";
import { parseCsv } from "../../utils/csv";
import { modalInputProps } from "../Modals/modalDefaults";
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
  const [statusInput, setStatusInput] = useState("");
  const [statusOverride, setStatusOverride] = useState<string>();
  const [reviewedWarnings, setReviewedWarnings] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const busy = isReading || isImporting;
  const canImport = !!userId && isOnline && !isSaving && !isSyncing && pendingCount === 0;
  const errorCount = preview?.filter((row) => row.errors.length > 0).length ?? 0;
  const warningCount = preview?.filter((row) => row.warnings.length > 0).length ?? 0;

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
    setStatusInput("");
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

  const showPreview = (override: string | undefined) => {
    if (!source) return;
    clearPreview();
    try {
      setPreview(buildBandingImport(source, programId, useAppStore.getState(), birdEventsStore.getAll(), override));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to preview these records.");
    }
  };

  const importRecords = async () => {
    if (!source || !preview || !canImport || importInProgress.current) return;
    setError("");
    setSuccess("");
    let rows: BandingImportRow[];
    try {
      rows = buildBandingImport(source, programId, useAppStore.getState(), birdEventsStore.getAll(), statusOverride);
      setPreview(rows);
      if (rows.some((row) => row.errors.length)) throw new Error("Correct the rows with errors before importing.");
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
      <PageHeader title="Import Banding" subtitle="Add new banding records from an Excel or CSV file." />
      <p className="text-sm text-default-600">
        Use the supplied column format in a comma-separated .csv file or the first worksheet of an .xlsx file. Choose the program, then preview
        the records before importing. Rows without a Band Number are skipped. Existing banding records and duplicate bands in the file are blocked.
      </p>
      {!canImport && !isImporting && (
        <p role="status" className="text-sm text-warning-700">
          {!userId || !isOnline ? "Sign in online to import records." : "Wait for pending captures to finish syncing before importing."}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Select {...modalInputProps} label="Program" className="max-w-sm" selectedKeys={programId ? [programId] : []}
          isDisabled={busy} onChange={(event) => { setProgramId(event.target.value); clearPreview(); }}>
          {Object.values(programs).sort((a, b) => b.id.localeCompare(a.id)).map((program) => (
            <SelectItem key={program.id} textValue={program.displayName || program.id}>{program.displayName || program.id}</SelectItem>
          ))}
        </Select>
        <div className="flex flex-col gap-1">
          <label htmlFor="banding-import-file" className="text-sm text-default-700">Excel or CSV file</label>
          <input ref={fileInput} id="banding-import-file" type="file" accept=".xlsx,.csv,text/csv" disabled={busy}
            className="max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-default-100 file:px-3 file:py-2 file:text-default-900"
            onChange={(event) => { void chooseFile(event.target.files?.[0]); }} />
        </div>
        <Button color="primary" variant="bordered" isLoading={isReading}
          isDisabled={!source || !programId || busy} onPress={() => showPreview(statusOverride)}>Preview records</Button>
      </div>
      {source && (
        <Card shadow="sm">
          <CardBody className="gap-3 p-4">
            <div>
              <h2 className="font-semibold">Set the status for every imported record</h2>
              <p className="text-sm text-default-600">Optional. Replaces the Bird Status column for all rows in this import.</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Input {...modalInputProps} label="Status code" placeholder="333" className="max-w-40" maxLength={3}
                inputMode="numeric" value={statusInput} isDisabled={busy}
                onValueChange={(value) => setStatusInput(value.replace(/\D/g, "").slice(0, 3))} />
              <Button variant="bordered" isDisabled={!/^\d{3}$/.test(statusInput) || !programId || busy}
                onPress={() => { setStatusOverride(statusInput); showPreview(statusInput); }}>Apply to all rows</Button>
              {statusOverride !== undefined && (
                <Button variant="light" isDisabled={busy} onPress={() => {
                  setStatusOverride(undefined);
                  showPreview(undefined);
                }}>Use file statuses</Button>
              )}
            </div>
            {statusOverride !== undefined && <p role="status" className="text-sm text-default-700">Status {statusOverride} applies to every row.</p>}
          </CardBody>
        </Card>
      )}
      {error && <p role="alert" className="whitespace-pre-wrap text-sm text-danger-600">{error}</p>}
      {success && <p role="status" className="text-sm text-success-700">{success}</p>}
      {preview && (
        <>
          <div className="text-sm text-default-700">
            <p className="font-medium">{filename}: {preview.length} records · {errorCount} with errors · {warningCount} with warnings</p>
            <p>Age and sex letters are converted to database codes. How Aged and How Sexed keep the supplied codes.</p>
            <p>User Field 1 becomes notes. Other columns without a capture field, including disposition, capture method and banded leg, are also kept in notes.</p>
            <p>Existing band group sizes are reused; other bands use size Other. Blank measurements are saved as 0.</p>
          </div>
          <div className="max-h-[32rem] overflow-auto rounded-xl border border-default-200">
            <Table aria-label="Banding import preview" removeWrapper>
              <TableHeader>
                <TableColumn>ROW</TableColumn><TableColumn>BAND / SPECIES</TableColumn><TableColumn>DATE / TIME</TableColumn>
                <TableColumn>STATUS</TableColumn><TableColumn>CAPTURE</TableColumn><TableColumn>CHECKS</TableColumn>
              </TableHeader>
              <TableBody items={preview}>
                {(row) => (
                  <TableRow key={row.rowNumber}>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell><p>{row.bandId}</p><p>{getSpeciesDisplayCode(row.formData.species, aliases)}</p></TableCell>
                    <TableCell className="whitespace-nowrap"><p>{row.formData.date}</p><p>{row.formData.time || "—"}</p></TableCell>
                    <TableCell>{row.formData.birdStatus || "—"}</TableCell>
                    <TableCell className="min-w-64 text-xs">
                      <p>Age {row.formData.age || "—"} ({row.formData.howAged || "—"}) · Sex {row.formData.sex || "—"} ({row.formData.howSexed || "—"})</p>
                      <p>Wing {row.formData.wing || "—"} · Mass {row.formData.weight || "—"} · Fat {row.formData.fat || "—"} · Size {row.bandSize}</p>
                      <p>{row.formData.bander || "—"} / {row.formData.scribe || "—"} · Net {row.formData.net || "—"} · {row.formData.location}</p>
                      <p className="whitespace-pre-wrap">{row.formData.notes}</p>
                    </TableCell>
                    <TableCell className="min-w-64 text-xs">
                      {row.errors.map((message, index) => <p key={`error-${index}`} className="text-danger-600">{message}</p>)}
                      {row.warnings.map((message, index) => <p key={`warning-${index}`} className="text-warning-700">{message}</p>)}
                      {!row.errors.length && !row.warnings.length && "Ready"}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {errorCount > 0 && <p className="text-sm text-danger-600">Correct all rows with errors in the file, then choose it again.</p>}
          {warningCount > 0 && <Checkbox isSelected={reviewedWarnings} isDisabled={busy} onValueChange={setReviewedWarnings}>I reviewed the warnings.</Checkbox>}
          {isImporting && <Progress aria-label="Import progress" value={savedCount} maxValue={preview.length}
            label={`Saving ${savedCount} of ${preview.length} records…`} showValueLabel />}
          <Button color="primary" className="self-start" isLoading={isImporting}
            isDisabled={!canImport || busy || errorCount > 0 || (warningCount > 0 && !reviewedWarnings)}
            onPress={() => { void importRecords(); }}>Import {preview.length} new records</Button>
        </>
      )}
    </div>
  );
}
