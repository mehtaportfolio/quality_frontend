import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "../../config";
import IndianCottonUploadModal from "./IndianCottonUploadModal";
import IndianCottonArrivalUploadModal from "./IndianCottonArrivalUploadModal";
import IndianCottonPendingModal, { type IndianCottonStatusKey } from "./IndianCottonPendingModal";
import IndianCottonParameterUpdateModal from "./IndianCottonParameterUpdateModal";
import IndianCottonSamplingModal from "./IndianCottonSamplingModal";

interface IndianCottonSummary {
  totalRows: number;
  pendingResults: number;
  trashMoisture: number;
  probeMoisture: number;
  afis: number;
  categories: Array<{ category: string; categoryType: string; count: number; bales: number }>;
}

interface ArrivalSyncResult {
  inserted: number;
  duplicates: number;
  arrivalCount: number;
}

interface SamplingSummary {
  totalPending: number;
  categories: SamplingCategory[];
}

interface SamplingCategory {
  category: string;
  categoryType: string;
  count: number;
}

const EMPTY_SUMMARY: IndianCottonSummary = {
  totalRows: 0,
  pendingResults: 0,
  trashMoisture: 0,
  probeMoisture: 0,
  afis: 0,
  categories: [],
};

const EMPTY_SAMPLING_SUMMARY: SamplingSummary = {
  totalPending: 0,
  categories: [],
};

const STATUS_CARDS: Array<{ key: IndianCottonStatusKey; title: string; description: string }> = [
  { key: "pendingResults", title: "Pending Results", description: "Rows with one or more pending HVI results" },
  { key: "trashMoisture", title: "Trash & Moisture", description: "Rows missing Trash % or MC" },
  { key: "probeMoisture", title: "Probe Moisture", description: "Rows missing Probe Moisture" },
  { key: "afis", title: "AFIS", description: "Rows with one or more missing AFIS values" },
] as const;

