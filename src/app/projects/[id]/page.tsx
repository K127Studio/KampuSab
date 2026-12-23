import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Review } from "@/components/Review";
import { getI18n } from "@/i18n/server";
import { getProject } from "@/server/projects";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.review.title };
}

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const project = await getProject((await params).id);
  if (!project) notFound();
  // The raw track can be large and the page does not need it.
  return <Review project={{ ...project, sourceAss: undefined }} />;
}
