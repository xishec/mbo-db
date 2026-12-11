import { Button, Input, Select, SelectItem, Textarea, Tooltip } from "@heroui/react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { lazy, Suspense, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { birdEventsStore, useBirdEventsVersion } from "../../../services/birdEventsStore";
import { useAppStore } from "../../../stores/useAppStore";
import { isActiveBirdEvent } from "../../../stores/derive";
import mboMap from "../../../assets/seg-mbo-map.jpg";
import udemMap from "../../../assets/seg-udem-map.jpg";
import { modalInputProps } from "../../Modals/modalDefaults";
import ModalShell, { ModalBodyShell, ModalFooterShell, ModalHeaderShell } from "../../Modals/ModalShell";
import PageHeader from "../PageHeader";
import { showPersistentErrorToast } from "../../../utils/toast";
import { buildSEGReport, SEG_SPECIES, type SEGSpeciesSummary } from "./segPermitUtils";
import "./segPermit.css";

const BirdEventsTable = lazy(() => import("../Programs/Captures/BirdEventsTable"));

const DEFAULT_PASSERINE_METHODS = "Pour les passereaux, nous avons capturé les oiseaux à l’aide de 16 filets japonais de 12 mètres de long avec des mailles de 30mm. Les filets sont passifs, aucun leurre audio n’a été utilisé.";
const DEFAULT_OWL_METHODS = "Le projet de suivi de la petite nyctale a eu lieu du 28 septembre au 6 novembre lorsqu’une bagueuse était disponible et que les conditions météorologiques le permettaient. Nous avons capturé les oiseaux à l’aide de 5 filets japonais de 12 mètres de long avec des mailles de 60mm. Un leurre audio du chant de la petite nyctale a été utilisé toute la durée de l’ouverture des filets.";
const DEFAULT_FALCON_METHODS = "Quatre jeunes faucons furent bagués à la tour de l’université de Montréal le 5 juin 2024. Des bagues de couleur noir avec l’écriture blanche leurs a aussi été installé afin de mieux les identifier avec un appareil photo ou des jumelles. Les jeunes furent pesé seulement.";
const DEFAULT_FALCON_NO_CAPTURES = "Aucun jeune faucon ne fut bagué cette année. La nichée n’a pas eu de succès.";

function SummaryTable({ rows }: { rows: SEGSpeciesSummary[] }) {
  const totals = rows.reduce((sum, row) => ({
    newCaptures: sum.newCaptures + row.newCaptures,
    recaptures: sum.recaptures + row.recaptures,
    total: sum.total + row.total,
  }), { newCaptures: 0, recaptures: 0, total: 0 });

  return (
    <table>
      <thead>
        <tr><th>Espèce</th><th>Nouvelle<br />capture</th><th>Recapture</th><th>Total</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.code}>
            <td>{row.name}</td><td>{row.newCaptures}</td><td>{row.recaptures}</td><td>{row.total}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><th>Total</th><td>{totals.newCaptures}</td><td>{totals.recaptures}</td><td>{totals.total}</td></tr>
      </tfoot>
    </table>
  );
}

