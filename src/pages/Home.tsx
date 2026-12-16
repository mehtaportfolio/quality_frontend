

import {
  canAccessPage,
  PAGE_ACCESS_OPTIONS,
  type PageAccessUser,
} from "../hooks/useRolePermissions";

export default function Home({
  user,
  onOpenComplaint,
  onOpenDispatch,
  onOpenResults,
  onOpenCotton,
  onOpenYarnRealization,
  onOpenContainerStuffing,
}: {
  user: PageAccessUser;
  onOpenComplaint: () => void;
  onOpenDispatch: () => void;
  onOpenResults: () => void;
  onOpenCotton: () => void;
  onOpenYarnRealization: () => void;
  onOpenContainerStuffing: () => void;
}) {
  const cards = [
    {
      page: "container-stuffing",
      title: "Container Stuffing",
      description: "Calculate optimal carton stuffing in containers",
      action: onOpenContainerStuffing,
    },
    {
      page: "cotton",
      title: "Cotton Details & Its Mixing Analysis",
      description: "View cotton mixing, planning & distribution",
      action: onOpenCotton,
    },
    {
      page: "complaint",
      title: "Complaint Analysis",
      description: "View yarn & fabric complaint details",
      action: onOpenComplaint,
    },
    {
      page: "dispatch",
      title: "Dispatch Details",
      description: "View all dispatch details by division",
      action: onOpenDispatch,
    },
    {
      page: "dispatch-results",
      title: "Dispatch Results",
      description: "View quality results for dispatch",
      action: onOpenResults,
    },
    {
      page: "uster-report",
      title: "Uster Quantum Daily Report",
      description: "View Uster Quantum daily reports",
      action: () => window.open("https://uster-quantum-daily-report.qualitypm.workers.dev/", "_blank"),
    },
    {
      page: "yarn-realization",
      title: "Yarn Realization",
      description: "View latest yarn realization data",
      action: onOpenYarnRealization,
    },
  ] as const;
  const visibleCards = cards.filter((card) => canAccessPage(user, card.page));
  const hasAssignedPages = PAGE_ACCESS_OPTIONS.some(
    ({ key }) => key !== "home" && canAccessPage(user, key)
  );

  return (
    visibleCards.length === 0 ? (
      <p className="text-gray-600">
        {hasAssignedPages
          ? "Your assigned pages are available from the Go to page menu."
          : "No dashboard pages have been assigned to this account."}
      </p>
    ) : (
      <div className="flex flex-wrap gap-6">
        {visibleCards.map((card) => (
          <div
            key={card.page}
            onClick={card.action}
            className="bg-white border border-gray-200 rounded-lg shadow p-6 w-72 cursor-pointer
                       hover:shadow-lg hover:border-red-300 transition"
          >
            <h3 className="text-lg font-bold text-red-700">{card.title}</h3>
            <p className="text-sm text-gray-600 mt-2">{card.description}</p>
          </div>
        ))}
      </div>
    )
  );
}
