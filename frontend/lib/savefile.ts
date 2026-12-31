/** Hands the reader a file made on the page, to keep under `name`. */
export function saveFile(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // the browser may take its time to read it
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
