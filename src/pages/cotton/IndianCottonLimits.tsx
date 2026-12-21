import { useCallback, useEffect, useState, type FormEvent } from "react";
import { API_BASE_URL } from "../../config";

type ConditionOperator = "<" | "<=" | ">" | ">=";

interface CottonQualityLimit {
  id: string;
  parameter_name: string;
  condition_operator: ConditionOperator;
  threshold: number;
  min_limit: number | null;
  max_limit: number | null;
  is_active: boolean | null;
  created_at: string | null;
  category: string | null;
}

interface CottonQualityLimitDraft {
  parameter_name: string;
  condition_operator: ConditionOperator;
  threshold: string;
  min_limit: string;
  max_limit: string;
  is_active: boolean;
  category: string;
}

const EMPTY_DRAFT: CottonQualityLimitDraft = {
  parameter_name: "",
  condition_operator: "<",
  threshold: "",
  min_limit: "",
  max_limit: "",
  is_active: true,
  category: "",
};

export default function IndianCottonLimits({
  onClose,
  parameterOptions,
  categoryOptions,
}: {
  onClose: () => void;
  parameterOptions: string[];
  categoryOptions: string[];
}) {
  const [limits, setLimits] = useState<CottonQualityLimit[]>([]);
  const [draft, setDraft] = useState<CottonQualityLimitDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadLimits = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/quality-parameter-limits`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load quality parameter limits.");
      }
      setLimits(result.data);
    } catch (loadError) {
      console.error("Failed to load cotton quality parameter limits:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load quality parameter limits.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLimits();
  }, [loadLimits]);

  const startNewLimit = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setError("");
    setMessage("");
  };

  const startEditing = (limit: CottonQualityLimit) => {
    setEditingId(limit.id);
    setDraft({
      parameter_name: limit.parameter_name,
      condition_operator: limit.condition_operator,
      threshold: String(limit.threshold),
      min_limit: limit.min_limit === null ? "" : String(limit.min_limit),
      max_limit: limit.max_limit === null ? "" : String(limit.max_limit),
      is_active: limit.is_active !== false,
      category: limit.category || "",
    });
    setError("");
    setMessage("");
  };

  const saveLimit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const threshold = Number(draft.threshold);
    const minLimit = draft.min_limit.trim() === "" ? null : Number(draft.min_limit);
    const maxLimit = draft.max_limit.trim() === "" ? null : Number(draft.max_limit);
    if (!draft.parameter_name.trim() || draft.threshold.trim() === "" || !Number.isFinite(threshold)) {
      setError("Enter a parameter name and a valid numeric threshold.");
      return;
    }
    if (
      (minLimit !== null && !Number.isFinite(minLimit))
      || (maxLimit !== null && !Number.isFinite(maxLimit))
    ) {
      setError("Minimum and maximum limits must be valid numbers.");
      return;
    }
    if (minLimit !== null && maxLimit !== null && minLimit > maxLimit) {
      setError("Minimum limit cannot be greater than maximum limit.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        editingId
          ? `${API_BASE_URL}/api/cotton/quality-parameter-limits/${encodeURIComponent(editingId)}`
          : `${API_BASE_URL}/api/cotton/quality-parameter-limits`,
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parameter_name: draft.parameter_name.trim(),
            condition_operator: draft.condition_operator,
            threshold,
            min_limit: minLimit,
            max_limit: maxLimit,
            is_active: draft.is_active,
            category: draft.category.trim() || null,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to save quality parameter limit.");
      }

      const savedLimit = result.data as CottonQualityLimit;
      setLimits((current) => editingId
        ? current.map((limit) => limit.id === savedLimit.id ? savedLimit : limit)
        : [...current, savedLimit].sort((left, right) =>
          left.parameter_name.localeCompare(right.parameter_name),
        ));
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
      setMessage(editingId ? "Limit updated." : "Limit added.");
    } catch (saveError) {
      console.error("Failed to save cotton quality parameter limit:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to save quality parameter limit.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cotton-quality-limits-title"
        className="max-h-[94vh] w-full max-w-6xl space-y-5 overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-2xl"
      >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cotton-quality-limits-title" className="text-xl font-bold text-gray-800">
            Quality Parameter Limits
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Add or edit category-specific quality thresholds. Inactive limits are retained.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quality parameter limits"
          className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
        >
          <span aria-hidden="true" className="text-xl leading-none">×</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
          {message}
        </p>
      )}

      <form onSubmit={saveLimit} className="space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-gray-800">{editingId ? "Edit limit" : "Add a limit"}</h3>
          {!editingId && (
            <button
              type="button"
              onClick={startNewLimit}
              className="text-sm font-semibold text-red-700 hover:text-red-800"
            >
              Clear form
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium text-gray-700">
            Parameter name
            <select
              required
              value={draft.parameter_name}
              onChange={(event) => setDraft((current) => ({ ...current, parameter_name: event.target.value }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              <option value="">Select a parameter</option>
              {parameterOptions.map((parameter) => (
                <option key={parameter} value={parameter}>{parameter}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-gray-700">
            Category
            <select
              value={draft.category}
              onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              <option value="">All categories</option>
              {categoryOptions.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-gray-700">
            Condition
            <select
              value={draft.condition_operator}
              onChange={(event) => setDraft((current) => ({
                ...current,
                condition_operator: event.target.value as ConditionOperator,
              }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              {(["<", "<=", ">", ">="] as const).map((operator) => (
                <option key={operator} value={operator}>{operator}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-gray-700">
            Threshold
            <input
              required
              type="number"
              step="any"
              value={draft.threshold}
              onChange={(event) => setDraft((current) => ({ ...current, threshold: event.target.value }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            />
          </label>
          <label className="text-sm font-medium text-gray-700">
            Min limit
            <input
              type="number"
              step="any"
              value={draft.min_limit}
              onChange={(event) => setDraft((current) => ({ ...current, min_limit: event.target.value }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            />
          </label>
          <label className="text-sm font-medium text-gray-700">
            Max limit
            <input
              type="number"
              step="any"
              value={draft.max_limit}
              onChange={(event) => setDraft((current) => ({ ...current, max_limit: event.target.value }))}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(event) => setDraft((current) => ({ ...current, is_active: event.target.checked }))}
              className="rounded border-gray-300 text-red-700 focus:ring-red-600"
            />
            Active
          </label>
          <div className="flex gap-2">
            {editingId && (
              <button
                type="button"
                onClick={startNewLimit}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-white disabled:opacity-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving..." : editingId ? "Save changes" : "Add limit"}
            </button>
          </div>
        </div>
      </form>

      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Parameter</th>
              <th scope="col" className="px-4 py-3 font-semibold">Category</th>
              <th scope="col" className="px-4 py-3 font-semibold">Condition</th>
              <th scope="col" className="px-4 py-3 font-semibold">Threshold</th>
              <th scope="col" className="px-4 py-3 font-semibold">Min limit</th>
              <th scope="col" className="px-4 py-3 font-semibold">Max limit</th>
              <th scope="col" className="px-4 py-3 font-semibold">Status</th>
              <th scope="col" className="px-4 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {limits.map((limit) => (
              <tr key={limit.id} className="text-gray-700">
                <td className="whitespace-nowrap px-4 py-3 font-medium">{limit.parameter_name}</td>
                <td className="whitespace-nowrap px-4 py-3">{limit.category || "All categories"}</td>
                <td className="whitespace-nowrap px-4 py-3">{limit.condition_operator}</td>
                <td className="whitespace-nowrap px-4 py-3">{limit.threshold}</td>
                <td className="whitespace-nowrap px-4 py-3">{limit.min_limit ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3">{limit.max_limit ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span className={limit.is_active === false
                    ? "rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600"
                    : "rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-700"}
                  >
                    {limit.is_active === false ? "Inactive" : "Active"}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <button
                    type="button"
                    onClick={() => startEditing(limit)}
                    className="font-semibold text-blue-700 hover:text-blue-800"
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
            {!loading && !error && limits.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
                  No quality parameter limits have been created.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {loading && <p className="px-4 py-8 text-center text-sm text-gray-500">Loading limits...</p>}
      </div>
      </section>
    </div>
  );
}
