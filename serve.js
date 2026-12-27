const port = 8765;
Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    // Try dist/ first (deployable build output), then project root.
    for (const base of ["./dist", "."]) {
      const file = Bun.file(base + p);
      if (await file.exists()) return new Response(file);
    }
    return new Response("not found", { status: 404 });
  },
});
console.log("serving on", port);
