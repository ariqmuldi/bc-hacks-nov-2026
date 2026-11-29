import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadProject } from "@/app/(app)/projects/[id]/_components/load";
import { Teleprompter, type PrompterSection } from "./_components/teleprompter";

export const metadata: Metadata = { title: "Teleprompter" };

export default function TeleprompterPage({ params }: PageProps<"/projects/[id]/teleprompter">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-night" aria-busy="true" />}>
      <Prompter params={params} />
    </Suspense>
  );
}

async function Prompter({ params }: Pick<PageProps<"/projects/[id]/teleprompter">, "params">) {
  const { project } = await loadProject(params);
  const script = project.script;
  if (!script) redirect(`/projects/${project.id}`);

  const sections: PrompterSection[] = [
    ...script.hooks.map((hook, index) => ({
      label: `Hook ${index + 1}`,
      text: hook.text,
      note: "Record as its own take",
    })),
    ...script.beats.map((beat, index) => ({ label: `Beat ${index + 1}`, text: beat.text })),
    ...(script.cta ? [{ label: "Closing line", text: script.cta }] : []),
  ];
  return <Teleprompter title={project.title} backHref={`/projects/${project.id}`} sections={sections} />;
}
