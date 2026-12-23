import type { Metadata, Viewport } from 'next';
import './globals.css';
import './exam-mobile.css';

export const metadata: Metadata = {
  title: 'NexusProctor — Recruitment Coding Assessment & AI Proctoring Platform',
  description:
    'Multi-tenant enterprise SaaS for technical candidate screening, algorithmic coding assessments, isolated code execution, and AI proctoring audit.',
};

// The page shrinks when a phone's keyboard opens, so the keyboard does not cover what is being typed.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
