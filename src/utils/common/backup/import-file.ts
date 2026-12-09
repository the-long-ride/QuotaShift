/** Both native-picker and dropped files use the same encrypted import checks. */
export function importSelectionError(files: readonly Pick<File, "name" | "size">[]): string | null {
  if (files.length !== 1) return "Choose exactly one file.";
  const file = files[0];
  if (!/\.(json|enc)$/i.test(file.name)) return "Choose a .json or .enc backup file.";
  if (file.size === 0) return "The selected file is empty.";
  return null;
}

/** Check only the outer encrypted envelope; authenticated decryption happens later. */
export async function readEncryptedImportFile(file: Pick<File, "text">): Promise<string> {
  let content: string;
  try {
    content = await file.text();
  } catch {
    throw new Error("Could not read the selected file. Choose it again.");
  }

  try {
    const bundle: unknown = JSON.parse(content);
    if (bundle !== null && typeof bundle === "object" && !Array.isArray(bundle)) {
      const fields = bundle as Record<string, unknown>;
      if (
        ["salt", "iv", "data"].every((key) => {
          const value = fields[key];
          return typeof value === "string" && value.length > 0;
        })
      ) {
        return content;
      }
    }
  } catch {
    // Do not expose file contents or parser errors in UI logs.
  }
  throw new Error("This is not an encrypted QuotaShift backup file.");
}