export default function SEGPermit() {
  const version = useBirdEventsVersion();
  const bandResetsMap = useAppStore((state) => state.bandResetsMap);
  const aliases = useAppStore((state) => state.speciesAliasesMap);
  const programs = useAppStore((state) => state.programsMap);
  const currentYear = String(new Date().getFullYear());
  const [year, setYear] = useState(currentYear);
  const [permitNumber, setPermitNumber] = useState("2025-03-26-3910-06-S-G");
  const [passerineMethods, setPasserineMethods] = useState(DEFAULT_PASSERINE_METHODS);
  const [owlMethods, setOwlMethods] = useState(DEFAULT_OWL_METHODS);
  const [mortality, setMortality] = useState("Aucune blessure ni mortalité n’est survenue.");
  const [falconMethodsOverride, setFalconMethods] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isMissingLocationsOpen, setIsMissingLocationsOpen] = useState(false);

  const years = useMemo(() => {
    const values = new Set([currentYear]);
    for (const event of birdEventsStore.getAll().values()) {
      if (isActiveBirdEvent(event, bandResetsMap) && /^\d{4}-\d{2}-\d{2}$/.test(event.date)) {
        values.add(event.date.slice(0, 4));
      }
    }
    return Array.from(values).sort((a, b) => b.localeCompare(a));
    // The event Map is mutable; its version invalidates this memo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, bandResetsMap, currentYear]);

  const { captures, summary, falconSummary, missingLocationEvents, missingLocationCount } = useMemo(
    () => buildSEGReport(birdEventsStore.getAll().values(), year, bandResetsMap, aliases, programs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, year, bandResetsMap, aliases, programs]
  );

  const falconMethods = falconMethodsOverride ?? (falconSummary.total > 0 ? DEFAULT_FALCON_METHODS : DEFAULT_FALCON_NO_CAPTURES);

  const downloadExcel = async () => {
    setIsExporting(true);
    try {
      const { buildSEGWorkbook } = await import("./segPermitExcel");
      const url = URL.createObjectURL(await buildSEGWorkbook(captures, programs, aliases));
      const link = document.createElement("a");
      link.href = url;
      link.download = `RA_Oiseaux_Baguage_OOMcGill_${year}.xlsx`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showPersistentErrorToast("Unable to export SEG spreadsheet", error, "Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const printReport = () => {
    const previousTitle = document.title;
    document.title = `SEG_Permit_${year}`;
    window.print();
    document.title = previousTitle;
  };

  const report = (
    <article className="seg-permit-report" lang="fr">
      <section className="seg-permit-sheet">
        <header>
          <h1>Rapport des activités concernant le permis scientifique</h1>
          <p>{permitNumber}</p>
          <h2>OBSERVATOIRE D’OISEAUX DE MCGILL</h2>
        </header>
        <figure>
          <img src={mboMap} alt="Carte de la station de l’Observatoire d’oiseaux de McGill" />
          <figcaption><strong>Figure 1. Carte localisant la station de l’OOM</strong> (45°25'45.28"N, 73°56'18.43"O)</figcaption>
        </figure>
        <h3>Matériel et méthode</h3>
        <p className="seg-permit-prose">{passerineMethods}</p>
        <p className="seg-permit-prose">{owlMethods}</p>
        <h3>Liste et nombre des spécimens</h3>
        <p>Le nombre d’individu bagué et recapturé pour chaque espèce est résumé dans le tableau 1. Les données brutes sont disponibles dans le fichier Excel.</p>
      </section>
      <section className="seg-permit-sheet">
        <h3>Tableau 1. Nombre d’individus capturés par espèce à l’OOM</h3>
        <SummaryTable rows={summary.filter((row) => row.total > 0).sort((a, b) => a.name.localeCompare(b.name, "fr"))} />
        <h3>Données biologiques enregistrées</h3>
        <p>Âge, sexe (dans certains cas), mesure de l’aile et poids.</p>
        <h3>Mortalité</h3>
        <p className="seg-permit-prose">{mortality}</p>
      </section>
      <section className="seg-permit-sheet seg-permit-udem-sheet">
        <header><h2>FAUCON PELLERIN</h2></header>
        <figure className="seg-permit-udem-map">
          <img src={udemMap} alt="Carte de l’Université de Montréal" />
          <figcaption><strong>Figure 2. Carte localisant l’Université de Montréal</strong> (45°30'09.74"N, 73°36'54.75"O)</figcaption>
        </figure>
        <h3>Matériel et méthode</h3>
        <p className="seg-permit-prose">{falconMethods}</p>
      </section>
    </article>
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 pt-4 sm:p-8 sm:pt-4">
      <PageHeader title="SEG Permit" subtitle="Annual permit report and raw capture data for MBO and UDEM peregrine falcons." />
      <div className="flex flex-wrap items-end gap-4">
        <Select {...modalInputProps} className="w-40" label="Year" disallowEmptySelection selectedKeys={[year]}
          onSelectionChange={(keys) => { const selected = Array.from(keys)[0]; if (selected) setYear(String(selected)); }}>
          {years.map((value) => <SelectItem key={value}>{value}</SelectItem>)}
        </Select>
        <Button color="primary" onPress={printReport}>Export / Print PDF</Button>
        <Button color="primary" variant="bordered" onPress={downloadExcel} isLoading={isExporting}>Download Excel</Button>
      </div>
      <p className="text-sm text-default-600">
        {captures.length} capture events · January 1–December 31, {year}. PDF export opens the print dialog; choose Save as PDF.
        {captures.length === 0 && " No matching captures are recorded for this year."}
      </p>
      <p className="text-sm text-default-600">
        Includes the {SEG_SPECIES.length} SEG species at MBO and peregrine falcons (PEFA) at UDEM. Other locations are excluded.
        Totals count every new capture and recapture. Only species with captures appear in the MBO table.
      </p>
      <details className="rounded-lg border border-default-200 p-4">
        <summary className="cursor-pointer font-medium">MBO permit species ({SEG_SPECIES.length})</summary>
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          {SEG_SPECIES.map((species) => <li key={species.code}>{species.code} — {species.name}</li>)}
        </ul>
      </details>
      {missingLocationCount > 0 && (
        <div className="flex items-center gap-1 text-sm text-warning-700">
          <p>{missingLocationCount} matching capture events have no location and are excluded. Add their locations to include eligible captures.</p>
          <Tooltip content="View excluded captures">
            <Button isIconOnly size="sm" variant="light" color="warning" className="h-6 min-w-6 w-6 shrink-0"
              aria-label="View captures missing a location" onPress={() => setIsMissingLocationsOpen(true)}>
              <InformationCircleIcon className="h-4 w-4" />
            </Button>
          </Tooltip>
        </div>
      )}
      <details className="rounded-lg border border-default-200 p-4">
        <summary className="cursor-pointer font-medium">Report text</summary>
        <p className="my-3 text-sm text-default-600">
          Prefilled with Cindy’s exact example wording (2025 MBO and 2024 UDEM when falcons were banded).
          Review the permit number, dates, counts, methods and mortality for the selected year. These edits apply to this preview and PDF only.
        </p>
        <div className="grid gap-4">
          <Input {...modalInputProps} label="Permit number" value={permitNumber} onValueChange={setPermitNumber} />
          <Textarea {...modalInputProps} label="Passerine methods" value={passerineMethods} onValueChange={setPasserineMethods} />
          <Textarea {...modalInputProps} label="Owl methods" value={owlMethods} onValueChange={setOwlMethods} />
          <Textarea {...modalInputProps} label="Mortality and injuries" placeholder="Describe any incidents, or confirm that there were none."
            value={mortality} onValueChange={setMortality} />
          <Textarea {...modalInputProps} label="UDEM peregrine methods and notes"
            placeholder="Describe the banding dates, methods and colour bands for this year."
            value={falconMethods} onValueChange={setFalconMethods} />
        </div>
      </details>
      <p className="text-sm text-default-600">
        Excel uses the Ministry template’s RAPPORT sheet, columns and formatting. Full capture comments, including colour-band information, are exported in COMMENTAIRE.
        Tarsus length is left blank because it is not recorded in MBO DB.
      </p>
      {report}
      {isMissingLocationsOpen && (
        <ModalShell modalProps={{ isOpen: true, onClose: () => setIsMissingLocationsOpen(false), size: "5xl", scrollBehavior: "inside" }}>
          <ModalHeaderShell>Captures without a location — {year}</ModalHeaderShell>
          <ModalBodyShell>
            <p className="text-sm text-default-600">These captures are excluded from the SEG export until an eligible location is recorded.</p>
            <Suspense fallback={<p className="text-sm text-default-500">Loading captures...</p>}>
              <BirdEventsTable birdEvents={missingLocationEvents} maxTableHeight={400} allowInspectHistory />
            </Suspense>
          </ModalBodyShell>
          <ModalFooterShell><Button onPress={() => setIsMissingLocationsOpen(false)}>Close</Button></ModalFooterShell>
        </ModalShell>
      )}
      {createPortal(<div className="seg-permit-print">{report}</div>, document.body)}
    </div>
  );
}
