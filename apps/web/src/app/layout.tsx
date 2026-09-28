import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'NexusProctor — Recruitment Coding Assessment & AI Proctoring Platform',
  description:
    'Multi-tenant enterprise SaaS for technical candidate screening, algorithmic coding assessments, isolated code execution, and AI proctoring audit.',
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
