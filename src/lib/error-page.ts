const ERROR_ID = /^[0-9a-f]{8}$/;

// Plain HTML so the page still renders when Astro rendering is what failed; inline CSS only, no scripts or assets.
export function renderErrorPage(errorId: string): string {
  const reference = ERROR_ID.test(errorId) ? `<p>Reference: <code>${errorId}</code></p>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Something went wrong</title>
<style>
body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#111;line-height:1.5}
code{background:#f3f4f6;padding:.1rem .35rem;border-radius:.25rem}
</style>
</head>
<body>
<h1>Something went wrong</h1>
<p>An unexpected error occurred. Please try again.</p>
${reference}
<p><a href="/dashboard">Back to the dashboard</a></p>
</body>
</html>
`;
}
