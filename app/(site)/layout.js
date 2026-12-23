// Layout for every page. The "(site)" folder is a route group: it adds no segment to
// any address, so pages stay at /login, /signup, /auth/callback, /review and /ledger.
// It exists so the stylesheet and the session provider load without editing the
// backend-owned root layout.

import './site.css';
import Providers from '../providers.js';

export default function SiteLayout({ children }) {
  return <Providers>{children}</Providers>;
}
