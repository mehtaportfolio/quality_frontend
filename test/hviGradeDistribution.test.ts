import assert from "node:assert/strict";
import test from "node:test";
import { calculateHviGradeDistribution, findHviInvoiceColumn } from "../src/utils/hviGradeDistribution.ts";

test("finds the invoice column when an index column is present", () => {
  assert.equal(findHviInvoiceColumn(["index", "Invoice No", "Lot No", "MIC", "+B"]), 1);
});

test("classifies HVI readings from a template with a leading index column", () => {
  const headers = ["index", "Invoice No", "Lot No", "MIC", "LEN", "UNIF", "STR", "RD", "+B"];
  const result = calculateHviGradeDistribution(
    headers,
    [[0, "AUS25-064B", "PJH2117", 4.8, 30.2, 82, 32, 71.3, 8.4]],
    [
      { parameter: "MIC", grade: "M1", limit: "4.0-5.0" },
      { parameter: "+B", grade: "B1", limit: "8.0-9.0" },
    ],
    new Set(["AUS25-064B"])
  );

  assert.deepEqual(result.rows, [
    { invoice_no: "AUS25-064B", mic_grade: "M1", plus_b_grade: "B1", no_of_bales: 1 },
  ]);
});

test("uses lower-exclusive and upper-inclusive grade ranges", () => {
  const result = calculateHviGradeDistribution(
    ["Invoice No", "MIC", "+B"],
    [
      ["INV-1", 3.4, 7.0],
      ["INV-1", 3.401, 7.001],
      ["INV-1", 3.8, 8.0],
      ["INV-1", 3.801, 8.001],
    ],
    [
      { parameter: "MIC", grade: "M1", limit: "3.4-3.8" },
      { parameter: "MIC", grade: "M2", limit: "3.8-4.0" },
      { parameter: "+b", grade: "B1", limit: "7.0-8.0" },
      { parameter: "+b", grade: "B2", limit: "8.0-9.0" },
    ],
    new Set(["INV-1"])
  );

  assert.deepEqual(result.rows, [
    { invoice_no: "INV-1", mic_grade: "M1", plus_b_grade: "B1", no_of_bales: 2 },
    { invoice_no: "INV-1", mic_grade: "M2", plus_b_grade: "B2", no_of_bales: 1 },
    { invoice_no: "INV-1", mic_grade: "UNCLASSIFIED", plus_b_grade: "UNCLASSIFIED", no_of_bales: 1 },
  ]);
});

test("groups unclassified readings and reports bales without invoices", () => {
  const result = calculateHviGradeDistribution(
    ["Invoice No", "MIC", "+B"],
    [
      ["INV-1", 3.2, 7.5],
      ["", 3.6, 7.5],
    ],
    [
      { parameter: "MIC", grade: "M1", limit: "3.4-3.8" },
      { parameter: "+B", grade: "B1", limit: "7.0-8.0" },
    ],
    new Set(["INV-1"])
  );

  assert.deepEqual(result.rows, [
    { invoice_no: "INV-1", mic_grade: "UNCLASSIFIED", plus_b_grade: "B1", no_of_bales: 1 },
  ]);
  assert.equal(result.unclassifiedMicBales, 1);
  assert.equal(result.missingInvoiceBales, 1);
});

test("marks overlapping grade ranges ambiguous instead of assigning multiple grades", () => {
  const result = calculateHviGradeDistribution(
    ["Invoice No", "MIC", "+B"],
    [["INV-1", 3.75, 7.5]],
    [
      { parameter: "MIC", grade: "M1", limit: "3.0-4.0" },
      { parameter: "MIC", grade: "M2", limit: "3.5-4.5" },
      { parameter: "+B", grade: "B1", limit: "7.0-8.0" },
    ],
    new Set(["INV-1"])
  );

  assert.deepEqual(result.rows, [
    { invoice_no: "INV-1", mic_grade: "AMBIGUOUS", plus_b_grade: "B1", no_of_bales: 1 },
  ]);
  assert.equal(result.ambiguousMicBales, 1);
});
