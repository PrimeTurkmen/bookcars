/**
 * The contract PDFs use pdf-lib's built-in Helvetica, which can only draw WinAnsi
 * (Latin) characters and THROWS on anything else. Staff names in the CRM are Cyrillic
 * and customers can be saved in any script, so every string goes through pdfSafe()
 * before it is drawn: Cyrillic is transliterated, everything else unsupported becomes "?".
 */
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

export function pdfSafe(value: string | null | undefined): string {
  if (!value) return "";
  let out = "";
  for (const ch of value.normalize("NFC")) {
    const lower = ch.toLowerCase();
    if (lower in CYRILLIC) {
      const latin = CYRILLIC[lower];
      out += ch === lower ? latin : latin.charAt(0).toUpperCase() + latin.slice(1);
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) out += ch;
    else if (code === 0x2019 || code === 0x2018) out += "'";
    else if (code === 0x2013 || code === 0x2014) out += "-";
    else if (code === 0x202f || code === 0x2009 || code === 0x09 || code === 0x0a) out += " ";
    else out += "?";
  }
  return out.replace(/\s+/g, " ").trim();
}
