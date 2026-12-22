import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { interpret } from "@/lib/interpret/engine";
import { loadAnswers, loadRegionFindings } from "@/lib/interpret/load";
import { SECTION_LABEL } from "@/lib/questionnaire/bank";
import { selectQuestions } from "@/lib/questionnaire/select";
import { createClient } from "@/lib/supabase/server";
import { QuestionForm, type FormQuestion } from "./question-form";

export const metadata: Metadata = { title: "A few questions about you" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function QuestionsContent({ params }: PageProps<"/portal/assessments/[id]/questions">) {
  const [{ customer }, { id }] = await Promise.all([requireCustomer(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: a } = await supabase
    .from("skin_assessments")
    .select("customer_id, status, assessment_number")
    .eq("id", id)
    .maybeSingle();
  if (!a || a.customer_id !== customer.id || a.status !== "completed") notFound();

  const [{ findings, referrals }, answers, { data: consents }] = await Promise.all([
    loadRegionFindings(supabase, id),
    loadAnswers(supabase, id),
    supabase
      .from("current_consents")
      .select("consent_type, granted")
      .eq("customer_id", customer.id)
      .in("consent_type", ["lifestyle_questionnaire", "health_information"]),
  ]);
  const agreed = (type: string) => (consents ?? []).some((c) => c.consent_type === type && c.granted);
  const result = interpret({ findings, referrals, photo: null });
  // Every question is shown; the boxes stay locked until the client agrees to that kind of question.
  const questions: FormQuestion[] = selectQuestions(result, { healthConsent: true }).map((q) => ({
    key: q.key,
    section: SECTION_LABEL[q.section],
    text: q.text,
    why: q.why,
    multiple: !!q.multiple,
    health: !!q.health,
    options: q.options.map((o) => ({ value: o.value, label: o.label })),
    current: answers[q.key] ? [answers[q.key].value].flat() : [],
  }));

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Skin analysis {a.assessment_number}</Eyebrow>
        <PageTitle>A few questions about you</PageTitle>
        <p className="max-w-2xl text-muted">
          These are optional. Your answers help your report explain what may be affecting the signs in your photo. A photo
          can&apos;t show your habits, so AEVORO never guesses them: only what you tell us is used. Skip anything you
          prefer not to answer, and change your answers whenever you like.
        </p>
      </div>
      <QuestionForm assessmentId={id} questions={questions} agreed={{ lifestyle: agreed("lifestyle_questionnaire"), health: agreed("health_information") }} />
    </div>
  );
}

export default function QuestionsPage(props: PageProps<"/portal/assessments/[id]/questions">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your questions…</p>}>
      <QuestionsContent {...props} />
    </Suspense>
  );
}
