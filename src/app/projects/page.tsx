import { connection } from "next/server";
import { ProjectList } from "@/components/ProjectList";
import { pageMetadata } from "@/i18n/metadata";
import { listProjects } from "@/server/projects";
import { currentOwner } from "@/server/session";

export const generateMetadata = () => pageMetadata("projects");

export default async function ProjectsPage() {
  await connection();
  return <ProjectList projects={await listProjects(await currentOwner())} />;
}
