import { useState, useEffect } from "react";
import Home from "./pages/Home";
import Complaint from "./pages/complaint/Complaint";
import Dispatch from "./pages/dispatch/Dispatch";
import DispatchResults from "./pages/dispatch-results/DispatchResults";
import Cotton from "./pages/cotton/Cotton";
import CottonMixing from "./pages/cotton/CottonMixing";
import CottonCostCalculation from "./pages/cotton/CottonCostCalculation";
import CottonPlanning from "./pages/cotton/CottonPlanning";
import CottonDistribution from "./pages/cotton/CottonDistribution";
import IndianCottonManagement from "./pages/cotton/IndianCottonManagement";
import ImportedCottonManagement from "./pages/cotton/ImportedCottonManagement";
import YarnRealization from "./pages/yarn-realization/YarnRealization";
import ContainerStuffing from "./pages/container-stuffing/ContainerStuffing";
import Users from "./pages/Users";
import Login from "./components/Login";
import { API_BASE_URL } from "./config";
import {
  canAccessPage,
  PAGE_ACCESS_OPTIONS,
  type PageAccessUser,
  type PageKey,
  type Role,
} from "./hooks/useRolePermissions";

type DashboardTab = Exclude<PageKey, "uster-report"> | "users";

interface AppUser extends PageAccessUser {
  id: string;
  full_name: string;
  role: Role;
}

function getDefaultTab(): DashboardTab {
  return "home";
}

function getAccessibleTab(value: string, user: AppUser): DashboardTab | null {
  if (value === "users") return user.role === "Admin" ? "users" : null;

  const page = PAGE_ACCESS_OPTIONS.find(({ key }) => key === value);
  return page && page.key !== "uster-report" && canAccessPage(user, page.key)
    ? page.key
    : null;
}

