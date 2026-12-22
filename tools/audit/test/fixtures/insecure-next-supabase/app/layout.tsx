export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />
        <script async src="https://www.googletagmanager.com/gtag/js?id=G-FAKE000000"></script>
        <script src="https://unpkg.com/some-widget@latest/dist/widget.js"></script>
      </head>
      <body>{children}</body>
    </html>
  );
}
