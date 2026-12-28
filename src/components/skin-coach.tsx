"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, Eyebrow, PageTitle } from "@/components/ui";
import { answerQuestion, COACH_STATUS, suggestedQuestions } from "@/lib/coach/coach";
import { interpretAssessment } from "@/lib/interpret/load";
import { buildPlan, insightsAreDraft } from "@/lib/plan/build";
import { topicsFrom } from "@/lib/questionnaire/select";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

/**
 * The VYRA Skin Coach for one analysis. Answers come only from reviewed answer blocks filled with
 * this client's results; nothing is written by AI. Staff can preview it while it is a draft;
 * clients see it only once every answer and the content behind it are approved.
 */
export const SkinCoach = live(async (_query, { id, staff, question, base }: { id: string; staff: boolean; question: string; base: string }) => {
  const supabase = createClient();
  const { data: a } = await supabase.from("skin_assessments").select("status, assessment_number").eq("id", id).maybeSingle();
  if (!a || a.status !== "completed") notFound();
  const [{ answers, result }, { data: saved }] = await Promise.all([
    interpretAssessment(supabase, id),
    supabase.from("action_plans").select("items").eq("assessment_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const plan = buildPlan({ result, answers, topics: topicsFrom(answers) });
  const draft = COACH_STATUS === "draft" || insightsAreDraft(result, plan);
  if (!staff && draft) notFound();
  const context = { result, plan, savedTop5: (saved?.items as string[] | undefined) ?? null };
  const q = question.trim().slice(0, 300);
  const answer = q ? answerQuestion(q, context) : null;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Skin analysis {a.assessment_number}</Eyebrow>
        <PageTitle>VYRA Skin Coach</PageTitle>
        <p className="max-w-2xl text-muted">
          Ask about your results and your routine. Every answer has been written and reviewed by people, then filled in with your own
          results. The Skin Coach can&apos;t diagnose, prescribe or recommend treatments.
        </p>
        {draft && <p className="text-sm text-demo">DRAFT answers, not yet approved by a named professional. Staff preview only.</p>}
      </div>
      <Card className="space-y-5">
        <form method="get" action={base} className="flex flex-wrap gap-3">
          <input type="hidden" name="id" value={id} />
          <label htmlFor="coach-q" className="sr-only">
            Your question
          </label>
          <input
            id="coach-q"
            name="q"
            defaultValue={q}
            maxLength={300}
            placeholder="For example: what is my evening routine?"
            className="min-h-12 min-w-0 flex-1 rounded-[var(--radius-md)] border border-control bg-white px-4"
          />
          <Button type="submit">Ask</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {suggestedQuestions(context).map((s) => (
            <Link key={s} href={`${base}?id=${id}&q=${encodeURIComponent(s)}`} className="rounded-full border border-control bg-white px-4 py-2 text-sm hover:border-action">
              {s}
            </Link>
          ))}
        </div>
        {answer && (
          <div className={`space-y-2 rounded-[var(--radius-md)] border p-5 ${answer.safety ? "border-demo/40 bg-[#fff6e5]" : "border-line bg-white"}`} aria-live="polite">
            <p className="text-sm text-muted">You asked: {q}</p>
            {answer.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
});
