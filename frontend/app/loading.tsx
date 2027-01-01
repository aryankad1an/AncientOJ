import { Loading } from "@/components/ui/Loading";

/** The destination is on its way; the shared masthead and footer stay in place. */
export default function PageLoading() {
  return (
    <main className="shelf">
      <Loading label="Loading page" />
    </main>
  );
}
