import Link from "next/link";
import { Alert, Eyebrow, PageTitle } from "@/components/ui";
import { FAQ, NOTICE, type Lang, type Line } from "@/lib/notice";
import { NOTICE_VERSION } from "@/lib/options";

const UI = {
  en: {
    title: "Privacy notice",
    version: "Version",
    draft: "DRAFT. This notice is not in force yet. The highlighted parts are still to be completed.",
    questions: "Common questions",
    other: { href: "/privacy/ms", label: "Baca dalam Bahasa Malaysia", lang: "ms" },
  },
  ms: {
    title: "Notis privasi",
    version: "Versi",
    draft: "DRAF. Notis ini belum berkuat kuasa. Bahagian yang diserlahkan masih perlu dilengkapkan.",
    questions: "Soalan lazim",
    other: { href: "/privacy", label: "Read in English", lang: "en" },
  },
} as const;

/** Text in [square brackets] is missing or not true yet, so it stands out until it is replaced. */
function Marked({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\])/).map((part, i) =>
    part.startsWith("[") ? (
      <mark key={i} className="rounded bg-[#fff0c2] px-1 text-ink">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function ListLine({ line }: { line: Line }) {
  if (typeof line === "string") return <Marked text={line} />;
  return (
    <>
      <strong className="font-medium">{line[0]}</strong> <Marked text={line[1]} />
    </>
  );
}

export function PrivacyNotice({ lang }: { lang: Lang }) {
  const ui = UI[lang];
  return (
    <article lang={lang} className="space-y-10">
      <div className="space-y-3">
        <Eyebrow>
          {ui.version} {NOTICE_VERSION}
        </Eyebrow>
        <PageTitle>{ui.title}</PageTitle>
        <Link href={ui.other.href} lang={ui.other.lang} className="inline-block text-action underline underline-offset-4">
          {ui.other.label}
        </Link>
      </div>

      <Alert tone="demo">{ui.draft}</Alert>

      {NOTICE[lang].map((section) => (
        <section key={section.title} className="space-y-3">
          <h2 className="font-display text-2xl font-light">{section.title}</h2>
          <div className="space-y-3 leading-relaxed text-ink/90">
            {section.body.map((block, i) =>
              typeof block === "string" ? (
                <p key={i}>
                  <Marked text={block} />
                </p>
              ) : (
                <ul key={i} className="list-disc space-y-2 pl-5">
                  {block.list.map((line, j) => (
                    <li key={j}>
                      <ListLine line={line} />
                    </li>
                  ))}
                </ul>
              ),
            )}
          </div>
        </section>
      ))}

      <section id="questions" className="scroll-mt-24 space-y-5 border-t border-line pt-10">
        <h2 className="font-display text-2xl font-light">{ui.questions}</h2>
        <dl className="space-y-5">
          {FAQ[lang].map(([question, answer]) => (
            <div key={question} className="space-y-1">
              <dt className="font-medium">{question}</dt>
              <dd className="leading-relaxed text-ink/90">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}
