import { expect, test } from "vitest";
import { profileSchema } from "@/lib/validation";
test("age messages", () => {
  const base = { fullName: "A B", mobile: "+60 12-345 6789", country: "MY", mainConcerns: ["pores"] };
  const msg = (age: unknown) => { const r = profileSchema.safeParse({ ...base, age }); return r.success ? `ok:${r.data.age}` : r.error.issues[0].message; };
  expect(msg("")).toBe("Enter your age in years");
  expect(msg(undefined)).toBe("Enter your age in years");
  expect(msg("17")).toMatch(/18 and over/);
  expect(msg("34")).toBe("ok:34");
  expect(msg("34.5")).toBe("Enter your age in whole years");
});
