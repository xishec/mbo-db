import { lazy, Suspense } from "react";
import Home from "./Home";

const Programs = lazy(() => import("./Programs/Programs"));
const Search = lazy(() => import("./Search"));
const Locations = lazy(() => import("./Locations"));
const DETSearch = lazy(() => import("./DETSearch"));
const DETs = lazy(() => import("./DETs/DETs"));
const SpeciesGroups = lazy(() => import("./SpeciesGroups"));
const Volunteers = lazy(() => import("./Volunteers"));
const Bands = lazy(() => import("./Bands"));
const FunStats = lazy(() => import("./FunStats"));
const Reports = lazy(() => import("./Reports/Reports"));
const SEGPermit = lazy(() => import("./Reports/SEGPermit"));
const BandingUploads = lazy(() => import("./BandingUploads"));
const ImportBanding = lazy(() => import("./ImportBanding"));
const Trends = lazy(() => import("./Trends"));

interface PageContentProps {
  activePage: string;
}

export default function PageContent({ activePage }: PageContentProps) {
  return (
    <div className="h-full">
      <div className="mx-auto h-full">
        <Suspense fallback={<div className="p-8 text-sm text-default-500">Loading page...</div>}>
          {activePage === "home" && <Home />}
          {activePage === "programs" && <Programs />}
          {activePage === "search" && <Search />}
          {activePage === "locations" && <Locations />}
          {activePage === "det-search" && <DETSearch />}
          {activePage === "DETs" && <DETs />}
          {activePage === "species" && <SpeciesGroups />}
          {activePage === "volunteers" && <Volunteers />}
          {activePage === "bands" && <Bands />}
          {activePage === "funstats" && <FunStats />}
          {activePage === "reports" && <Reports />}
          {activePage === "seg-permit" && <SEGPermit />}
          {activePage === "banding-uploads" && <BandingUploads />}
          {activePage === "import-banding" && <ImportBanding />}
          {activePage === "trends" && <Trends />}
        </Suspense>
      </div>
    </div>
  );
}
