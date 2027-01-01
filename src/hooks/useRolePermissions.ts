export type Role = "Admin" | "Manager" | "User" | "Viewer";

export const PAGE_ACCESS_OPTIONS = [
  { key: "home", label: "Home" },
  { key: "container-stuffing", label: "Container Stuffing" },
  { key: "cotton", label: "Cotton Details" },
  { key: "cotton-mixing", label: "Cotton Mixing" },
  { key: "cotton-planning", label: "Cotton Planning" },
  { key: "cotton-distribution", label: "Cotton Distribution" },
  { key: "cotton-cost-calculation", label: "Cotton Cost Calculation" },
  { key: "indian-cotton-management", label: "Indian Cotton Management" },
  { key: "imported-cotton-management", label: "Imported Cotton Management" },
  { key: "complaint", label: "Complaint Analysis" },
  { key: "dispatch", label: "Dispatch Details" },
  { key: "dispatch-results", label: "Dispatch Results" },
  { key: "yarn-realization", label: "Yarn Realization" },
  { key: "uster-report", label: "Uster Quantum Daily Report" },
] as const;

export type PageKey = (typeof PAGE_ACCESS_OPTIONS)[number]["key"];

export interface PageAccessUser {
  role: Role;
  page_permissions?: PageKey[] | null;
}

export const canAccessPage = (user: PageAccessUser, page: PageKey) => {
  if (page === "home" || user.role === "Admin" || user.page_permissions?.includes(page) === true) {
    return true;
  }

  return page === "cotton" && (
    user.page_permissions?.includes("cotton-mixing") === true ||
    user.page_permissions?.includes("cotton-planning") === true ||
    user.page_permissions?.includes("cotton-distribution") === true ||
    user.page_permissions?.includes("cotton-cost-calculation") === true ||
    user.page_permissions?.includes("indian-cotton-management") === true ||
    user.page_permissions?.includes("imported-cotton-management") === true
  );
};

export const useRolePermissions = (role: Role) => {
  const isAdmin = role === "Admin";
  const isManager = role === "Manager";
  const isUser = role === "User";

  return {
    canView: true, // Everyone can view
    canAdd: isAdmin || isManager || isUser,
    canEdit: isAdmin || isManager || isUser,
    canUpload: isAdmin || isManager || isUser,
    canDelete: isAdmin || isManager, // User and Viewer cannot delete
    canManageUsers: isAdmin, // Only Admin can manage users
    role
  };
};
