/* eslint-disable jsx-a11y/alt-text -- react-pdf Image has no alt prop; the PDF photo is described by the text around it */
import "server-only";
import path from "node:path";
import {
  Circle,
  Document,
  Font,
  Image,
  Page,
  Path,
  Polygon,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { formatDate, formatDateTime } from "@/lib/format";
import { METRIC_INFO, scoreBand, ZONE_LABEL, type Zone } from "@/lib/metrics";
import { CONCERNS, labelFor } from "@/lib/options";
import { sessionLabel, TIMING_LABEL } from "@/lib/treatments";
import type { ReportData } from "./data";

// Version 2 adds the clinic visit to the cover of photos taken at a treatment.
export const TEMPLATE_VERSION = "aevoro-report-2";

// Brand fonts, embedded in every PDF (SIL Open Font Licence; licences in assets/fonts).
const fontDir = path.join(process.cwd(), "assets/fonts");
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Space Grotesk",
    fonts: [
      {
        src: path.join(fontDir, "space-grotesk-latin-300-normal.woff"),
        fontWeight: 300,
      },
      {
        src: path.join(fontDir, "space-grotesk-latin-400-normal.woff"),
        fontWeight: 400,
      },
    ],
  });
  Font.register({
    family: "Inter",
    fonts: [
      {
        src: path.join(fontDir, "inter-latin-400-normal.woff"),
        fontWeight: 400,
      },
      {
        src: path.join(fontDir, "inter-latin-500-normal.woff"),
        fontWeight: 500,
      },
      {
        src: path.join(fontDir, "inter-latin-600-normal.woff"),
        fontWeight: 600,
      },
    ],
  });
  Font.register({
    family: "IBM Plex Mono",
    fonts: [
      {
        src: path.join(fontDir, "ibm-plex-mono-latin-400-normal.woff"),
        fontWeight: 400,
      },
      {
        src: path.join(fontDir, "ibm-plex-mono-latin-500-normal.woff"),
        fontWeight: 500,
      },
    ],
  });
  // Keep words whole; the report is short and hyphenation hurts readability.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

const C = {
  ink: "#101C2C",
  muted: "#56657A",
  action: "#0B66D0",
  line: "#DCE3EC",
  surface: "#F5F8FC",
  deep: "#071426",
  cyan: "#35D9F5",
  electric: "#168BFF",
  demo: "#8A4B00",
  demoBg: "#FFF6E5",
  track: "#E6EBF1",
};

const s = StyleSheet.create({
  // Line height sits on the content, not the page: on the page it stops React-pdf drawing page numbers.
  page: {
    paddingTop: 48,
    paddingBottom: 72,
    paddingHorizontal: 48,
    fontFamily: "Inter",
    fontSize: 9.5,
    color: C.ink,
    backgroundColor: "#FFFFFF",
  },
  // A unitless line height is resolved against the element's own font size (React-pdf's
  // default is 18), so the body view sets both; its text inherits the resolved 13.8pt.
  body: { fontSize: 9.5, lineHeight: 1.45 },
  eyebrow: {
    fontFamily: "IBM Plex Mono",
    fontSize: 8,
    letterSpacing: 1.6,
    color: C.action,
    textTransform: "uppercase",
  },
  h1: {
    fontFamily: "Space Grotesk",
    fontWeight: 300,
    fontSize: 30,
    lineHeight: 1.15,
    marginTop: 8,
  },
  h2: {
    fontFamily: "Space Grotesk",
    fontWeight: 300,
    fontSize: 18,
    lineHeight: 1.25,
    marginBottom: 8,
  },
  sectionLetter: {
    fontFamily: "IBM Plex Mono",
    fontSize: 8,
    color: C.action,
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  muted: { color: C.muted },
  mono: { fontFamily: "IBM Plex Mono" },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 12 },
  section: { marginBottom: 22 },
  footerRule: {
    position: "absolute",
    left: 48,
    right: 48,
    bottom: 52,
    height: 1,
    backgroundColor: C.line,
  },
  footerText: {
    position: "absolute",
    left: 48,
    right: 190,
    bottom: 28,
    fontSize: 7,
    lineHeight: 1.4,
    color: C.muted,
  },
  pageNumber: {
    position: "absolute",
    right: 48,
    bottom: 30,
    width: 130,
    textAlign: "right",
    fontSize: 7,
    color: C.muted,
  },
  watermark: {
    position: "absolute",
    top: 360,
    left: 0,
    right: 0,
    textAlign: "center",
    fontFamily: "Space Grotesk",
    fontWeight: 400,
    fontSize: 88,
    color: C.demo,
    opacity: 0.09,
    transform: "rotate(-30deg)",
  },
});

