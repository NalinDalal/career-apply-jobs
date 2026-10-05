import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { parseEvaluationResponse } from "../lib/ai";

const fixture = (name: string): string =>
  readFileSync(resolve(import.meta.dir, "fixtures/ai", name), "utf-8");

describe("AI response contract (fixtures)", () => {
  test("valid evaluation parses", () => {
    const parsed = parseEvaluationResponse(fixture("valid-evaluation.json"));
    expect(parsed).not.toBeNull();
    expect(parsed!.overall).toBe(4.2);
    expect(parsed!.whyMatch).toHaveLength(2);
  });

  test("missing overall score is rejected", () => {
    expect(parseEvaluationResponse(fixture("missing-score.json"))).toBeNull();
  });

  test("malformed JSON is rejected", () => {
    expect(parseEvaluationResponse(fixture("malformed-json.json"))).toBeNull();
  });

  test("out-of-range score is rejected, not clamped", () => {
    // overall: 9 must not become a strong match through clamping.
    expect(parseEvaluationResponse(fixture("score-out-of-range.json"))).toBeNull();
  });

  test("missing dimension is rejected", () => {
    expect(parseEvaluationResponse(fixture("missing-dimension.json"))).toBeNull();
  });

  test("extra fields are tolerated", () => {
    const parsed = parseEvaluationResponse(fixture("extra-fields.json"));
    expect(parsed).not.toBeNull();
    expect(parsed!.overall).toBe(4.2);
  });

  test("no JSON at all is rejected", () => {
    expect(parseEvaluationResponse("not json at all")).toBeNull();
  });
});
