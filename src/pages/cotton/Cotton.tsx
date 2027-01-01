import { canAccessPage, type PageAccessUser } from "../../hooks/useRolePermissions";

export default function Cotton({ 
  user,
  onOpenMixing,
  onOpenPlanning, 
  onOpenDistribution,
  onOpenCottonCostCalculation,
  onOpenIndianCottonManagement,
  onOpenImportedCottonManagement
}: { 
  user: PageAccessUser;
  onOpenMixing: () => void;
  onOpenPlanning: () => void;
  onOpenDistribution: () => void;
  onOpenCottonCostCalculation: () => void;
  onOpenIndianCottonManagement: () => void;
  onOpenImportedCottonManagement: () => void;
}) {
  const buttons = [
    { page: "cotton-mixing", label: "Cotton Mixing", description: "Analyze and manage cotton mixing details", action: onOpenMixing },
    { page: "cotton-planning", label: "Cotton Planning", description: "Plan cotton requirements and usage", action: onOpenPlanning },
    { page: "cotton-distribution", label: "Cotton Distribution", description: "Track cotton distribution across units", action: onOpenDistribution },
    { page: "cotton-cost-calculation", label: "Cotton Cost Calculation", description: "Calculate the average cotton mixing cost per kg of yarn", action: onOpenCottonCostCalculation },
    { page: "indian-cotton-management", label: "Indian Cotton Management", description: "Manage Indian cotton records and details", action: onOpenIndianCottonManagement },
    { page: "imported-cotton-management", label: "Imported Cotton Management", description: "Manage imported cotton records and stock", action: onOpenImportedCottonManagement },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <h2 className="text-2xl font-bold text-red-700">Cotton Details & Its Mixing Analysis</h2>
      </div>

      <div className="flex flex-wrap gap-6">
        {buttons.filter((btn) => canAccessPage(user, btn.page)).map((btn) => (
          <div
            key={btn.page}
            className="bg-white border border-gray-200 rounded-lg shadow p-6 w-72 cursor-pointer
                       hover:shadow-lg hover:border-red-300 transition"
            onClick={btn.action}
          >
            <h3 className="text-lg font-bold text-red-700">{btn.label}</h3>
            <p className="text-sm text-gray-600 mt-2">
              {btn.description}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
