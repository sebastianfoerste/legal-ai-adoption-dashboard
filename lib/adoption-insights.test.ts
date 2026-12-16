import { describe, expect, it } from "vitest";

import {
  answerAdoptionInsightsQuestion,
  buildAdoptionInsightsReport,
  adoptionInsightsSnapshot,
  recommendCapabilities,
} from "./adoption-insights";
import { adoptionCockpitReport } from "./adoption-cockpit";
import { GET as downloadReport } from "../app/insights/report/route";

describe("adoption insights", () => {
  it("answers supported questions with evidence and review controls", () => {
    const report = adoptionCockpitReport();
    const answer = answerAdoptionInsightsQuestion(report, "What is the verified output rate?");
    expect(answer.status).toBe("answered");
    expect(answer.evidence.some((item) => item.metric === "Verification rate")).toBe(true);
    expect(answer.reviewRequired).toBe(true);
    expect(answer.externalActionAllowed).toBe(false);
  });

  it("declines unsupported questions without inventing evidence", () => {
    const answer = answerAdoptionInsightsQuestion(adoptionCockpitReport(), "Forecast next year's legal budget");
    expect(answer.status).toBe("unsupported_question");
    expect(answer.evidence).toEqual([]);
  });

  it("prioritizes review-gated capability recommendations", () => {
    const recommendations = recommendCapabilities(adoptionCockpitReport());
    expect(recommendations.length).toBeGreaterThan(0);
    expect(recommendations.map((item) => item.rank)).toEqual(recommendations.map((_, index) => index + 1));
    expect(recommendations.every((item) => item.gate.includes("approval"))).toBe(true);
  });

  it("generates a filterable leadership report with blocked external action", () => {
    const report = adoptionCockpitReport();
    const practiceGroup = report.practiceGroupUsage[0].practiceGroup;
    const output = buildAdoptionInsightsReport(report, { practiceGroups: [practiceGroup] });
    expect(output.filters.practiceGroups).toEqual([practiceGroup]);
    expect(output.markdown).toContain("# Synthetic Legal AI Adoption Insights Report");
    expect(output.generatedFormat).toBe("markdown");
    expect(output.reviewedConversionTargets).toEqual(["pdf", "pptx"]);
    expect(output.externalActionAllowed).toBe(false);
  });

  it("builds the complete adoption insights snapshot", () => {
    const snapshot = adoptionInsightsSnapshot();
    expect(snapshot.answer.evidence.length).toBeGreaterThan(0);
    expect(snapshot.recommendations.length).toBeGreaterThan(0);
    expect(snapshot.leadershipReport.sections).toHaveLength(5);
    expect(snapshot.leadershipReport.sections[4].evidence).toHaveLength(5);
    expect(snapshot.leadershipReport.markdown).toContain(
      "Brightmoor & Associates LLP: Adjust (1 of 6 criteria met, 2 unknown).",
    );
  });

  it("serves the generated Markdown report as a reviewable download", async () => {
    const response = await downloadReport(new Request("http://localhost/insights/report"));
    expect(response.headers.get("content-type")).toContain("text/markdown");
    expect(response.headers.get("content-disposition")).toContain("synthetic-legal-ai-adoption-insights-report.md");
    expect(await response.text()).toContain("# Synthetic Legal AI Adoption Insights Report");
  });
});

describe("verification rate in the insights", () => {
  it("reads as a whole percentage, not a raw fraction with a % sign", () => {
    const report = adoptionCockpitReport();
    const answer = answerAdoptionInsightsQuestion(report, "What is the verification rate?");
    expect(JSON.stringify(answer)).not.toMatch(/0\.\d{3,}%/);
    expect(JSON.stringify(buildAdoptionInsightsReport(report))).not.toMatch(/0\.\d{3,}%/);
    expect(answer.answer).toMatch(/verification rate is \d{1,3}%/);
  });
});
