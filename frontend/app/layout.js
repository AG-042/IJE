import "./globals.css";

export const metadata = {
  title: "IJE | Learn with direction",
  description: "A personalized learning journey for every goal.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
