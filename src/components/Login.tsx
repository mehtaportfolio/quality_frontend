import React, { useState } from "react";
import { supabase } from "../supabaseClient";
import type { PageKey, Role } from "../hooks/useRolePermissions";

interface AuthenticatedUser {
  id: string;
  full_name: string;
  role: Role;
  page_permissions: PageKey[];
}

interface LoginProps {
  onLoginSuccess: (user: AuthenticatedUser) => void;
}

const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  const [role, setRole] = useState<Role>("Manager");
  const [secretPassword, setSecretPassword] = useState("");
  const [showSecretModal, setShowSecretModal] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const openPasswordModal = (loginRole: Role) => {
    setRole(loginRole);
    setError("");
    setSecretPassword("");
    setShowSecretModal(true);
  };

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    openPasswordModal("Manager");
  };

  const handleFinalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // 1. Check credentials
      const { data, error: fetchError } = await supabase
        .from("login_details")
        .select("*")
        .eq("role", role)
        .eq("secret_password", secretPassword)
        .single();

      if (fetchError || !data) {
        setError("Invalid login details. Please check your role and password.");
        setSecretPassword("");
        return;
      }

      const { error: updateError } = await supabase
        .from("login_details")
        .update({ last_login: new Date().toISOString() })
        .eq("id", data.id);
      if (updateError) throw updateError;

      onLoginSuccess({
        id: data.id,
        full_name: data.full_name,
        role: data.role,
        page_permissions: data.page_permissions ?? [],
      });
    } catch (err) {
      setError("An error occurred during login. Please try again.");
      console.error("Login error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative isolate flex items-center justify-center min-h-screen bg-gray-100 overflow-hidden">
      <button
        type="button"
        aria-label="Admin login"
        title="Admin login"
        onClick={() => openPasswordModal("Admin")}
        className="absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-red-200 bg-white font-bold text-red-700 shadow-sm transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500"
      >
        A
      </button>
      <div
        aria-hidden="true"
        className="absolute top-10 left-1/2 -translate-x-1/2 pointer-events-none select-none"
      >
        <span className="whitespace-nowrap text-5xl sm:text-7xl font-black tracking-widest text-red-800 opacity-[0.07]">
          Quality
        </span>
      </div>
      <div className="relative z-10 w-full max-w-md p-8 space-y-6 bg-white rounded-xl shadow-lg border border-red-100">
        <div className="relative z-10 text-center">
          <h2 className="text-3xl font-bold text-red-700">Quality Dashboard Login</h2>
          <p className="mt-2 text-gray-600">Please enter your details to access the dashboard</p>
        </div>

        {error && (
          <div className="relative z-10 p-3 text-sm text-red-700 bg-red-100 rounded-lg border border-red-200">
            {error}
          </div>
        )}

        <form className="relative z-10 space-y-4" onSubmit={handleInitialSubmit}>
          <div>
            <label className="block text-sm font-medium text-gray-700">Login as</label>
            <div className="w-full px-4 py-2 mt-1 border rounded-lg bg-gray-50 text-gray-700">
              User
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 mt-4 font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 transition duration-200"
          >
            Login
          </button>
        </form>

        {/* Secret Password Modal */}
        {showSecretModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-sm p-6 bg-white rounded-xl shadow-2xl border-t-4 border-red-600">
              <h3 className="text-xl font-bold text-gray-800 mb-4">
                {role === "Admin" ? "Admin Login" : "User Login"}
              </h3>
              <p className="text-sm text-gray-600 mb-4">Please enter your secret password to proceed.</p>
              {error && (
                <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>
              )}
              
              <form onSubmit={handleFinalLogin}>
                <input
                  type="password"
                  required
                  autoFocus
                  placeholder="Enter Secret Password"
                  className="w-full px-4 py-2 border rounded-lg focus:ring-red-500 focus:border-red-500 outline-none mb-4"
                  value={secretPassword}
                  onChange={(e) => setSecretPassword(e.target.value)}
                />
                
                <div className="flex space-x-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSecretModal(false);
                      setSecretPassword("");
                      setError("");
                    }}
                    className="flex-1 py-2 font-semibold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2 font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition disabled:opacity-50"
                  >
                    {loading ? "Verifying..." : "Verify & Login"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Login;
