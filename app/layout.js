// The root layout. The frontend engineer builds the pages and components on top of it.

export const metadata = {
  title: 'QuickBucks',
  description: 'Card statements to a defensible Schedule C ledger.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
