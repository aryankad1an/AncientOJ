import { Block, DefList, PageHead, TextLink } from "@/components/ui";
import { SITE } from "@/lib/content";

export const metadata = { title: "Info — AncientOJ" };

/** What the footer holds and a little more, for a phone, which has no footer. */
export default function InfoPage() {
  return (
    <main>
      <PageHead scene="slabs" title="Info" />
      <Block>
        <DefList
          rows={[
            ["About", <span key="about" className="plain">{SITE.description}</span>],
            ["Status", <TextLink key="status" href="/status">What is running</TextLink>],
            ["Code", <TextLink key="code" href={SITE.repo}>GitHub</TextLink>],
            ["Licence", SITE.licence],
            ["Copyright", `© ${new Date().getUTCFullYear()} ${SITE.name}`],
          ]}
        />
      </Block>
    </main>
  );
}