export default function IndianCottonManagement({
  onBack,
}: {
  onBack: () => void;
}) {
  const [showUploadChoice, setShowUploadChoice] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showArrivalUploadModal, setShowArrivalUploadModal] = useState(false);
  const [syncingArrivals, setSyncingArrivals] = useState(false);
  const [arrivalSyncError, setArrivalSyncError] = useState("");
  const [arrivalSyncResult, setArrivalSyncResult] = useState<ArrivalSyncResult | null>(null);
  const [summary, setSummary] = useState<IndianCottonSummary>(EMPTY_SUMMARY);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [activeStatus, setActiveStatus] = useState<IndianCottonStatusKey | null>(null);
  const [showParameterUpdate, setShowParameterUpdate] = useState(false);
  const [showSamplingModal, setShowSamplingModal] = useState(false);
  const [samplingCategoryFilter, setSamplingCategoryFilter] = useState<SamplingCategory | null>(null);
  const [categoryExpanded, setCategoryExpanded] = useState(true);
  const [statusExpanded, setStatusExpanded] = useState(false);
  const [samplingExpanded, setSamplingExpanded] = useState(false);
  const [samplingSummary, setSamplingSummary] = useState<SamplingSummary>(EMPTY_SAMPLING_SUMMARY);
  const [loadingSamplingSummary, setLoadingSamplingSummary] = useState(true);
  const [samplingSummaryError, setSamplingSummaryError] = useState("");

  const fetchSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/summary`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load Indian cotton summary.");
      }
      setSummary(result.data);
    } catch (error) {
      console.error("Failed to fetch Indian cotton summary:", error);
      setSummaryError(error instanceof Error ? error.message : "Failed to load Indian cotton summary.");
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  const fetchSamplingSummary = useCallback(async () => {
    setLoadingSamplingSummary(true);
    setSamplingSummaryError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/lot-sampling/pending-summary`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load pending sampling summary.");
      }
      setSamplingSummary(result.data);
    } catch (error) {
      console.error("Failed to fetch pending sampling summary:", error);
      setSamplingSummaryError(error instanceof Error ? error.message : "Failed to load pending sampling summary.");
    } finally {
      setLoadingSamplingSummary(false);
    }
  }, []);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    void fetchSamplingSummary();
  }, [fetchSamplingSummary]);

  const syncArrivalToResults = async () => {
    setSyncingArrivals(true);
    setArrivalSyncError("");
    setArrivalSyncResult(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/sync-arrivals`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to copy arrival data to results.");
      }

      setArrivalSyncResult({
        inserted: result.inserted,
        duplicates: result.duplicates,
        arrivalCount: result.arrivalCount,
      });
      void fetchSummary();
    } catch (error) {
      console.error("Failed to copy cotton arrival data to results:", error);
      setArrivalSyncError(error instanceof Error ? error.message : "Failed to copy arrival data to results.");
    } finally {
      setSyncingArrivals(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-red-100 pb-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-red-500">
            Cotton Details &amp; Its Mixing Analysis
          </p>
          <h2 className="mt-1 text-2xl font-bold text-red-700">
            Indian Cotton Management
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void syncArrivalToResults()}
            disabled={syncingArrivals}
            aria-label="Copy Arrival data to Results"
            title="Copy Arrival data to Results"
            className="rounded-lg border border-red-200 p-2 text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              className={`h-5 w-5 ${syncingArrivals ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M20 7v5h-5" />
              <path d="M4 17v-5h5" />
              <path d="M5.64 9a7 7 0 0 1 11.5-2L20 12M4 12l2.86 5a7 7 0 0 0 11.5-2" />
            </svg>
          </button>
          <button
            onClick={() => setShowUploadChoice(true)}
            disabled={syncingArrivals}
            className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white transition hover:bg-red-800"
          >
            Upload
          </button>
          <button
            onClick={onBack}
            className="rounded-lg bg-gray-100 px-4 py-2 font-semibold text-gray-700 transition hover:bg-gray-200"
          >
            Back to Cotton
          </button>
        </div>
      </div>

      {summaryError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <span>{summaryError}</span>
          <button
            type="button"
            onClick={() => void fetchSummary()}
            className="font-semibold underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}
      {arrivalSyncError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <span>{arrivalSyncError}</span>
          <button
            type="button"
            onClick={() => setArrivalSyncError("")}
            aria-label="Dismiss sync error"
            className="font-semibold"
          >
            &times;
          </button>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Cotton by Category</h3>
            <p className="mt-1 text-sm text-gray-500">Record counts grouped by category and category type.</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden text-sm font-semibold text-gray-500 sm:inline">
              {loadingSummary ? "Loading..." : `${summary.totalRows.toLocaleString()} total rows`}
            </span>
            <button
              type="button"
              onClick={() => setCategoryExpanded((expanded) => !expanded)}
              aria-expanded={categoryExpanded}
              aria-controls="cotton-by-category-cards"
              aria-label={categoryExpanded ? "Hide Cotton by Category cards" : "Show Cotton by Category cards"}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <svg
                className={`h-5 w-5 transition-transform ${categoryExpanded ? "rotate-0" : "-rotate-90"}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {categoryExpanded && (
          <div id="cotton-by-category-cards">
            <span className="mb-3 block text-sm font-semibold text-gray-500 sm:hidden">
              {loadingSummary ? "Loading..." : `${summary.totalRows.toLocaleString()} total rows`}
            </span>
            {loadingSummary ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
                Loading category counts...
              </div>
            ) : summary.categories.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {summary.categories.map((item) => (
                  <article
                    key={`${item.category}\u0000${item.categoryType}`}
                    className="flex items-center justify-between gap-4 rounded-xl border border-red-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-red-600">{item.category}</p>
                      <h4 className="mt-1 font-semibold text-gray-800">{item.categoryType}</h4>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xl font-bold text-red-700">{item.count.toLocaleString()} Lots</p>
                      <p className="mt-1 text-sm font-semibold text-gray-600">
                        {item.bales.toLocaleString(undefined, { maximumFractionDigits: 2 })} Bales
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
                No Indian cotton records found. Upload a template to get started.
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Results Status</h3>
            <p className="mt-1 text-sm text-gray-500">Number of rows with missing test results or measurements.</p>
          </div>
          <button
            type="button"
            onClick={() => setStatusExpanded((expanded) => !expanded)}
            aria-expanded={statusExpanded}
            aria-controls="results-status-cards"
            aria-label={statusExpanded ? "Hide Results Status cards" : "Show Results Status cards"}
            className="shrink-0 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
          >
            <svg
              className={`h-5 w-5 transition-transform ${statusExpanded ? "rotate-0" : "-rotate-90"}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {statusExpanded && (
          <div id="results-status-cards" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {STATUS_CARDS.map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveStatus(card.key)}
                className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-red-300"
              >
                <p className="text-sm font-semibold text-gray-700">{card.title}</p>
                <p className="mt-1 min-h-10 text-xs leading-5 text-gray-500">{card.description}</p>
                <p className="mt-3 text-3xl font-bold text-gray-900">
                  {loadingSummary ? <span className="text-lg text-gray-400">Loading...</span> : summary[card.key].toLocaleString()}
                </p>
                <p className="mt-1 text-xs font-medium text-gray-500">rows</p>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowParameterUpdate(true)}
              className="rounded-xl border border-red-100 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <p className="text-sm font-semibold text-gray-700">Parameter wise update</p>
              <p className="mt-1 min-h-10 text-xs leading-5 text-gray-500">
                Review and fill blank result parameters.
              </p>
              <p className="mt-3 text-sm font-bold text-red-700">Open updater</p>
            </button>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Sampling Status</h3>
            <p className="mt-1 text-sm text-gray-500">Arrival bargains not yet recorded in lot sampling.</p>
          </div>
          <button
            type="button"
            onClick={() => setSamplingExpanded((expanded) => !expanded)}
            aria-expanded={samplingExpanded}
            aria-controls="sampling-status-content"
            aria-label={samplingExpanded ? "Hide Sampling Status" : "Show Sampling Status"}
            className="shrink-0 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
          >
            <svg
              className={`h-5 w-5 transition-transform ${samplingExpanded ? "rotate-0" : "-rotate-90"}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {samplingExpanded && (
          <div id="sampling-status-content">
            {samplingSummaryError ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <span>{samplingSummaryError}</span>
                <button
                  type="button"
                  onClick={() => void fetchSamplingSummary()}
                  className="font-semibold underline underline-offset-2"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="w-full rounded-xl border border-red-100 bg-white p-5 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setSamplingCategoryFilter(null);
                    setShowSamplingModal(true);
                  }}
                  className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3 text-left focus:outline-none focus:ring-2 focus:ring-red-300"
                >
                  <h4 className="font-bold text-gray-800">Pending Sampling</h4>
                  <span className="text-sm font-bold text-red-700">
                    {loadingSamplingSummary ? "Loading..." : `${samplingSummary.totalPending.toLocaleString()} pending samples`}
                  </span>
                </button>
                {loadingSamplingSummary ? (
                  <p className="py-4 text-center text-sm text-gray-500">Loading category counts...</p>
                ) : samplingSummary.categories.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {samplingSummary.categories.map((item) => (
                      <button
                        type="button"
                        key={`${item.category}\u0000${item.categoryType}`}
                        onClick={() => {
                          setSamplingCategoryFilter(item);
                          setShowSamplingModal(true);
                        }}
                        className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-4 py-3 text-left transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-300"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold uppercase tracking-wide text-red-600">{item.category}</p>
                          <p className="mt-1 truncate text-sm font-semibold text-gray-700">{item.categoryType}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-gray-900">
                          {item.count.toLocaleString()} {item.count === 1 ? "sample" : "samples"}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="py-4 text-center text-sm text-gray-500">No pending sampling bargains.</p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {showUploadChoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="indian-cotton-upload-choice-title"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
              <h3 id="indian-cotton-upload-choice-title" className="text-xl font-bold text-gray-800">
                Choose Upload Type
              </h3>
              <button
                type="button"
                onClick={() => setShowUploadChoice(false)}
                aria-label="Close upload type dialog"
                className="text-2xl leading-none text-gray-400 transition hover:text-gray-600"
              >
                &times;
              </button>
            </div>
            <div className="grid gap-3 p-6">
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowArrivalUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Arrival
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Results
              </button>
            </div>
          </div>
        </div>
      )}
      {arrivalSyncResult && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="arrival-sync-result-title"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="border-b border-gray-100 bg-gray-50 p-6">
              <h3 id="arrival-sync-result-title" className="text-xl font-bold text-gray-800">
                Arrival Sync Complete
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                Arrival records were checked against Indian Cotton Results.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 p-6">
              <div className="rounded-xl border border-green-100 bg-green-50 p-4 text-center">
                <p className="text-2xl font-bold text-green-700">{arrivalSyncResult.inserted.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-green-800">Bargains pasted</p>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-center">
                <p className="text-2xl font-bold text-amber-700">{arrivalSyncResult.duplicates.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-amber-800">Duplicates skipped</p>
              </div>
              <p className="col-span-2 text-center text-xs text-gray-500">
                {arrivalSyncResult.arrivalCount.toLocaleString()} arrival bargains checked.
              </p>
            </div>
            <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
              <button
                type="button"
                onClick={() => setArrivalSyncResult(null)}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {showArrivalUploadModal && (
        <IndianCottonArrivalUploadModal
          onClose={() => setShowArrivalUploadModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showUploadModal && (
        <IndianCottonUploadModal
          onClose={() => setShowUploadModal(false)}
          onUploadSuccess={() => void fetchSummary()}
        />
      )}
      {activeStatus && (
        <IndianCottonPendingModal
          status={activeStatus}
          onClose={() => setActiveStatus(null)}
          onUpdated={() => void fetchSummary()}
        />
      )}
      {showParameterUpdate && (
        <IndianCottonParameterUpdateModal
          onClose={() => setShowParameterUpdate(false)}
          onUpdated={() => void fetchSummary()}
        />
      )}
      {showSamplingModal && (
        <IndianCottonSamplingModal
          categoryFilter={samplingCategoryFilter}
          onClose={() => setShowSamplingModal(false)}
          onMarked={() => void fetchSamplingSummary()}
        />
      )}
    </div>
  );
}
