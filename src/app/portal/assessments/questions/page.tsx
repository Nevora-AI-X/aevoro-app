import type { Metadata } from "next";
import { QuestionsContent } from "./content";

export const metadata: Metadata = { title: "A few questions about you" };

export default function QuestionsPage() {
  return <QuestionsContent />;
}
