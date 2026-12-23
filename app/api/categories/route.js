// GET /api/categories: the fixed 21 Schedule C categories, in R35 order.
import { route, json } from '../../../lib/api/http.js';
import { CATEGORIES } from '../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async () => json({ categories: CATEGORIES }));
