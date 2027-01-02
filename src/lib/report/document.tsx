/* eslint-disable jsx-a11y/alt-text -- react-pdf Image has no alt prop; the PDF photo is described by the text around it */
import grotesk300 from "../../../assets/fonts/space-grotesk-latin-300-normal.woff";
import grotesk400 from "../../../assets/fonts/space-grotesk-latin-400-normal.woff";
import inter400 from "../../../assets/fonts/inter-latin-400-normal.woff";
import inter500 from "../../../assets/fonts/inter-latin-500-normal.woff";
import inter600 from "../../../assets/fonts/inter-latin-600-normal.woff";
import mono400 from "../../../assets/fonts/ibm-plex-mono-latin-400-normal.woff";
import mono500 from "../../../assets/fonts/ibm-plex-mono-latin-500-normal.woff";
import {
  Document,
  Font,
  Image,
  Page,
  Path,
  Polygon,
  Rect,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { formatDate, formatDateTime } from "@/lib/format";
import { LEVEL_LABEL, LEVELS, METRIC_INFO, readingBand, ZONE_LABEL, type Level, type Zone } from "@/lib/metrics";
import { CONCERNS, labelFor } from "@/lib/options";
import { sessionLabel, TIMING_LABEL } from "@/lib/treatments";
import type { ConsultReport } from "./consult";
import type { ReportData } from "./data";
import type { VyraAbout } from "./vyra";

// Version 2 adds the clinic visit to the cover of photos taken at a treatment.
// Version 3 uses the official AEVORO wordmark and name.
// Version 4 shows AI observations as levels (few, some or more visible signs), with notes on the photo.
// Version 5 puts the wordmark on every page, lists the sections on the cover and gives
// "Meet VYRA" its own block, which carries AEVORO's approved description of VYRA once there is one.
// Version 6 renames everything to AEVORO.
// Version 7 adds the consultant's wording (consult.ts) once it is approved: a summary with three
// priorities, each sign explained with care advice, and a paragraph per face area.
export const TEMPLATE_VERSION = "aevoro-report-7";

// Brand fonts, embedded in every PDF (SIL Open Font Licence; licences in assets/fonts).
// The server functions carry them as bytes; in the browser the app's build turns each into an address.
const fontUrl = (font: Uint8Array | string) =>
  typeof font === "string" ? new URL(font, window.location.href).href : `data:font/woff;base64,${Buffer.from(font).toString("base64")}`;
let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Space Grotesk",
    fonts: [
      {
        src: fontUrl(grotesk300),
        fontWeight: 300,
      },
      {
        src: fontUrl(grotesk400),
        fontWeight: 400,
      },
    ],
  });
  Font.register({
    family: "Inter",
    fonts: [
      {
        src: fontUrl(inter400),
        fontWeight: 400,
      },
      {
        src: fontUrl(inter500),
        fontWeight: 500,
      },
      {
        src: fontUrl(inter600),
        fontWeight: 600,
      },
    ],
  });
  Font.register({
    family: "IBM Plex Mono",
    fonts: [
      {
        src: fontUrl(mono400),
        fontWeight: 400,
      },
      {
        src: fontUrl(mono500),
        fontWeight: 500,
      },
    ],
  });
  // Keep words whole; the report is short and hyphenation hurts readability.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

