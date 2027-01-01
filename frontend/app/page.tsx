import { FeaturedFeed } from "@/components/FeaturedFeed";
import { Unreachable } from "@/components/Unreachable";
import { SITE } from "@/lib/content";
import { queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

async function homePage(page: number) {
  const requestedAt = Date.now();
  const posts = await read("posts", { featured: true, page, per: SITE.home.perPage, preview: true });
  return { posts, requestedAt };
}

export default async function Home({ searchParams }: { searchParams: Promise<Query> }) {
  const page = queryPage(await searchParams);
  const { posts, requestedAt } = await homePage(page);
  return posts ? <FeaturedFeed posts={posts} requestedAt={requestedAt} /> : <Unreachable />;
}
