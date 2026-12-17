import { useEffect, useRef, useState } from "react";
import {
  Button, Card, CardBody, DateRangePicker, Spinner, Table, TableBody, TableCell,
  TableColumn, TableHeader, TableRow, type RangeValue,
} from "@heroui/react";
import { CalendarDate } from "@internationalized/date";
import { limitToLast, onValue, query, ref } from "firebase/database";
import { CURRENT_ENVIRONMENT, db } from "../../firebase";
import { useActions, useAppStore } from "../../stores/useAppStore";
import { isValidDateString } from "../../utils/dateUtils";
import { modalInputProps, modalPrimaryButtonProps } from "../Modals/modalDefaults";
import ModalShell, { ModalBodyShell, ModalFooterShell, ModalHeaderShell } from "../Modals/ModalShell";
import PageHeader from "./PageHeader";
import { BANDING_UPLOAD_TYPES, type BandingUploadKind } from "./Reports/bandingUploadUtils";

interface UploadHistoryEntry {
  id: string;
  generatedAt: number;
  userEmail: string;
  userId: string;
  kind: BandingUploadKind;
  startDate: string;
  endDate: string;
  filename: string;
  rowCount: number;
}

export default function BandingUploads() {
  const isOnline = useAppStore((state) => state.isOnline);
  const userId = useAppStore((state) => state.user?.uid);
  const isSaving = useAppStore((state) => state.isSaving);
  const isSyncing = useAppStore((state) => state.isSyncing);
  const pendingCount = useAppStore((state) => state.pendingCount);
  const { generateBandingUpload } = useActions();
  const [dateRange, setDateRange] = useState<RangeValue<CalendarDate> | null>(() => {
    const year = new Date().getFullYear();
    return { start: new CalendarDate(year, 1, 1), end: new CalendarDate(year, 12, 31) };
  });
  const startDate = dateRange?.start.toString() ?? "";
  const endDate = dateRange?.end.toString() ?? "";
  const [generatingKind, setGeneratingKind] = useState<BandingUploadKind | null>(null);
  const generationInProgress = useRef(false);
  const [success, setSuccess] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [history, setHistory] = useState<UploadHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const canAccess = isOnline && !!userId;
  const waitingForSync = isSaving || isSyncing || pendingCount > 0;
  const datesValid = isValidDateString(startDate) && isValidDateString(endDate) && startDate <= endDate;
  const isGenerating = generatingKind !== null;

  useEffect(() => {
    setHistory([]);
    setHistoryError("");
    setHistoryLoading(canAccess);
    if (!canAccess) return;

    let active = true;
    const unsubscribe = onValue(
      query(ref(db, `${CURRENT_ENVIRONMENT}/bandingUploadHistory`), limitToLast(100)),
      (snapshot) => {
        if (!active) return;
        const entries: UploadHistoryEntry[] = [];
        snapshot.forEach((child) => {
          const entry = child.val() as Omit<UploadHistoryEntry, "id"> | null;
          if (entry && typeof entry.generatedAt === "number") entries.push({ ...entry, id: child.key! });
        });
        entries.sort((left, right) => right.generatedAt - left.generatedAt);
        setHistory(entries);
        setHistoryLoading(false);
      },
      (error) => {
        if (!active) return;
        setHistory([]);
        setHistoryError(error.message || "Unable to load generation history.");
        setHistoryLoading(false);
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [canAccess, userId]);

  const generate = async (kind: BandingUploadKind) => {
    if (!canAccess || waitingForSync || !datesValid || generationInProgress.current) return;
    generationInProgress.current = true;
    setGeneratingKind(kind);
    setSuccess("");
    setGenerationError("");
    try {
      const { blob, filename, rowCount } = await generateBandingUpload(kind, startDate, endDate);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSuccess(`${filename} generated with ${rowCount} capture${rowCount === 1 ? "" : "s"} (${startDate} to ${endDate}).`);
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : "Unable to generate the spreadsheet. Please try again.");
    } finally {
      generationInProgress.current = false;
      setGeneratingKind(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 pt-4 sm:p-8 sm:pt-4">
      <PageHeader title="Banding Uploads" subtitle="Generate Excel upload templates for a capture date range." />
      {!canAccess && (
        <p role="status" className="text-sm text-warning-700">
          Connect to the internet and sign in to generate spreadsheets and view history.
        </p>
      )}
      {canAccess && waitingForSync && (
        <p role="status" className="text-sm text-warning-700">
          Wait for saved captures to finish syncing before generating spreadsheets.
          {pendingCount > 0 && ` ${pendingCount} pending capture${pendingCount === 1 ? "" : "s"}.`}
        </p>
      )}
      <DateRangePicker<CalendarDate>
        {...modalInputProps}
        className="max-w-md"
        classNames={{ selectorIcon: "text-default-900" }}
        label="Capture dates"
        description="Start and end dates are both included."
        showMonthAndYearPickers
        calendarProps={{
          classNames: {
            title: "text-default-900",
            gridHeaderCell: "text-default-900 font-normal",
            gridHeader: "shadow-none",
            prevButton: "text-default-900 hover:bg-default-200",
            nextButton: "text-default-900 hover:bg-default-200",
          },
        }}
        value={dateRange}
        isDisabled={!canAccess || isGenerating}
        onChange={(value) => {
          setDateRange(value);
          setSuccess("");
          setGenerationError("");
        }}
      />
      <p className="text-sm text-default-600">Banding includes banded events; recaptures include returns and repeats.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {BANDING_UPLOAD_TYPES.map(({ id, label }) => (
          <Button key={id} color="primary" variant="bordered" className="h-auto min-h-10 whitespace-normal py-2"
            isDisabled={!canAccess || waitingForSync || !datesValid || isGenerating}
            isLoading={generatingKind === id} onPress={() => generate(id)}>
            {label}
          </Button>
        ))}
      </div>
      <p className="text-sm text-default-600">
        Auxiliary markers include captures whose notes contain “motus”, “tag”, “blubird” or “bluebird” (ignoring case),
        or whose status is 381. All other captures use the no markers templates.
      </p>
      <p className="text-sm text-default-600">
        Each template accepts up to 3,000 captures. Review the workbook before uploading: fields without a confirmed
        mapping are left blank, including disposition, location ID, numeric how aged/sexed codes and marker details.
        Saved time is exported as Weight Time.
      </p>
      {canAccess && success && <p role="status" className="text-sm text-success-700">{success}</p>}
      <Card shadow="sm" className="mt-2">
        <CardBody className="gap-3 p-4">
          <div>
            <h2 className="text-lg font-semibold text-default-900">Generation history</h2>
            <p className="text-sm text-default-600">Latest 100 generated spreadsheets, newest first.</p>
          </div>
          {!canAccess ? <p className="text-sm text-default-500">History is available online after signing in.</p>
            : historyError ? <p role="alert" className="text-sm text-danger-600">Unable to load history: {historyError}</p>
            : (
              <Table aria-label="Generation history" removeWrapper>
                <TableHeader>
                  <TableColumn>GENERATED</TableColumn>
                  <TableColumn>USER</TableColumn>
                  <TableColumn>SPREADSHEET</TableColumn>
                  <TableColumn>CAPTURE DATES</TableColumn>
                  <TableColumn align="end">CAPTURES</TableColumn>
                </TableHeader>
                <TableBody items={history} isLoading={historyLoading}
                  loadingContent={<Spinner label="Loading history..." />}
                  emptyContent="No spreadsheets have been generated yet.">
                  {(entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap">{new Date(entry.generatedAt).toLocaleString()}</TableCell>
                      <TableCell>{entry.userEmail || entry.userId}</TableCell>
                      <TableCell>
                        <p>{BANDING_UPLOAD_TYPES.find(({ id }) => id === entry.kind)?.label || entry.kind}</p>
                        <p className="break-all text-xs text-default-500">{entry.filename}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{entry.startDate} to {entry.endDate}</TableCell>
                      <TableCell className="text-right tabular-nums">{entry.rowCount}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
        </CardBody>
      </Card>
      <ModalShell modalProps={{
        isOpen: !!generationError,
        onClose: () => setGenerationError(""),
        placement: "center",
        size: "md",
        scrollBehavior: "inside",
      }}>
        <ModalHeaderShell>Unable to generate spreadsheet</ModalHeaderShell>
        <ModalBodyShell>
          <p className="whitespace-pre-wrap break-words text-sm">{generationError}</p>
        </ModalBodyShell>
        <ModalFooterShell>
          <Button {...modalPrimaryButtonProps} onPress={() => setGenerationError("")}>Close</Button>
        </ModalFooterShell>
      </ModalShell>
    </div>
  );
}
