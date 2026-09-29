import { OrgPage as OrgResolver } from "@/components/OrgPage";
import { ORGANISATIONS, findOrg } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

/** The directory is static, so the slug is resolved on the client too — see `OrgPage`. */
export function generateStaticParams() {
  return ORGANISATIONS.map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params) {
  const { slug } = await params;
  const org = findOrg(slug);
  return { title: `${org?.name ?? "Organisation"} — AncientOJ` };
}

export default async function OrgSlugPage({ params }: Params) {
  const { slug } = await params;
  return <OrgResolver slug={slug} />;
}
