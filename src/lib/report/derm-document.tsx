import "server-only";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { formatDate } from "@/lib/format";
import type { Concern, FactorStatus, Interpretation } from "@/lib/interpret/engine";
import { REFERENCE_BY_KEY } from "@/lib/knowledge/references";
import type { DaySlot } from "@/lib/knowledge/types";
import type { Plan } from "@/lib/plan/build";
import type { RoutineSlot } from "@/lib/plan/catalogue";
import { C, registerFonts, s, Wordmark } from "./document";

// DERM IQ "Your skin & lifestyle insights" report, in two modes:
// - client: plain words, no grades, no references, no therapist-only content;
// - therapist: adds region grades, the P1/P2/P3 matrix, consultation questions, standard checks,
//   things to consider and the references behind every block.
// Every section is a PDF bookmark, so readers can fold and unfold the outline beside the pages.
// While any wording is a draft, each page carries DRAFT and the cover says it is not approved.

export const DERM_TEMPLATE_VERSION = "aevoro-derm-1";

export type DermMode = "client" | "therapist";

export type DermReportInput = {
  mode: DermMode;
  meta: { fullName: string; age: number; customerCode: string; reportNumber: string; assessedAt: string; isDemo: boolean };
  interpretation: Interpretation;
  plan: Plan;
  /** The Top 5 a professional saved; when null the suggested Top 5 is shown as "not yet reviewed". */
  savedTop5: { items: string[]; savedAt: string } | null;
};

const SLOT: Record<DaySlot, string> = {
  morning: "Morning",
  day: "During the day",
  makeup: "Make-up",
  sun: "Sun",
  evening: "Evening",
  maintenance: "Keeping it up",
};
const ROUTINE_SLOT: Record<RoutineSlot, string> = { morning: "Morning", day: "During the day", evening: "Evening" };
const FACTOR_TAG: Record<FactorStatus, string> = {
  client_confirmed: "You told us",
  to_check: "Commonly linked, worth checking",
  client_ruled_out: "Ruled out by your answers",
};
/** A PDF outline entry (React-pdf supports bookmarks on any node; its types list them on Page only). */
const bm = (title: string, expanded = false) => ({ bookmark: { title, expanded } }) as object;

const PRIORITY_WORD = { P1: "Main focus", P2: "Also worth care", P3: "Keep an eye on" } as const;

function H({ children, bookmark }: { children: string; bookmark?: boolean }) {
  return (
    <Text style={s.h2} {...(bookmark ? bm(children) : {})} minPresenceAhead={60}>
      {children}
    </Text>
  );
}

function Sub({ children }: { children: string }) {
  return (
    <Text style={{ fontWeight: 600, marginTop: 8, marginBottom: 2 }} minPresenceAhead={30}>
      {children}
    </Text>
  );
}

function Bullets({ items, empty = "Nothing specific." }: { items: ReactNode[]; empty?: string }) {
  if (!items.length) return <Text style={s.muted}>{empty}</Text>;
  return (
    <View>
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: "row", marginBottom: 2 }} wrap={false}>
          <Text style={{ width: 10, color: C.action }}>•</Text>
          <Text style={{ flex: 1 }}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Refs({ keys, mode }: { keys: string[]; mode: DermMode }) {
  if (mode !== "therapist" || !keys.length) return null;
  return <Text style={[s.muted, { fontSize: 7 }]}>{` [${keys.join(", ")}]`}</Text>;
}

function Badge({ priority }: { priority: Concern["priority"] }) {
  const bg = priority === "P1" ? C.action : priority === "P2" ? C.electric : C.muted;
  return (
    <Text style={{ fontFamily: "IBM Plex Mono", fontSize: 7, color: "#FFFFFF", backgroundColor: bg, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3 }}>
      {priority}
    </Text>
  );
}

