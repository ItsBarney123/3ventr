import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://app-3ventr-budapest.tasty-dog-2354.chatgpt.site"),
  title: "3VENTR – budapesti eventek, neked",
  description: "Személyes budapesti eventajánló térképpel, részletes szűrőkkel és emlékezettel.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "3VENTR – budapesti eventek, neked",
    description: "Valódi budapesti eventek térképen, időpont, hely, érdeklődés és ár szerint.",
    url: "/",
    siteName: "3VENTR",
    locale: "hu_HU",
    type: "website",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hu">
      <body className="antialiased">{children}</body>
    </html>
  );
}
