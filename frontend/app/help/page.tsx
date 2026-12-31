import { HelpHome } from "@/components/help/HelpHome";

export const metadata = {
  title: "Help — AncientOJ",
  description: "How to solve a problem, what each verdict means, and how to set a problem of your own.",
};

export default function HelpIndex() {
  return <HelpHome />;
}
