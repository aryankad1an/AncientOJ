import { Loading } from "@/components/ui/Loading";

/** Feed-only streaming: detail routes must resolve notFound before sending a response. */
export default function PageLoading() {
  return (
    <main className="shelf">
      <Loading label="Loading page" />
    </main>
  );
}
