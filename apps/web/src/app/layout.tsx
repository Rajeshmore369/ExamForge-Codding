import type { Metadata, Viewport } from 'next';
import './globals.css';
import './exam-mobile.css';

export const metadata: Metadata = {
  title: 'ExamForge',
  description:
    'Online multiple choice and coding exams, watched by camera.',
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