function Mark({ size = 26 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Circle
        cx="15"
        cy="15"
        r="13"
        fill="none"
        stroke={C.ink}
        strokeWidth={1.6}
      />
      <Path
        d="M8 21L15 7l7 14M11 16h8"
        fill="none"
        stroke={C.electric}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function Section({
  letter,
  title,
  children,
  breakBefore,
}: {
  letter: string;
  title: string;
  children: ReactNode;
  breakBefore?: boolean;
}) {
  return (
    <View style={s.section} break={breakBefore}>
      <Text style={s.sectionLetter}>SECTION {letter}</Text>
      <Text style={s.h2}>{title}</Text>
      {children}
    </View>
  );
}

function Bar({ score }: { score: number }) {
  return (
    <View
      style={{
        height: 5,
        backgroundColor: C.track,
        borderRadius: 3,
        marginTop: 4,
      }}
    >
      <View
        style={{
          height: 5,
          width: `${Math.max(2, Math.min(100, score))}%`,
          backgroundColor: C.action,
          borderRadius: 3,
        }}
      />
    </View>
  );
}

const ORDER: Zone[] = [
  "forehead",
  "under_eyes",
  "nose",
  "right_cheek",
  "left_cheek",
  "chin",
];

function FaceMap({
  face,
  width,
}: {
  face: NonNullable<ReportData["face"]>;
  width: number;
}) {
  const height = (width * face.height) / face.width;
  const zones = ORDER.filter((z) => face.regions.some((r) => r.zone === z));
  const r = width * 0.035;
  return (
    <View
      style={{
        width,
        height,
        borderRadius: 8,
        overflow: "hidden",
        position: "relative",
      }}
    >
      <Image
        src={{ data: face.jpeg, format: "jpg" }}
        style={{ width, height }}
      />
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        {face.regions.flatMap((reg) =>
          reg.outline.map((shape, i) => (
            <Polygon
              key={`${reg.zone}-${i}`}
              points={shape
                .map(
                  ([x, y]) =>
                    `${(x * width).toFixed(1)},${(y * height).toFixed(1)}`,
                )
                .join(" ")}
              fill={C.cyan}
              fillOpacity={0.14}
              stroke={C.cyan}
              strokeWidth={1.2}
            />
          )),
        )}
      </Svg>
      {face.regions.map((reg) => {
        const pts = reg.outline[0];
        const cx = (pts.reduce((t, p) => t + p[0], 0) / pts.length) * width;
        const cy = (pts.reduce((t, p) => t + p[1], 0) / pts.length) * height;
        return (
          <View
            key={`n-${reg.zone}`}
            style={{
              position: "absolute",
              left: cx - r,
              top: cy - r,
              width: r * 2,
              height: r * 2,
              borderRadius: r,
              backgroundColor: C.deep,
              borderWidth: 1,
              borderColor: C.cyan,
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontFamily: "IBM Plex Mono",
                fontSize: r * 1.05,
                color: "#FFFFFF",
                textAlign: "center",
                lineHeight: 1,
              }}
            >
              {zones.indexOf(reg.zone) + 1}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      <Text style={[s.muted, { width: 120 }]}>{label}</Text>
      <Text style={mono ? s.mono : {}}>{value}</Text>
    </View>
  );
}

export function ReportDocument({ data }: { data: ReportData }) {
  registerFonts();
  const zones = data.face
    ? ORDER.filter((z) => data.face!.regions.some((r) => r.zone === z))
    : [];
  const where = (key: string) => {
    const list = data.zoneMetrics
      .filter((m) => m.key === key)
      .map((m) => ZONE_LABEL[m.zone]);
    return ["Whole face", ...list].join(", ").toLowerCase();
  };
  const date = new Date(data.assessedAt);

  const chrome = (
    <>
      {data.engine.isDemo && (
        <Text style={s.watermark} fixed>
          DEMO DATA
        </Text>
      )}
      <View style={s.footerRule} fixed />
      <Text style={s.footerText} fixed>
        {`${data.engine.name}, version ${data.engine.version}. Photo quality checks passed (${
          data.captureSource === "upload" ? "uploaded photo" : "camera photo"
        }). Visible-appearance estimate from a photo, not a medical diagnosis.`}
      </Text>
      <Text
        style={s.pageNumber}
        render={({ pageNumber, totalPages }) =>
          `${data.reportNumber} · ${pageNumber}/${totalPages}`
        }
        fixed
      />
    </>
  );

  return (
    <Document
      title={`AEVORO skin analysis report ${data.reportNumber}`}
      author="AEVORO"
      creator="AEVORO AI Skin Intelligence"
      producer="AEVORO"
      subject="Personalised skin analysis report"
      language="en-MY"
      creationDate={date}
      modificationDate={date}
    >
      {/* Cover */}
      <Page size="A4" style={s.page}>
        {chrome}
        <View style={s.body}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Mark />
            <Text
              style={{
                fontFamily: "Space Grotesk",
                fontWeight: 400,
                fontSize: 15,
                letterSpacing: 5,
              }}
            >
              AEVORO
            </Text>
          </View>
          <View style={{ marginTop: 56 }}>
            <Text style={s.eyebrow}>AI Skin Intelligence</Text>
            <Text style={s.h1}>Personalised Skin Analysis Report</Text>
          </View>
          {data.engine.isDemo && (
            <View
              style={{
                marginTop: 18,
                padding: 10,
                borderRadius: 6,
                backgroundColor: C.demoBg,
                borderWidth: 1,
                borderColor: "#E9C58F",
              }}
            >
              <Text style={{ color: C.demo }}>
                DEMO DATA. The numbers in this report come from AEVORO&apos;s
                test engine. They are not an analysis of this person&apos;s skin
                and must not be used for any decision.
              </Text>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 28, marginTop: 28 }}>
            <View style={{ flex: 1 }}>
              <Row label="Name" value={data.fullName} />
              <Row label="Customer ID" value={data.customerCode} mono />
              <Row label="Age at assessment" value={String(data.age)} />
              <Row label="Date" value={formatDateTime(data.assessedAt)} />
              <Row label="Report number" value={data.reportNumber} mono />
              <Row
                label="Assessment"
                value={`Number ${data.assessmentNumber}`}
              />
              {data.treatment && (
                <>
                  <Row
                    label="Clinic visit"
                    value={`${sessionLabel(data.treatment.name, data.treatment.session)}, ${TIMING_LABEL[data.treatment.timing].toLowerCase()}`}
                  />
                  <Row label="Clinic" value={data.treatment.clinic} />
                </>
              )}
            </View>
            {data.face && (
              <Image
                src={{ data: data.face.jpeg, format: "jpg" }}
                style={{
                  width: 170,
                  height: (170 * data.face.height) / data.face.width,
                  borderRadius: 8,
                  objectFit: "cover",
                }}
              />
            )}
          </View>
          <Text style={[s.muted, { marginTop: 36, maxWidth: 420 }]}>
            {`This report describes the visible appearance of the skin in one photo taken on ${formatDate(
              data.assessedAt,
            )}. Light, camera, angle and make-up all affect what a photo shows. It is not a medical diagnosis and does not recommend any treatment.`}
          </Text>
        </View>
      </Page>

      {/* Sections A to F */}
      <Page size="A4" style={s.page}>
        {chrome}
        <View style={s.body}>
          <Section letter="A" title="Overall skin assessment">
            {data.overall !== null ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "baseline",
                  gap: 10,
                }}
              >
                <Text
                  style={{ fontFamily: "IBM Plex Mono", fontSize: 28, lineHeight: 1.1 }}
                >
                  {Math.round(data.overall)}
                </Text>
                <Text style={s.muted}>out of 100, from {data.engine.name}</Text>
              </View>
            ) : (
              <Text>
                {data.engine.name} does not give an overall score, so this
                report does not show one. AEVORO never makes up a score an
                engine does not provide.
              </Text>
            )}
            <Text style={[s.muted, { marginTop: 6 }]}>
              {data.metrics.length} visible features were measured. A summary
              sentence will appear here once a qualified professional has
              approved AEVORO&apos;s report rules.
            </Text>
          </Section>

          {data.face && (
            <Section letter="B" title="Facial analysis map">
              <View style={{ flexDirection: "row", gap: 20 }}>
                <FaceMap face={data.face} width={230} />
                <View style={{ flex: 1, gap: 6 }}>
                  {zones.map((z, i) => {
                    const items = data.zoneMetrics.filter((m) => m.zone === z);
                    return (
                      <View
                        key={z}
                        style={[s.card, { padding: 8 }]}
                        wrap={false}
                      >
                        <Text style={{ fontWeight: 600 }}>
                          {`${i + 1}. ${ZONE_LABEL[z]}`}
                        </Text>
                        {items.length ? (
                          items.map((m) => (
                            <Text key={m.key} style={s.muted}>
                              {METRIC_INFO[m.key].label}:{" "}
                              <Text style={[s.mono, { color: C.ink }]}>
                                {Math.round(m.score)}
                              </Text>
                            </Text>
                          ))
                        ) : (
                          <Text style={s.muted}>
                            Included in the whole-face measurements.
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            </Section>
          )}

          <Section letter="C" title="Individual concerns" breakBefore>
            <Text style={s.muted}>
              Scores run from 0 to 100. Higher means fewer visible signs in this
              photo.
            </Text>
            <Text style={[s.muted, { marginBottom: 10 }]}>
              Limits for every score: it is estimated from one photo, so light,
              camera, angle and make-up can change it. Care priorities come only
              from approved rules, and none are approved yet.
            </Text>
            <View style={{ borderTopWidth: 1, borderTopColor: C.line }}>
              {data.metrics.map((m) => (
                <View
                  key={m.key}
                  wrap={false}
                  style={{
                    flexDirection: "row",
                    gap: 18,
                    paddingVertical: 8,
                    borderBottomWidth: 1,
                    borderBottomColor: C.line,
                  }}
                >
                  <View style={{ width: 140 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text style={{ fontWeight: 600 }}>
                        {METRIC_INFO[m.key].label}
                      </Text>
                      <Text style={s.mono}>{String(Math.round(m.score))}</Text>
                    </View>
                    <Bar score={m.score} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text>
                      {`${scoreBand(m.score)}. ${METRIC_INFO[m.key].about}`}
                    </Text>
                    <Text style={s.muted}>
                      {`Measured on: ${where(m.key)}.`}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </Section>

          <Section letter="D" title="Personalised recommendations">
            <Text>
              AEVORO only gives recommendations from rules approved by a named,
              qualified professional. None are approved yet, so this report has
              no personal recommendations.
            </Text>
            <Text style={{ marginTop: 6 }}>
              Consultation: if you have any concern about your skin, book a
              consultation with a skin professional.
            </Text>
            <Text style={{ marginTop: 6 }}>
              Next assessment: scan again whenever you like. Use similar light
              and no make-up, so reports can be compared fairly.
            </Text>
          </Section>

          <Section letter="E" title="Meet Vyra">
            <Text>
              Vyra is AEVORO&apos;s device. Whether Vyra suits you can only be
              decided by a clinic professional after an in-person assessment.
              This report does not recommend Vyra, any treatment or any device
              setting.
            </Text>
          </Section>

          <Section letter="F" title="Summary">
            <Row
              label="Your main concerns"
              value={
                data.mainConcerns.length
                  ? data.mainConcerns
                      .map((c) => labelFor(CONCERNS, c))
                      .join(", ")
                  : "None given"
              }
            />
            <Row
              label="Priorities"
              value="Set by approved rules, not yet available"
            />
            <Row
              label="Next assessment"
              value="Whenever you like, in similar light"
            />
            <Row
              label="Professional notes"
              value={
                data.notes.length
                  ? data.notes
                      .map((n) => `${formatDate(n.createdAt)}: ${n.note}`)
                      .join("\n")
                  : "None yet"
              }
            />
          </Section>
        </View>
      </Page>
    </Document>
  );
}
