import "./globals.css";
export const metadata = { title: "Reachout: cold emails to Indian startup founders", description: "Find founders you have something in common with, and write an honest first email." };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
