import { FeaturedFeed } from "@/components/FeaturedFeed";
import { Unreachable } from "@/components/Unreachable";
import { SITE, type PostPage } from "@/lib/content";
import { queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export default async function Home({ searchParams }: { searchParams: Promise<Query> }) {
  const page = queryPage(await searchParams);
  const posts = await read<PostPage>(
    `/posts?featured=true&per=${SITE.home.perPage}&page=${page}`,
  );
  return posts ? <FeaturedFeed posts={posts} /> : <Unreachable />;
}
