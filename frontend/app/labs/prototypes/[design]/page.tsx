import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DESIGNS } from "@/components/prototypes/designs";
import { Prototype } from "@/components/prototypes/Prototype";
import { Loading } from "@/components/ui";

export const metadata = { title: "Prototype — AncientOJ", robots: { index: false } };
export const generateStaticParams = () => DESIGNS.map((d) => ({ design: d.id }));

export default async function PrototypePage({ params }: { params: Promise<{ design: string }> }) {
  const { design } = await params;
  const found = DESIGNS.find((d) => d.id === design);
  if (!found) notFound();
  return (
    <Suspense fallback={<Loading label="Loading the prototype" />}>
      <Prototype id={found.id} />
    </Suspense>
  );
}
