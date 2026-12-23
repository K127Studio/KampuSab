import { cache } from "react";
import { notFound } from "next/navigation";
import { Review } from "@/components/Review";
import { pageMetadata } from "@/i18n/metadata";
import { getOwnProject } from "@/server/projects";
import { currentOwner } from "@/server/session";

/** Asked for twice, by the metadata and by the page, but read once. */
const load = cache(async (id: string) => getOwnProject(id, await currentOwner()));

export async function generateMetadata({ params }: PageProps<"/projects/[id]">) {
  return pageMetadata("review", (await load((await params).id))?.name);
}

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const project = await load((await params).id);
  if (!project) notFound();
  // The raw track can be large and the page does not need it.
  return <Review project={{ ...project, sourceAss: undefined, owner: undefined }} />;
}
