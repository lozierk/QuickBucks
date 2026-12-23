// GET /api/statements/{id}: one statement's full record, with reading progress and the
// checks recomputed from its current rows (R29, R31, US-08, US-11, US-31).
import { route, json } from '../../../../lib/api/http.js';
import { statementRecord } from '../../../../lib/api/statements.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, params }) => json(await statementRecord(user.id, params.id)));
