import { describe, expect, it } from "vitest";
import { LabKitSchema, experimentTitle } from "./lab";

describe("experimentTitle", () => {
  it("keeps a short experiment as it is", () => {
    expect(experimentTitle("Verification of KCL and KVL")).toBe("Verification of KCL and KVL");
  });

  it("takes the first sentence of a long paragraph", () => {
    const t = experimentTitle("Study of CNC part programming fundamentals and write part programmes for simple components on CNC lathe and Mill and Study of RP machine. A. CNC part programming for turned components (i) Plain turning");
    expect(t.startsWith("Study of CNC part programming fundamentals")).toBe(true);
    expect(t).not.toContain("A. CNC");
  });

  it("cuts at an a) b) list marker and clips very long text", () => {
    expect(experimentTitle("Experiments to determine stresses and deflection a) trusses b) beams")).toBe("Experiments to determine stresses and deflection");
    expect(experimentTitle("x".repeat(300)).length).toBeLessThanOrEqual(80);
  });
});

describe("LabKitSchema", () => {
  const ok = { aim: "Verify Kirchhoff's laws in a resistive circuit.", whatStudentsLearn: ["Apply KCL", "Apply KVL"], requirements: ["Breadboard", "Multimeter"], theory: "The algebraic sum of currents at a node is zero, and the sum of voltage drops around a loop is zero.", procedure: ["Build the circuit.", "Measure each branch current.", "Measure each voltage drop."], record: ["Branch currents"], expected: "Measured values agree with the calculated ones within component tolerance.", precautions: ["Check polarity before switching on"], commonMistakes: ["Reversing probe polarity", "Reading the wrong range"], viva: [{ q: "State KCL in words.", a: "Current in equals current out." }, { q: "State KVL in words.", a: "Voltages around a loop sum to zero." }, { q: "Why do readings differ slightly?", a: "Tolerance and meter loading." }, { q: "What is a node?", a: "A junction of branches." }], extension: "Repeat with a dependent source and compare." };

  it("accepts a complete lab kit and drops a bad diagram instead of failing", () => {
    expect(LabKitSchema.safeParse(ok).success).toBe(true);
    const r = LabKitSchema.safeParse({ ...ok, visual: { type: "flow", caption: "x", steps: [{ label: "one only" }] } });
    expect(r.success && r.data.visual).toBeUndefined();
  });

  it("rejects a kit with too few viva questions", () => {
    expect(LabKitSchema.safeParse({ ...ok, viva: [{ q: "Only one question?", a: "Yes." }] }).success).toBe(false);
  });
});