export const C = {
  logo: "#0A0A0A",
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

export const s = StyleSheet.create({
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
  header: {
    position: "absolute",
    top: 22,
    left: 48,
    right: 48,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerText: {
    fontFamily: "IBM Plex Mono",
    fontSize: 6.5,
    letterSpacing: 1.2,
    color: C.muted,
    textTransform: "uppercase",
  },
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

/** The official AEVORO wordmark, from the company's logo files (letters span 1142 x 100). */
export function Wordmark({ height = 12 }: { height?: number }) {
  const ink = C.logo;
  return (
    <Svg width={(height * 1142) / 100} height={height} viewBox="0 0 1142 100">
      <Polygon points="0,100 70,0 90,0 160,100 141,100 80,12.9 19,100" fill={ink} />
      <Rect x="200" y="0" width="130" height="16" fill={ink} />
      <Rect x="200" y="42" width="112" height="16" fill={ink} />
      <Rect x="200" y="84" width="130" height="16" fill={ink} />
      <Polygon points="370,0 389,0 450,87.1 511,0 530,0 460,100 440,100" fill={ink} />
      <Path
        fillRule="evenodd"
        fill={ink}
        d="M620,0 H690 A50,50 0 0 1 690,100 H620 A50,50 0 0 1 620,0 Z M620,16 A34,34 0 0 0 620,84 H690 A34,34 0 0 0 690,16 Z"
      />
      <Rect x="780" y="0" width="16" height="100" fill={ink} />
      <Path
        fillRule="evenodd"
        fill={ink}
        d="M780,0 H891 A29,29 0 0 1 891,58 H780 Z M796,16 H891 A13,13 0 0 1 891,42 H796 Z"
      />
      <Polygon points="878,58 900,58 932,100 910,100" fill={ink} />
      <Path
        fillRule="evenodd"
        fill={ink}
        d="M1022,0 H1092 A50,50 0 0 1 1092,100 H1022 A50,50 0 0 1 1022,0 Z M1022,16 A34,34 0 0 0 1022,84 H1092 A34,34 0 0 0 1092,16 Z"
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

/** Three steps: few, some, more visible signs. */
function Steps({ level }: { level: Level }) {
  const filled = LEVELS.indexOf(level) + 1;
  return (
    <View style={{ flexDirection: "row", gap: 3, marginTop: 4 }}>
      {LEVELS.map((l, i) => (
        <View
          key={l}
          style={{
            flex: 1,
            height: 5,
            borderRadius: 3,
            backgroundColor: i < filled ? C.action : C.track,
          }}
        />
      ))}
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
      <Text style={[mono ? s.mono : {}, { flex: 1 }]}>{value}</Text>
    </View>
  );
}

/** Label on the navy VYRA block (eyebrows on navy use the light cyan, as on the website). */
const onNavyLabel = {
  fontFamily: "IBM Plex Mono",
  fontSize: 7,
  letterSpacing: 1.4,
  color: "#8BD9FF",
  textTransform: "uppercase" as const,
};
const onNavyText = "#C9D6E6";

/**
 * Section E: general information about VYRA, the same in every report.
 * Nothing in it comes from the client's photo or results, and it recommends nothing.
 */
function MeetVyra({ vyra }: { vyra: VyraAbout | null }) {
  const suits =
    "Whether VYRA suits you can only be decided by a clinic professional after an in-person assessment. This report does not recommend VYRA, any treatment or any device setting.";
  return (
    <View wrap={false}>
      <View style={{ backgroundColor: C.deep, borderRadius: 10, padding: 20 }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-start",
          }}
        >
          <View>
            <Text style={onNavyLabel}>AEVORO&apos;s device</Text>
            <Text
              style={{
                fontFamily: "Space Grotesk",
                fontWeight: 300,
                fontSize: 36,
                letterSpacing: 9,
                lineHeight: 1.1,
                color: "#FFFFFF",
                marginTop: 6,
              }}
            >
              VYRA
            </Text>
            {vyra && (
              <Text
                style={{
                  fontFamily: "Space Grotesk",
                  fontWeight: 300,
                  fontSize: 12,
                  color: "#FFFFFF",
                  marginTop: 4,
                }}
              >
                {vyra.tagline}
              </Text>
            )}
          </View>
          {vyra?.sample && (
            <Text
              style={{
                fontFamily: "IBM Plex Mono",
                fontSize: 7,
                letterSpacing: 1,
                color: C.demo,
                backgroundColor: C.demoBg,
                borderRadius: 4,
                paddingVertical: 4,
                paddingHorizontal: 7,
              }}
            >
              SAMPLE TEXT · PREVIEW ONLY
            </Text>
          )}
        </View>
        {vyra && (
          <>
            <Text style={{ color: "#FFFFFF", fontSize: 10.5, marginTop: 14 }}>
              {vyra.whatItIs}
            </Text>
            <View style={{ flexDirection: "row", gap: 20, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={onNavyLabel}>What VYRA does</Text>
                {vyra.whatItDoes.map((point) => (
                  <View
                    key={point}
                    style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 5 }}
                  >
                    <View
                      style={{
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: C.cyan,
                        marginTop: 5,
                        marginRight: 7,
                      }}
                    />
                    <Text style={{ color: onNavyText, flex: 1 }}>{point}</Text>
                  </View>
                ))}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={onNavyLabel}>How VYRA fits into a treatment</Text>
                <Text style={{ color: onNavyText, marginTop: 5 }}>{vyra.inTreatment}</Text>
              </View>
            </View>
          </>
        )}
      </View>
      {vyra ? (
        <Text style={[s.muted, { fontSize: 8, marginTop: 8 }]}>
          {`General information about AEVORO's device, the same in every report. It is not based on your photo or results. ${suits}`}
        </Text>
      ) : (
        <Text style={{ marginTop: 10 }}>{`VYRA is AEVORO's device. ${suits}`}</Text>
      )}
    </View>
  );
}

/** The facial map's numbered zone that each consultant area paragraph belongs to. */
const MAP_ZONE: Record<string, Zone> = {
  forehead: "forehead",
  eyes: "under_eyes",
  nose: "nose",
  right_cheek: "right_cheek",
  left_cheek: "left_cheek",
  mouth_chin: "chin",
};

export function ReportDocument({
  data,
  vyra = null,
  consult = null,
}: {
  data: ReportData;
  /** AEVORO's approved description of VYRA (see vyra.ts). */
  vyra?: VyraAbout | null;
  /** The consultant's wording. Real reports pass it only once approved; previews may pass a draft. */
  consult?: ConsultReport | null;
}) {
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
  const signOf = (key: string) => consult?.signs.find((x) => x.key === key) ?? null;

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
        }). ${
          data.readings === "levels" ? "AI observations of visible appearance" : "Visible-appearance estimate"
        } from a photo, not a medical diagnosis.`}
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

  // The wordmark on every page after the cover, which has its own.
  const header = (
    <View style={s.header} fixed>
      <Wordmark height={7} />
      <Text style={s.headerText}>Personalised skin analysis report</Text>
    </View>
  );

  // The cover lists the sections, in two columns.
  const contents: [string, string][] = [
    ["A", "Overall skin assessment"],
    ...(data.face ? ([["B", "Facial analysis map"]] as [string, string][]) : []),
    ["C", "Individual concerns"],
    ["D", "Personalised recommendations"],
    ["E", "Meet VYRA"],
    ["F", "Summary"],
  ];
  const half = Math.ceil(contents.length / 2);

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
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Wordmark height={13} />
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
          <View style={{ marginTop: 30 }}>
            <Text style={s.eyebrow}>In this report</Text>
            <View
              style={{
                flexDirection: "row",
                gap: 28,
                marginTop: 6,
                borderTopWidth: 1,
                borderTopColor: C.line,
              }}
            >
              {[contents.slice(0, half), contents.slice(half)].map((column, i) => (
                <View key={i} style={{ flex: 1 }}>
                  {column.map(([letter, title]) => (
                    <View
                      key={letter}
                      style={{
                        flexDirection: "row",
                        paddingVertical: 6,
                        borderBottomWidth: 1,
                        borderBottomColor: C.line,
                      }}
                    >
                      <Text style={[s.mono, { color: C.action, width: 18 }]}>{letter}</Text>
                      <Text>{title}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>
        </View>
      </Page>

      {/* Sections A to F */}
      <Page size="A4" style={s.page}>
        {chrome}
        {header}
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
                {data.readings === "levels"
                  ? "These are AI observations: how visible each sign is in this photo. There is no overall score, and AEVORO never makes one up."
                  : `${data.engine.name} does not give an overall score, so this report does not show one. AEVORO never makes up a score an engine does not provide.`}
              </Text>
            )}
            {consult ? (
              <View style={{ marginTop: 8, gap: 8 }}>
                {consult.status === "draft" && (
                  <Text style={[s.muted, { color: C.action }]}>
                    {`DRAFT WORDING (${consult.version}): a preview, not yet approved by a named professional.`}
                  </Text>
                )}
                <Text style={{ fontSize: 11, lineHeight: 1.5 }}>{consult.summary.overview}</Text>
                {consult.summary.photoNote && <Text style={s.muted}>{consult.summary.photoNote}</Text>}
                <View style={{ flexDirection: "row", gap: 14 }}>
                  {(
                    [
                      ["Looking good", consult.summary.strengths],
                      ["Main concerns", consult.summary.concerns],
                      ["Worth watching", consult.summary.attention],
                    ] as [string, string[]][]
                  )
                    .filter(([, items]) => items.length)
                    .map(([title, items]) => (
                      <View key={title} style={{ flex: 1 }}>
                        <Text style={s.eyebrow}>{title}</Text>
                        {items.map((t) => (
                          <Text key={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
                        ))}
                      </View>
                    ))}
                </View>
                <Text style={[s.eyebrow, { marginTop: 4 }]}>Your three care priorities</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {consult.summary.priorities.map((p, i) => (
                    <View key={p.key} style={[s.card, { flex: 1, padding: 8 }]} wrap={false}>
                      <Text style={[s.mono, { color: C.action }]}>{`0${i + 1}`}</Text>
                      <Text style={{ fontWeight: 600 }}>{`${p.text}.`}</Text>
                      <Text style={s.muted}>{p.why}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <Text style={[s.muted, { marginTop: 6 }]}>
                {`${data.metrics.length} visible ${data.readings === "levels" ? "signs were observed" : "features were measured"}. A summary sentence will appear here once a qualified professional has approved AEVORO's report rules.`}
              </Text>
            )}
          </Section>

          {data.face && (
            <Section letter="B" title="Facial analysis map" breakBefore={!!consult}>
              <View style={{ flexDirection: "row", gap: consult ? 16 : 20 }}>
                <FaceMap face={data.face} width={consult ? 190 : 230} />
                <View style={{ flex: 1, gap: 6 }}>
                  {consult?.regions.length ? consult.regions.map((r) => (
                    <View key={r.key} style={[s.card, { padding: 7 }]} wrap={false}>
                      <Text style={{ fontWeight: 600 }}>
                        {zones.includes(MAP_ZONE[r.key]) ? `${zones.indexOf(MAP_ZONE[r.key]) + 1}. ${r.label}` : r.label}
                      </Text>
                      <Text style={s.muted}>{r.text}</Text>
                    </View>
                  )) : zones.map((z, i) => {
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
                              {m.reading.level ? (
                                <Text style={{ color: C.ink }}>
                                  {LEVEL_LABEL[m.reading.level].toLowerCase()}
                                </Text>
                              ) : (
                                <Text style={[s.mono, { color: C.ink }]}>
                                  {Math.round(m.reading.score)}
                                </Text>
                              )}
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
              {data.readings === "levels"
                ? "AI observations: how visible each sign is in this photo, as few, some or more visible signs. They are observations, not measurements."
                : "Scores run from 0 to 100. Higher means fewer visible signs in this photo."}
            </Text>
            <Text style={[s.muted, { marginBottom: data.photoNotes.length ? 6 : 10 }]}>
              {`Limits for every ${data.readings === "levels" ? "observation" : "score"}: it comes from one photo, so light, camera, angle and make-up can change it.${consult ? "" : " Care priorities come only from approved rules, and none are approved yet."}`}
            </Text>
            {data.photoNotes.length > 0 && (
              <Text style={[s.muted, { marginBottom: 10 }]}>
                {`About this photo: ${data.photoNotes.join(" ")}`}
              </Text>
            )}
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
                      {m.reading.level ? null : (
                        <Text style={s.mono}>{String(Math.round(m.reading.score))}</Text>
                      )}
                    </View>
                    {m.reading.level ? (
                      <Steps level={m.reading.level} />
                    ) : (
                      <Bar score={m.reading.score} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    {signOf(m.key) ? (
                      <>
                        <Text>
                          <Text style={{ fontWeight: 600 }}>{`${readingBand(m.reading)}. `}</Text>
                          {signOf(m.key)!.observation}
                        </Text>
                        <Text style={[s.muted, { marginTop: 2 }]}>{`${signOf(m.key)!.meaning} ${signOf(m.key)!.impact}`}</Text>
                        {signOf(m.key)!.care.length > 0 && (
                          <View style={{ marginTop: 4, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: C.action }}>
                            {signOf(m.key)!.care.map((c) => (
                              <Text key={c.key}>
                                {`${c.text}. `}
                                {c.why ? <Text style={s.muted}>{c.why}</Text> : null}
                              </Text>
                            ))}
                          </View>
                        )}
                      </>
                    ) : (
                      <>
                        <Text>
                          {`${readingBand(m.reading)}. ${METRIC_INFO[m.key].about}`}
                        </Text>
                        <Text style={s.muted}>
                          {`${m.reading.level ? "Observed on" : "Measured on"}: ${where(m.key)}.`}
                        </Text>
                      </>
                    )}
                  </View>
                </View>
              ))}
            </View>
          </Section>

          <Section letter="D" title="Personalised recommendations">
            {consult ? (
              <View style={{ gap: 4 }}>
                {consult.summary.priorities.map((p, i) => (
                  <Text key={p.key}>
                    <Text style={{ fontWeight: 600 }}>{`${i + 1}. ${p.text}. `}</Text>
                    <Text style={s.muted}>{p.why}</Text>
                  </Text>
                ))}
                <Text style={s.muted}>General skin care advice from what the photo shows. It is not a treatment plan; your consultant can tailor it in person.</Text>
              </View>
            ) : (
              <Text>
                AEVORO only gives recommendations from rules approved by a named,
                qualified professional. None are approved yet, so this report has
                no personal recommendations.
              </Text>
            )}
            <Text style={{ marginTop: 6 }}>
              Consultation: if you have any concern about your skin, book a
              consultation with a skin professional.
            </Text>
            <Text style={{ marginTop: 6 }}>
              Next assessment: scan again whenever you like. Use similar light
              and no make-up, so reports can be compared fairly.
            </Text>
          </Section>

          <Section letter="E" title="Meet VYRA">
            <MeetVyra vyra={vyra} />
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
              value={consult ? consult.summary.priorities.map((p, i) => `${i + 1}. ${p.text}`).join("\n") : "Set by approved rules, not yet available"}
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
