import type { Metadata } from "next";
import { connection } from "next/server";
import { ProjectList } from "@/components/ProjectList";
import { getI18n } from "@/i18n/server";
import { listProjects } from "@/server/projects";
import { currentOwner } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.projects };
}

export default async function ProjectsPage() {
  await connection();
  return <ProjectList projects={await listProjects(await currentOwner())} />;
}
