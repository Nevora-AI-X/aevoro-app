"use client";

import { useActionState, useState } from "react";
import { Alert, Button, ButtonLink, Card } from "@/components/ui";
import { CONSENTS } from "@/lib/notice";
import { saveAnswers, type QuestionsState } from "./actions";

export type FormQuestion = {
  key: string;
  section: string;
  text: string;
  why: string;
  multiple: boolean;
  health: boolean;
  options: { value: string; label: string }[];
  /** The client's latest saved answer, if any. */
  current: string[];
};

function Question({ q, locked }: { q: FormQuestion; locked: boolean }) {
  const [chosen, setChosen] = useState<string[]>(q.current);
  const full = q.key === "main_concerns" && chosen.length >= 3;
  const toggle = (value: string, on: boolean) => {
    if (!q.multiple) return setChosen(on ? [value] : []);
    if (value === "none") return setChosen(on ? ["none"] : []);
    setChosen((c) => (on ? [...c.filter((v) => v !== "none"), value] : c.filter((v) => v !== value)));
  };
  return (
    <fieldset disabled={locked} className="space-y-3 disabled:opacity-50">
      <legend className="space-y-1">
        <span className="block font-medium">{q.text}</span>
        <span className="block text-sm text-muted">{q.why}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {q.options.map((o) => {
          const on = chosen.includes(o.value);
          return (
            <label
              key={o.value}
              className="cursor-pointer rounded-full border border-control bg-white px-4 py-2 text-sm has-[:checked]:border-action has-[:checked]:bg-action/5 has-[:disabled]:cursor-not-allowed"
            >
              <input
                type={q.multiple ? "checkbox" : "radio"}
                name={`q:${q.key}`}
                value={o.value}
                checked={on}
                disabled={!on && full}
                onChange={(e) => toggle(o.value, e.target.checked)}
                className="sr-only"
              />
              {o.label}
            </label>
          );
        })}
        {!q.multiple && chosen.length > 0 && (
          <button type="button" onClick={() => setChosen([])} className="px-2 text-sm text-action underline-offset-4 hover:underline">
            Clear
          </button>
        )}
      </div>
    </fieldset>
  );
}

/** The agreement that opens one kind of question. */
function Agree({ kind, on, onChange }: { kind: "lifestyle" | "health"; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer gap-4 rounded-[var(--radius-md)] border border-line bg-white p-4 has-[:checked]:border-action">
      <input
        type="checkbox"
        name={`${kind}_consent`}
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 size-5 shrink-0 accent-[#0B66D0]"
      />
      <span className="text-sm leading-relaxed">
        {CONSENTS[kind === "health" ? "health_information" : "lifestyle_questionnaire"].wording} <span className="text-muted">Optional</span>
      </span>
    </label>
  );
}

export function QuestionForm({
  assessmentId,
  questions,
  agreed,
}: {
  assessmentId: string;
  questions: FormQuestion[];
  agreed: { lifestyle: boolean; health: boolean };
}) {
  const [state, action, pending] = useActionState<QuestionsState, FormData>(saveAnswers, {});
  const [consent, setConsent] = useState(agreed);
  // Health questions come last, after the everyday ones.
  const sections = [...new Set(questions.map((q) => q.section))].sort(
    (a, b) => Number(questions.some((q) => q.section === a && q.health)) - Number(questions.some((q) => q.section === b && q.health)),
  );

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="assessment_id" value={assessmentId} />
      {state.message && <Alert tone="error">{state.message}</Alert>}
      {!agreed.lifestyle && questions.some((q) => !q.health) && (
        <Agree kind="lifestyle" on={consent.lifestyle} onChange={(lifestyle) => setConsent({ ...consent, lifestyle })} />
      )}
      {sections.map((section) => {
        const qs = questions.filter((q) => q.section === section);
        const health = qs.some((q) => q.health);
        return (
          <Card key={section} className="space-y-6">
            <h2 className="font-display text-2xl font-light">{section}</h2>
            {health && !agreed.health && <Agree kind="health" on={consent.health} onChange={(health) => setConsent({ ...consent, health })} />}
            {qs.map((q) => (
              <Question key={q.key} q={q} locked={!consent[q.health ? "health" : "lifestyle"]} />
            ))}
          </Card>
        );
      })}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save my answers"}
        </Button>
        <ButtonLink variant="secondary" href={`/portal/assessments?id=${assessmentId}`}>
          Skip for now
        </ButtonLink>
      </div>
    </form>
  );
}
