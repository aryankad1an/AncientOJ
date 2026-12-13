import { FeaturedFeed } from "@/components/FeaturedFeed";
import { Unreachable } from "@/components/Unreachable";
import { SITE, type Post, type PostPage } from "@/lib/content";
import { queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export default async function Home({ searchParams }: { searchParams: Promise<Query> }) {
  const page = queryPage(await searchParams);
  const per = SITE.home.perPage;
  // the pins head the first page; asked for alongside it, not after
  const [posts, pins] = await Promise.all([
    read<PostPage>(`/posts?featured=true&per=${per}&page=${page}`),
    page === 1 ? read<PostPage<Post>>(`/posts?pinned=true&per=${per}`) : null,
  ]);
  return posts ? <FeaturedFeed posts={posts} pinned={pins?.items ?? []} /> : <Unreachable />;
}
