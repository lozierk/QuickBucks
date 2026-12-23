// ExtractionError: a read that can't be trusted (R30).
// Thrown on a cut-off, refused, unreadable or empty model reply, or a page the
// model didn't account for. The message is user-facing, and the caller prefixes
// it with the file name, for example:
//   "Reading failed for northgate_jan_2026.pdf: " + error.message
// No rows are ever returned alongside it.

export class ExtractionError extends Error {
  constructor(message, { code = 'reading_failed', pages = null } = {}) {
    super(message);
    this.name = 'ExtractionError';
    this.code = code;
    this.pages = pages;
  }
}