function ConcernBlock({ c, mode, letter }: { c: Concern; mode: DermMode; letter: string }) {
  const block = (b: { text: string; refs: string[] }, i: number) => (
    <Text key={i}>
      {b.text}
      <Refs keys={b.refs} mode={mode} />
    </Text>
  );
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }} minPresenceAhead={160}>
        <Badge priority={c.priority} />
        <Text
          style={{ fontFamily: "Space Grotesk", fontSize: 13 }}
          {...bm(`${letter}. ${c.title}`)}
        >{`${letter}. ${c.title}`}</Text>
        <Text style={[s.muted, { fontSize: 8 }]}>{PRIORITY_WORD[c.priority]}</Text>
      </View>
      {mode === "therapist" && <Text style={[s.muted, { fontSize: 8 }]}>{`Why ${c.priority}: ${c.priorityReasons.join("; ")}`}</Text>}

      <Sub>What the scan saw</Sub>
      <Text>{c.observation.summary}</Text>
      <Text style={s.muted}>
        {`Spread: ${c.observation.distribution}. Confidence: ${c.observation.confidence}.${c.observation.confidenceNote ? ` ${c.observation.confidenceNote}` : ""}`}
      </Text>
      {mode === "therapist" && (
        <View style={{ marginTop: 4, borderTopWidth: 1, borderColor: C.line }}>
          {c.observation.regions.map((r) => (
            <View key={r.area} style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: C.line, paddingVertical: 2 }} wrap={false}>
              <Text style={{ width: "26%" }}>{r.label}</Text>
              <Text style={[s.mono, { width: "12%" }]}>{`${r.grade}/4`}</Text>
              <Text style={{ width: "16%" }}>{r.spread}</Text>
              <Text style={{ width: "32%" }}>{r.features.join(", ").replaceAll("_", " ") || "-"}</Text>
              <Text style={{ width: "14%" }}>{r.confidence}</Text>
            </View>
          ))}
        </View>
      )}

      <Sub>What this may mean (general skin science)</Sub>
      {c.science.length ? c.science.map(block) : <Text style={s.muted}>Nothing specific.</Text>}

      <Sub>How it may affect your day</Sub>
      <Bullets items={c.impact.map((b, i) => <Text key={i}>{`${SLOT[b.slot]}: ${b.text}`}<Refs keys={b.refs} mode={mode} /></Text>)} />

      <Sub>What may be playing a part</Sub>
      <Bullets
        items={c.factors.map((f, i) => (
          <Text key={i}>
            <Text style={{ color: f.status === "client_confirmed" ? C.action : C.muted }}>{`${FACTOR_TAG[f.status]}: `}</Text>
            {f.text}
            <Refs keys={f.refs} mode={mode} />
          </Text>
        ))}
        empty="Nothing to point to from this photo."
      />

      <Sub>Questions for your consultation</Sub>
      <Bullets items={c.questions.map((q) => q.text)} />

      <Sub>Care focus</Sub>
      {c.care.length ? c.care.map(block) : <Text style={s.muted}>Nothing specific.</Text>}

      {mode === "therapist" && (
        <View style={{ marginTop: 6, padding: 8, backgroundColor: C.surface, borderRadius: 6 }} wrap={false}>
          <Text style={[s.eyebrow, { marginBottom: 2 }]}>Therapist only</Text>
          {[
            ["To consider", c.staff.considerations],
            ["Safety", c.staff.safety],
            ["Possibilities to rule out (not a diagnosis)", c.staff.possibilities],
            ["When to refer", c.staff.referral],
          ].map(([label, list]) =>
            (list as typeof c.care).length ? (
              <View key={label as string} style={{ marginBottom: 3 }}>
                <Text style={{ fontWeight: 600 }}>{label as string}</Text>
                {(list as typeof c.care).map(block)}
              </View>
            ) : null,
          )}
        </View>
      )}
    </View>
  );
}

