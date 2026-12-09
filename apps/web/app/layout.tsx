import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Multi-user Workflow Automation Platform',
  description: 'Build useful automations with a little guidance and Google Gemini.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
