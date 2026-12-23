// vendorKey: the one shared way to compare vendor names (R9, L16).
// Rules match on it, and the eval's vendor-cleanup score uses it (imported, not copied).
//
// Lowercase, accents removed, "&" turned into "and", every other punctuation
// mark turned into a space, runs of spaces collapsed, ends trimmed.
// "Google-Ads" -> "google ads". "Barnes & Noble" -> "barnes and noble".

export function vendorKey(name) {
  if (name == null) return '';
  return String(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents left over after NFKD
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ') // anything that isn't a letter or digit becomes a space
    .replace(/\s+/g, ' ')
    .trim();
}
