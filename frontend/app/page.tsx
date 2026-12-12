import { FeaturedFeed } from "@/components/FeaturedFeed";
import { Unreachable } from "@/components/Unreachable";
import { SITE, type Comment, type PostPage } from "@/lib/content";
import { queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export default async function Home({ searchParams }: { searchParams: Promise<Query> }) {
  const page = queryPage(await searchParams);
  const posts = await read<PostPage>(
    `/posts?featured=true&per=${SITE.home.perPage}&page=${page}`,
  );
  if (!posts) return <Unreachable />;
  // every thread with the page, asked for at once, so none is fetched on its own
  // after it. One that does not answer is asked for again by its comments
  const threads = Object.fromEntries(
    await Promise.all(
      posts.items
        .filter((p) => p.comments > 0)
        .map(async (p) => [p.code, (await read<Comment[]>(`/posts/${p.code}/comments`)) ?? null] as const),
    ),
  );
  return <FeaturedFeed posts={posts} threads={threads} />;
}