function App() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>("home");
  const [restarting, setRestarting] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);

  const handleLoginSuccess = (loggedInUser: AppUser) => {
    setUser(loggedInUser);
    setActiveTab(getDefaultTab());
  };

  const handleLogout = () => {
    setUser(null);
  };

  const handleRestartBackend = async (isAuto = false) => {
    try {
      if (!isAuto) setRestarting(true);
      const res = await fetch(`${API_BASE_URL}/api/restart-service`, { method: "POST" });
      const json = await res.json();
      
      if (json.success) {
        if (!isAuto) alert("Backend restart triggered successfully. The server is restarting...");
        else console.log("Auto-restart triggered");
      } else {
        if (!isAuto) alert(`Failed to restart: ${json.error}`);
      }
    } catch (err) {
      console.error("Restart error:", err);
      if (!isAuto) alert("An error occurred while restarting the backend.");
    } finally {
      if (!isAuto) setRestarting(false);
    }
  };

  useEffect(() => {
    const hasTriggered = sessionStorage.getItem("backend_restart_triggered");
    if (!hasTriggered) {
      handleRestartBackend(true);
      sessionStorage.setItem("backend_restart_triggered", "true");
    }
  }, []);

  if (!user) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  const defaultTab = getDefaultTab();

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Header */}
      <header className="py-4 border-b border-red-200 relative">
        <h1 className="text-center text-3xl font-bold text-red-700">
          Quality Dashboard
        </h1>
        <div className="absolute right-6 top-1/2 -translate-y-1/2 flex items-center space-x-4">
          <select
            aria-label="Go to page"
            className="max-w-40 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700"
            value={activeTab}
            onChange={(event) => {
              const nextTab = getAccessibleTab(event.target.value, user);
              if (nextTab) {
                setActiveTab(nextTab);
                setIsSidebarVisible(false);
              }
            }}
          >
            {PAGE_ACCESS_OPTIONS.map((page) =>
              page.key !== "uster-report" && canAccessPage(user, page.key) ? (
                <option key={page.key} value={page.key}>{page.label}</option>
              ) : null
            )}
            {user.role === "Admin" && <option value="users">Users</option>}
          </select>
          <div className="text-right hidden sm:block">
            <p className="text-sm font-bold text-gray-800">{user.full_name}</p>
            <p className="text-xs text-gray-500 capitalize">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-red-50 hover:text-red-600 transition-colors"
            title="Logout"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
          </button>
          <button
            onClick={() => handleRestartBackend(false)}
            disabled={restarting}
            className={`p-2 rounded-full border border-red-100 transition-all duration-300 ${
              restarting 
                ? "bg-gray-100 text-gray-400 cursor-not-allowed" 
                : "bg-white text-red-600 hover:bg-red-50 hover:border-red-200 hover:shadow-sm shadow-xs"
            }`}
            title="Restart Backend Service"
          >
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              width="20" 
              height="20" 
              viewBox="0 0 24 24" 
              fill="none" 
              stroke="currentColor" 
              strokeWidth="2.5" 
              strokeLinecap="round" 
              strokeLinejoin="round"
              className={restarting ? "animate-spin" : ""}
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
              <path d="M21 3v5h-5"/>
            </svg>
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside 
          className={`${
            isSidebarVisible ? "w-56" : "w-16"
          } bg-white shadow-md p-4 flex flex-col transition-all duration-300 ease-in-out z-10`}
        >
          <button
            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
            className="mb-4 p-2 self-start rounded-lg hover:bg-red-50 text-red-700 transition-colors"
            title={isSidebarVisible ? "Hide Sidebar" : "Show Sidebar"}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>

          <div className={`${isSidebarVisible ? "opacity-100" : "opacity-0 pointer-events-none"} transition-opacity duration-200 space-y-2`}>
            <button
              onClick={() => {
                setActiveTab("home");
                setIsSidebarVisible(false);
              }}
              className={`w-full text-left px-4 py-2 rounded font-semibold transition
                ${activeTab === "home" ? "bg-red-600 text-white" : "text-red-700 hover:bg-red-100"}`}
            >
              Home
            </button>
            {user.role === "Admin" && (
              <button
                onClick={() => {
                  setActiveTab("users");
                  setIsSidebarVisible(false);
                }}
                className={`w-full text-left px-4 py-2 rounded font-semibold transition
                  ${activeTab === "users" ? "bg-red-600 text-white" : "text-red-700 hover:bg-red-100"}`}
              >
                Users
              </button>
            )}
            {activeTab !== "home" && activeTab !== "users" ? PAGE_ACCESS_OPTIONS.map((page) =>
              page.key === activeTab && canAccessPage(user, page.key) ? (
                <div
                  key={page.key}
                  aria-current="page"
                  className="w-full px-4 py-2 rounded font-semibold bg-red-600 text-white"
                >
                  {page.label}
                </div>
              ) : null
            ) : null}
          </div>
        </aside>

        {/* Content Area */}
        <main className="flex-1 p-6 border-l-4 border-red-600 bg-white overflow-auto">
          {activeTab === "home" && (
            <Home
              user={user}
              onOpenCotton={() => setActiveTab("cotton")}
              onOpenComplaint={() => setActiveTab("complaint")}
              onOpenDispatch={() => setActiveTab("dispatch")}
              onOpenResults={() => setActiveTab("dispatch-results")}
              onOpenYarnRealization={() => setActiveTab("yarn-realization")}
              onOpenContainerStuffing={() => setActiveTab("container-stuffing")}
            />
          )}

          {activeTab === "yarn-realization" && canAccessPage(user, "yarn-realization") && (
            <YarnRealization user={user} />
          )}

          {activeTab === "container-stuffing" && canAccessPage(user, "container-stuffing") && (
            <ContainerStuffing user={user} />
          )}

          {activeTab === "cotton" && canAccessPage(user, "cotton") && (
            <Cotton
              user={user}
              onOpenMixing={() => setActiveTab("cotton-mixing")}
              onOpenPlanning={() => setActiveTab("cotton-planning")}
              onOpenDistribution={() => setActiveTab("cotton-distribution")}
              onOpenCottonCostCalculation={() => setActiveTab("cotton-cost-calculation")}
              onOpenIndianCottonManagement={() => setActiveTab("indian-cotton-management")}
              onOpenImportedCottonManagement={() => setActiveTab("imported-cotton-management")}
            />
          )}
          {activeTab === "cotton-mixing" && canAccessPage(user, "cotton-mixing") && (
            <CottonMixing user={user} onBack={() => setActiveTab(defaultTab)} />
          )}
          {activeTab === "cotton-cost-calculation" && canAccessPage(user, "cotton-cost-calculation") && (
            <CottonCostCalculation user={user} onBack={() => setActiveTab("cotton")} />
          )}
          {activeTab === "cotton-planning" && canAccessPage(user, "cotton-planning") && (
            <CottonPlanning user={user} onBack={() => setActiveTab(defaultTab)} />
          )}
          {activeTab === "cotton-distribution" && canAccessPage(user, "cotton-distribution") && (
            <CottonDistribution user={user} onBack={() => setActiveTab(defaultTab)} />
          )}
          {activeTab === "indian-cotton-management" && canAccessPage(user, "indian-cotton-management") && (
            <IndianCottonManagement
              onBack={() => setActiveTab("cotton")}
            />
          )}
          {activeTab === "imported-cotton-management" && canAccessPage(user, "imported-cotton-management") && (
            <ImportedCottonManagement
              user={user}
              onBack={() => setActiveTab("cotton")}
              onOpenCottonDistribution={() => setActiveTab("cotton-distribution")}
            />
          )}
          {activeTab === "complaint" && canAccessPage(user, "complaint") && <Complaint user={user} />}
          {activeTab === "dispatch" && canAccessPage(user, "dispatch") && <Dispatch user={user} />}
          {activeTab === "dispatch-results" && canAccessPage(user, "dispatch-results") && <DispatchResults user={user} />}
          {activeTab === "users" && user.role === "Admin" && <Users user={user} />}
          {!(activeTab === "users" ? user.role === "Admin" : canAccessPage(user, activeTab)) && (
            <div className="p-8 text-center text-gray-600">
              No pages have been assigned to this account. Contact an administrator.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
