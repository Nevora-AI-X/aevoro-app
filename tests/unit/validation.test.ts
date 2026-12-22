import { describe, expect, it, test } from "vitest";
import { profileSchema, safeNext } from "@/lib/validation";
test("age messages", () => {
  const base = { fullName: "A B", mobile: "+60 12-345 6789", country: "MY", mainConcerns: ["pores"] };
  const msg = (age: unknown) => { const r = profileSchema.safeParse({ ...base, age }); return r.success ? `ok:${r.data.age}` : r.error.issues[0].message; };
  expect(msg("")).toBe("Enter your age in years");
  expect(msg(undefined)).toBe("Enter your age in years");
  expect(msg("17")).toMatch(/18 and over/);
  expect(msg("34")).toBe("ok:34");
  expect(msg("34.5")).toBe("Enter your age in whole years");
});

describe('safeNext', () => {
  it('keeps addresses inside this site', () => {
    for (const ok of ['/portal', '/admin/clinics/1?tab=a#b', '/portal/assessments/1?next=https://x.com']) expect(safeNext(ok)).toBe(ok)
  })
  it('refuses anything a browser would open on another site', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', '/\\/evil.com', '/\t/evil.com', '/\n/evil.com', '/.//evil.com', 'javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/portal')
    }
  })
})
