import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "GTA Real Estate Leads API",
  description: "REST API for ingesting, filtering, and managing real estate leads.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, -apple-system, sans-serif",
          maxWidth: 720,
          margin: "3rem auto",
          padding: "0 1.25rem",
          lineHeight: 1.6,
          color: "#111827",
        }}
      >
        {children}
      </body>
    </html>
  );
}
