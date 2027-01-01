import { useState, type FormEvent } from "react";
import type { Role } from "../../hooks/useRolePermissions";

const COTTON_VARIETIES = ["Mech-1", "S-6", "Aus", "Brazil", "Org", "BCI", "Other"];

interface CottonCostRow {
  id: number;
  variety: string;
  isCustomVariety: boolean;
  price: string;
  consumptionPercent: string;
}

function createRow(id: number): CottonCostRow {
  return {
    id,
    variety: COTTON_VARIETIES[0],
    isCustomVariety: false,
    price: "",
    consumptionPercent: "",
  };
}

export default function CottonCostCalculation({
  onBack,
  user,
}: {
  onBack: () => void;
  user: { role: Role };
}) {
  const [totalMixQty, setTotalMixQty] = useState("1000");
  const [commonRecovery, setCommonRecovery] = useState("");
  const [rows, setRows] = useState<CottonCostRow[]>([createRow(1)]);
  const [error, setError] = useState("");
  const [averageCost, setAverageCost] = useState<number | null>(null);
  const [showFormula, setShowFormula] = useState(false);

  const clearCalculation = () => {
    setError("");
    setAverageCost(null);
  };

  const addRow = () => {
    setRows((currentRows) => {
      const nextId = currentRows.reduce((maxId, row) => Math.max(maxId, row.id), 0) + 1;
      return [...currentRows, createRow(nextId)];
    });
    clearCalculation();
  };

  const updateRow = (
    id: number,
    field: "variety" | "price" | "consumptionPercent",
    value: string,
  ) => {
    setRows((currentRows) =>
      currentRows.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
    clearCalculation();
  };

  const calculateAverage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearCalculation();

    const quantity = Number(totalMixQty);
    if (totalMixQty.trim() === "" || !Number.isFinite(quantity) || quantity <= 0) {
      setError("Enter a valid total mixing quantity greater than zero.");
      return;
    }
    const blendRecovery = Number(commonRecovery);
    if (commonRecovery.trim() === "" || !Number.isFinite(blendRecovery) || blendRecovery <= 0) {
      setError("Enter a valid common yarn recovery percentage greater than zero.");
      return;
    }
    if (rows.length === 0) {
      setError("Add at least one cotton variety.");
      return;
    }

    let totalPercent = 0;
    let totalCost = 0;
    let totalConsumptionKg = 0;

    for (const [index, row] of rows.entries()) {
      const price = Number(row.price);
      const percent = Number(row.consumptionPercent);
      const rowNumber = index + 1;

      if (
        row.variety.trim() === "" ||
        row.price.trim() === "" || !Number.isFinite(price) || price < 0 ||
        row.consumptionPercent.trim() === "" || !Number.isFinite(percent) || percent < 0
      ) {
        setError(`Enter a valid variety, price, and consumption percentage for row ${rowNumber}.`);
        return;
      }

      totalPercent += percent;
      const consumptionKg = (percent / 100) * quantity;
      totalCost += consumptionKg * price;
      totalConsumptionKg += consumptionKg;
    }

    if (Math.abs(totalPercent - 100) > 0.01) {
      setError(`Total consumption must be 100%. Current total: ${totalPercent.toFixed(2)}%.`);
      return;
    }

    const totalYarn = (totalConsumptionKg * blendRecovery) / 100;
    setAverageCost(totalCost / totalYarn);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-red-700">Cotton Cost Calculation</h2>
          <p className="mt-1 text-sm text-gray-600">
            Calculate average mixing cost per kilogram of yarn using cotton consumption and common blend recovery.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-gray-300 px-4 py-2 font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          ← Back to Cotton
        </button>
      </div>

      <form onSubmit={calculateAverage} className="space-y-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-gray-700">
                Total Mixing Quantity (kg)
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={totalMixQty}
                onChange={(event) => {
                  setTotalMixQty(event.target.value);
                  clearCalculation();
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-gray-700">
                Common Yarn Recovery (%) for Blend
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={commonRecovery}
                onChange={(event) => {
                  setCommonRecovery(event.target.value);
                  clearCalculation();
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </label>
          </div>
          {user.role === "Admin" && (
            <button
              type="button"
              onClick={() => setShowFormula(true)}
              className="ml-auto rounded-lg border border-red-200 px-4 py-2 font-semibold text-red-700 transition hover:bg-red-50"
            >
              Formula
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-gray-100 text-gray-700">
                <th className="border border-gray-200 px-3 py-3 text-center">#</th>
                <th className="border border-gray-200 px-3 py-3">Cotton Variety</th>
                <th className="border border-gray-200 px-3 py-3">Cotton Price (₹/kg)</th>
                <th className="border border-gray-200 px-3 py-3">Consumption (%)</th>
                <th className="border border-gray-200 px-3 py-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id} className="text-gray-700">
                  <td className="border border-gray-200 px-3 py-2 text-center">{index + 1}</td>
                  <td className="border border-gray-200 px-3 py-2">
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRows((currentRows) =>
                            currentRows.map((item) => item.id === row.id
                              ? {
                                  ...item,
                                  isCustomVariety: !item.isCustomVariety,
                                  variety: item.isCustomVariety ? COTTON_VARIETIES[0] : "",
                                }
                              : item),
                          );
                          clearCalculation();
                        }}
                        className="text-xs font-semibold text-red-700 hover:text-red-900"
                      >
                        {row.isCustomVariety ? "Choose existing" : "+ Add new"}
                      </button>
                      {row.isCustomVariety ? (
                        <input
                          aria-label={`New cotton variety for row ${index + 1}`}
                          type="text"
                          value={row.variety}
                          onChange={(event) => updateRow(row.id, "variety", event.target.value)}
                          placeholder="Enter variety"
                          className="w-full rounded-md border border-gray-300 px-2 py-2 outline-none focus:border-red-500"
                        />
                      ) : (
                        <select
                          aria-label={`Cotton variety for row ${index + 1}`}
                          value={row.variety}
                          onChange={(event) => updateRow(row.id, "variety", event.target.value)}
                          className="w-full rounded-md border border-gray-300 bg-white px-2 py-2 outline-none focus:border-red-500"
                        >
                          {COTTON_VARIETIES.map((variety) => (
                            <option key={variety} value={variety}>{variety}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </td>
                  <td className="border border-gray-200 px-3 py-2">
                    <input
                      aria-label={`Cotton price for row ${index + 1}`}
                      type="number"
                      min="0"
                      step="any"
                      value={row.price}
                      onChange={(event) => updateRow(row.id, "price", event.target.value)}
                      className="w-full rounded-md border border-gray-300 px-2 py-2 outline-none focus:border-red-500"
                    />
                  </td>
                  <td className="border border-gray-200 px-3 py-2">
                    <input
                      aria-label={`Consumption percentage for row ${index + 1}`}
                      type="number"
                      min="0"
                      step="any"
                      value={row.consumptionPercent}
                      onChange={(event) => updateRow(row.id, "consumptionPercent", event.target.value)}
                      className="w-full rounded-md border border-gray-300 px-2 py-2 outline-none focus:border-red-500"
                    />
                  </td>
                  <td className="border border-gray-200 px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setRows((currentRows) => currentRows.filter((item) => item.id !== row.id));
                        clearCalculation();
                      }}
                      className="rounded-md px-3 py-2 font-medium text-red-700 transition hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={addRow}
            className="rounded-lg border border-red-200 px-4 py-2 font-semibold text-red-700 transition hover:bg-red-50"
          >
            Add Variety
          </button>
          <button
            type="submit"
            className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white transition hover:bg-red-800 focus:outline-none focus:ring-2 focus:ring-red-300"
          >
            Calculate Average Mixing Cost
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        {averageCost !== null && (
          <div role="status" aria-live="polite" className="rounded-lg border border-green-200 bg-green-50 px-4 py-4">
            <p className="text-sm font-semibold text-gray-700">Average Mixing Cost per kg of Yarn</p>
            <p className="mt-1 text-2xl font-bold text-green-800">₹{averageCost.toFixed(2)}</p>
          </div>
        )}
      </form>

      {showFormula && user.role === "Admin" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cotton-cost-formula-title"
            className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="cotton-cost-formula-title" className="text-xl font-bold text-red-700">
                Cotton Cost Calculation Formula
              </h3>
              <button
                type="button"
                onClick={() => setShowFormula(false)}
                aria-label="Close formula"
                className="rounded-lg px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              >
                ×
              </button>
            </div>
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-6 text-gray-700">
              <li>Consumption quantity (kg) = Total mixing quantity (kg) × Consumption (%) ÷ 100.</li>
              <li>Variety cost (₹) = Consumption quantity (kg) × Cotton price (₹/kg).</li>
              <li>Total cost (₹) = The sum of variety costs for all varieties.</li>
              <li>Total yarn produced (kg) = Total consumption quantity (kg) × Common yarn recovery (%) ÷ 100.</li>
              <li>Average mixing cost (₹/kg yarn) = Total cost (₹) ÷ Total yarn produced (kg).</li>
            </ol>
            <p className="mt-4 rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
              The total consumption percentage across all varieties must equal 100%.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
