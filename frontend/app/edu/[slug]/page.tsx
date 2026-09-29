import { notFound } from "next/navigation";
import { EduArticleView } from "@/components/EduArticleView";
import { ARTICLES, findArticle } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

/** Every entry in the index is a static page; there is nothing per-request. */
export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.id }));
}

export async function generateMetadata({ params }: Params) {
  const { slug } = await params;
  const article = findArticle(slug);
  if (!article) return { title: "Not found — AncientOJ" };
  return { title: `${article.title} — AncientOJ` };
}

export default async function EduArticlePage({ params }: Params) {
  const { slug } = await params;
  const article = findArticle(slug);
  if (!article) notFound();
  return <EduArticleView article={article} />;
}