export function DermDocument({ mode, meta, interpretation: r, plan, savedTop5 }: DermReportInput) {
  registerFonts();
  const draft = r.draft || plan.status === "draft";
  const therapist = mode === "therapist";
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const top5 = savedTop5?.items ?? plan.top5.map((a) => a.text);
  const usedRefs = [
    ...new Set([
      ...r.concerns.flatMap((c) => [...c.science, ...c.impact, ...c.factors, ...c.questions, ...c.care, ...c.staff.considerations, ...c.staff.safety, ...c.staff.possibilities, ...c.staff.referral].flatMap((b) => b.refs)),
      ...Object.values(plan.routine).flat().flatMap((x) => x.refs),
      ...plan.lifestyle.forYou.flatMap((t) => t.refs),
    ]),
  ];

  const chrome = (
    <>
      {(draft || meta.isDemo) && (
        <Text style={s.watermark} fixed>
          {draft ? "DRAFT" : "DEMO DATA"}
        </Text>
      )}
      <View style={s.header} fixed>
        <Wordmark height={7} />
        <Text style={s.headerText}>{therapist ? "Therapist consultation sheet" : "Your skin & lifestyle insights"}</Text>
      </View>
      <View style={s.footerRule} fixed />
      <Text style={s.footerText} fixed>
        AI observations of visible appearance in one photo, explained with reviewed AEVORO content. Not a medical diagnosis and not a
        prescription.
      </Text>
      <Text style={s.pageNumber} render={({ pageNumber, totalPages }) => `${meta.reportNumber} · ${pageNumber}/${totalPages}`} fixed />
    </>
  );

  return (
    <Document
      title={`AEVORO ${therapist ? "therapist sheet" : "skin & lifestyle insights"} ${meta.reportNumber}`}
      author="AEVORO"
      creator="AEVORO DERM IQ"
      producer="AEVORO"
      language="en-MY"
      pageMode="useOutlines"
    >
      <Page size="A4" style={s.page}>
        {chrome}
        <View style={s.body}>
          <Text style={s.eyebrow}>{therapist ? "Therapist mode" : "VYRA skin intelligence"}</Text>
          <Text style={[s.h1, { fontSize: 24 }]} {...bm(therapist ? "Therapist consultation sheet" : "Your skin & lifestyle insights", true)}>
            {therapist ? "Therapist consultation sheet" : "Your skin & lifestyle insights"}
          </Text>
          <Text style={[s.muted, { marginTop: 6 }]}>
            {`${meta.fullName} · ${meta.customerCode} · age ${meta.age} at the scan · ${meta.reportNumber} · ${formatDate(meta.assessedAt)}`}
          </Text>
          {draft && (
            <View style={{ marginTop: 10, padding: 8, backgroundColor: C.demoBg, borderRadius: 6 }}>
              <Text style={{ color: C.demo }}>
                DRAFT CONTENT. The wording in this document has not yet been approved by a named skin professional. For internal review only:
                do not give it to a client.
              </Text>
            </View>
          )}
          {meta.isDemo && <Text style={{ color: C.demo, marginTop: 6 }}>DEMO DATA: these observations come from the test engine, not from a real analysis.</Text>}

          {r.medicalCheck.length > 0 && (
            <View style={{ marginTop: 14, padding: 10, borderWidth: 1, borderColor: C.demo, borderRadius: 6 }} wrap={false}>
              <Text style={{ fontWeight: 600, color: C.demo }} {...bm("Please see a doctor")}>
                Please see a doctor
              </Text>
              <Bullets items={r.medicalCheck.map((m) => `${m.label}: ${m.reason}`)} />
              <Text style={s.muted}>Until a doctor has looked, please do not start new active products or treatments on this area.</Text>
            </View>
          )}

          <View style={{ marginTop: 18 }}>
            <H bookmark>1. Summary of your face</H>
            <Sub>Most noticeable</Sub>
            <Bullets items={r.summary.mostNoticeable} empty="Nothing stands out in this photo." />
            <Sub>Looking healthy</Sub>
            <Bullets items={r.summary.healthyLooking} />
            {r.summary.sideNote && <Text style={[s.muted, { marginTop: 4 }]}>{r.summary.sideNote}</Text>}
            {r.summary.relationships.length > 0 && (
              <>
                <Sub>How your concerns connect</Sub>
                <Bullets items={r.summary.relationships} />
              </>
            )}
            {therapist && (
              <>
                <Sub>Region overview</Sub>
                {r.overview.map((o) => (
                  <Text key={o.area}>{`${o.label}: ${o.notable.join(", ") || "nothing notable"}${o.unclear.length ? `; unclear: ${o.unclear.join(", ")}` : ""}${o.visibility !== "full" ? ` (${o.visibility} view)` : ""}`}</Text>
                ))}
                <Sub>Priority matrix</Sub>
                {(["P1", "P2", "P3"] as const).map((p) => (
                  <Text key={p}>{`${p} ${PRIORITY_WORD[p]}: ${r.concerns.filter((c) => c.priority === p).map((c) => c.title).join(", ") || "none"}`}</Text>
                ))}
              </>
            )}
          </View>
        </View>
      </Page>

      <Page size="A4" style={s.page}>
        {chrome}
        <View style={s.body}>
          {/* The concerns sit inside this section's outline entry, so readers can fold them. */}
          <View {...bm("2. Your skin concerns", true)}>
            <H>2. Your skin concerns</H>
            {r.concerns.length ? (
              r.concerns.map((c, i) => <ConcernBlock key={c.module} c={c} mode={mode} letter={letters[i]} />)
            ) : (
              <Text style={s.muted}>No concern stood out clearly in this photo.</Text>
            )}
          </View>

          <View break>
            <H bookmark>3. Your day</H>
            {(Object.keys(SLOT) as DaySlot[]).map((slot) =>
              r.daily[slot].length ? (
                <View key={slot}>
                  <Sub>{SLOT[slot]}</Sub>
                  <Bullets items={r.daily[slot].map((b) => b.text)} />
                </View>
              ) : null,
            )}
          </View>

          <View style={{ marginTop: 14 }}>
            <H bookmark>4. Your routine</H>
            {plan.notes.map((n) => (
              <Text key={n} style={{ color: C.demo, marginBottom: 3 }}>
                {n}
              </Text>
            ))}
            {(Object.keys(ROUTINE_SLOT) as RoutineSlot[]).map((slot) =>
              plan.routine[slot].length ? (
                <View key={slot} style={{ marginBottom: 6 }}>
                  <Sub>{ROUTINE_SLOT[slot]}</Sub>
                  {plan.routine[slot].map((st, i) => (
                    <View key={st.key} style={{ marginBottom: 5 }} wrap={false}>
                      <Text style={{ fontWeight: 500 }}>{`${i + 1}. ${st.category}${st.alreadyUsing ? " (you already use this)" : ""}`}</Text>
                      <Text>{`Why: ${st.why} ${st.benefit}`}</Text>
                      <Text>{`How: ${st.how}`}</Text>
                      {st.notWith.length > 0 && <Text style={s.muted}>{`Not at the same time as: ${st.notWith.join(", ").replaceAll("_", " ")}`}</Text>}
                      <Text style={s.muted}>
                        {`Take care: ${st.precautions}`}
                        <Refs keys={st.refs} mode={mode} />
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null,
            )}
          </View>

          <View style={{ marginTop: 8 }}>
            <H bookmark>5. Your lifestyle plan</H>
            {plan.lifestyle.forYou.length ? (
              plan.lifestyle.forYou.map((t) => (
                <Text key={t.key} style={{ marginBottom: 3 }}>
                  <Text style={{ fontWeight: 600 }}>{`${t.title}: `}</Text>
                  {t.text}
                  <Refs keys={t.refs} mode={mode} />
                </Text>
              ))
            ) : (
              <Text style={s.muted}>Nothing from your answers yet. Your answers to the optional questions add this section.</Text>
            )}
            {therapist && plan.lifestyle.toDiscuss.length > 0 && (
              <>
                <Sub>Client not sure: worth discussing</Sub>
                <Bullets items={plan.lifestyle.toDiscuss.map((t) => `${t.title}: ${t.text}`)} />
              </>
            )}
          </View>

          <View style={{ marginTop: 8 }} wrap={false}>
            <H bookmark>6. Your Top 5 actions</H>
            <Text style={[s.muted, { marginBottom: 4 }]}>
              {savedTop5 ? `From your skin professional, ${formatDate(savedTop5.savedAt)}.` : "Suggested, not yet reviewed by a professional."}
            </Text>
            {top5.map((t, i) => (
              <Text key={t} style={{ marginBottom: 2 }}>{`${i + 1}. ${t}`}</Text>
            ))}
          </View>

          {therapist && (
            <View break>
              <H bookmark>7. Consultation guide</H>
              <Sub>Questions to ask</Sub>
              <Bullets items={r.therapist.questions.map((q) => `${q.text} (${q.concern})`)} />
              <Sub>Standard checks</Sub>
              <Bullets items={r.therapist.standardChecks} />
              <Sub>Further assessment</Sub>
              <Bullets items={r.therapist.furtherAssessment} />
            </View>
          )}

          <View style={{ marginTop: 12 }}>
            <H bookmark>{therapist ? "8. About this photo" : "7. About this photo"}</H>
            <Bullets items={r.photoLimits} empty="The photo conditions did not limit what could be seen." />
            <Text style={[s.muted, { marginTop: 4 }]}>
              A photo can&apos;t show your habits or health. Anything about your lifestyle comes only from your own answers. Treatments,
              including VYRA, are decided only in a consultation with a skin professional.
            </Text>
          </View>

          {therapist && usedRefs.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <H bookmark>9. References</H>
              {usedRefs.map((k) => {
                const ref = REFERENCE_BY_KEY.get(k);
                return ref ? <Text key={k} style={{ fontSize: 7.5, marginBottom: 2 }}>{`[${k}] ${ref.title}. ${ref.citation} ${ref.url}`}</Text> : null;
              })}
            </View>
          )}
        </View>
      </Page>
    </Document>
  );
}
