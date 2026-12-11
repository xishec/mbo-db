import { Button, Input, Select, SelectItem, Textarea } from "@heroui/react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { birdEventsStore, useBirdEventsVersion } from "../../../services/birdEventsStore";
import { useAppStore } from "../../../stores/useAppStore";
import { isActiveBirdEvent } from "../../../stores/derive";
import mboMap from "../../../assets/seg-mbo-map.jpg";
import { modalInputProps } from "../../Modals/modalDefaults";
import PageHeader from "../PageHeader";
import { buildSEGCsv, buildSEGReport, type SEGSpeciesSummary } from "./segPermitUtils";
import "./segPermit.css";

const DEFAULT_PASSERINE_METHODS = "Pour les passereaux, nous avons capturé les oiseaux à l’aide de 16 filets japonais de 12 mètres de long avec des mailles de 30 mm. Les filets sont passifs, aucun leurre audio n’a été utilisé.";
const DEFAULT_OWL_METHODS = "Le suivi de la petite nyctale a eu lieu lorsqu’une bagueuse ou un bagueur était disponible et que les conditions météorologiques le permettaient. Nous avons capturé les oiseaux à l’aide de 5 filets japonais de 12 mètres de long avec des mailles de 60 mm. Un leurre audio du chant de la petite nyctale a été utilisé toute la durée de l’ouverture des filets.";

function SummaryTable({ rows }: { rows: SEGSpeciesSummary[] }) {
  const totals = rows.reduce((sum, row) => ({
    newCaptures: sum.newCaptures + row.newCaptures,
    recaptures: sum.recaptures + row.recaptures,
    total: sum.total + row.total,
  }), { newCaptures: 0, recaptures: 0, total: 0 });

  return (
    <table>
      <thead>
        <tr><th>Espèce</th><th>Nouvelle capture</th><th>Recapture</th><th>Total</th></tr>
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
  const [permitNumber, setPermitNumber] = useState("");
  const [passerineMethods, setPasserineMethods] = useState(DEFAULT_PASSERINE_METHODS);
  const [owlMethods, setOwlMethods] = useState(DEFAULT_OWL_METHODS);
  const [mortality, setMortality] = useState("");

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

  const { captures, summary, missingLocationCount } = useMemo(
    () => buildSEGReport(birdEventsStore.getAll().values(), year, bandResetsMap, aliases, programs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, year, bandResetsMap, aliases, programs]
  );

  const downloadCsv = () => {
    const url = URL.createObjectURL(new Blob([buildSEGCsv(captures, programs, aliases)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `SEG_Permit_${year}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          {permitNumber.trim() && <p>{permitNumber}</p>}
          <p>Année {year}</p>
          <h2>OBSERVATOIRE D’OISEAUX DE MCGILL</h2>
        </header>
        <figure>
          <img src={mboMap} alt="Carte de la station de l’Observatoire d’oiseaux de McGill" />
          <figcaption><strong>Figure 1.</strong> Station de l’OOM (45°25′45.28″N, 73°56′18.43″O)</figcaption>
        </figure>
        <h3>Matériel et méthode</h3>
        <p className="seg-permit-prose">{passerineMethods}</p>
        <p className="seg-permit-prose">{owlMethods}</p>
        <h3>Liste et nombre des spécimens</h3>
        <p>Les nouvelles captures et recaptures pour chaque espèce sont résumées dans le tableau 1. Les données brutes sont disponibles dans le fichier CSV joint.</p>
      </section>
      <section className="seg-permit-sheet">
        <h3>Tableau 1. Nombre de captures par espèce à l’OOM</h3>
        <SummaryTable rows={summary} />
        <p className="seg-permit-count-note">Chaque événement de capture est compté, y compris les recaptures d’un même individu.</p>
        <h3>Données biologiques enregistrées</h3>
        <p>Âge, sexe (dans certains cas), mesure de l’aile et poids.</p>
        <h3>Mortalité</h3>
        <p className="seg-permit-prose">{mortality.trim() || "À compléter avant transmission."}</p>
      </section>
    </article>
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 pt-4 sm:p-8 sm:pt-4">
      <PageHeader title="SEG Permit" subtitle="Annual permit report and raw capture data for the eight SEG species at MBO." />
      <div className="flex flex-wrap items-end gap-4">
        <Select {...modalInputProps} className="w-40" label="Year" disallowEmptySelection selectedKeys={[year]}
          onSelectionChange={(keys) => { const selected = Array.from(keys)[0]; if (selected) setYear(String(selected)); }}>
          {years.map((value) => <SelectItem key={value}>{value}</SelectItem>)}
        </Select>
        <Button color="primary" onPress={printReport}>Export / Print PDF</Button>
        <Button color="primary" variant="bordered" onPress={downloadCsv}>Download CSV</Button>
      </div>
      <p className="text-sm text-default-600">
        {captures.length} capture events · January 1–December 31, {year}. PDF export opens the print dialog; choose Save as PDF.
        {captures.length === 0 && " No matching captures are recorded for this year."}
      </p>
      <p className="text-sm text-default-600">Includes only RWBL, SSHA, COHA, BLJA, NSWO, COGR, RUBL and BHCO at MBO.</p>
      {missingLocationCount > 0 && (
        <p className="text-sm text-warning-700">
          {missingLocationCount} matching capture events have no location and are excluded. Add their locations to include eligible captures.
        </p>
      )}
      <details className="rounded-lg border border-default-200 p-4">
        <summary className="cursor-pointer font-medium">Report text</summary>
        <p className="my-3 text-sm text-default-600">
          Review the methods copied from the example. Add the current permit number and mortality information before submitting.
          These edits apply to this preview and PDF only.
        </p>
        <div className="grid gap-4">
          <Input {...modalInputProps} label="Permit number" value={permitNumber} onValueChange={setPermitNumber} />
          <Textarea {...modalInputProps} label="Passerine methods" value={passerineMethods} onValueChange={setPasserineMethods} />
          <Textarea {...modalInputProps} label="Owl methods" value={owlMethods} onValueChange={setOwlMethods} />
          <Textarea {...modalInputProps} label="Mortality and injuries" placeholder="Describe any incidents, or confirm that there were none."
            value={mortality} onValueChange={setMortality} />
        </div>
      </details>
      <p className="text-sm text-default-600">CSV columns match the supplied workbook. Tarsus length is left blank because it is not recorded in MBO DB.</p>
      {report}
      {createPortal(<div className="seg-permit-print">{report}</div>, document.body)}
    </div>
  );
}
