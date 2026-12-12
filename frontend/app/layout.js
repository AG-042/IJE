import "./globals.css";
import "./dashboard.css";
import "./design.css";
import { themeBootstrap } from "./components/theme-preference";
import DashboardFrame from "./components/dashboard-frame";

export const metadata = {
  title: "IJE | Learn with direction",
  description: "A personalized learning journey for every goal.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body><DashboardFrame pilot={process.env.IJE_INVITE_ONLY === "1"}>{children}</DashboardFrame></body>
    </html>
  );
}
