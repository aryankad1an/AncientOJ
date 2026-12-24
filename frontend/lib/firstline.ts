/** A compiler's report runs to a page; a row in a list has room for what it opens with. */
export const firstLine = (said: string | null | undefined) => said?.trim().split("\n")[0] ?? "";
