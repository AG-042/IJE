import "./globals.css";
import "./dashboard.css";
import DashboardFrame from "./components/dashboard-frame";

export const metadata = {
  title: "IJE | Learn with direction",
  description: "A personalized learning journey for every goal.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body><DashboardFrame>{children}</DashboardFrame></body>
    </html>
  );
}
