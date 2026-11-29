import "server-only";
import { notFound } from "next/navigation";
import { requireOnboardedCreator } from "@/lib/auth/session";
import type { Creator, Project } from "@/lib/db/schema";
import { getProject } from "@/lib/services/projects";

/** Resolves the signed-in creator and the project in the URL, or renders the not-found page. */
export async function loadProject(params: Promise<{ id: string }>): Promise<{ creator: Creator; project: Project }> {
  const { id } = await params;
  const creator = await requireOnboardedCreator();
  const project = await getProject(creator.id, id);
  if (!project) notFound();
  return { creator, project };
}
