export default function HomePage() {
  return (
    <main>
      <h1>GTA Real Estate Leads API</h1>
      <p>
        REST API for ingesting and managing real estate leads. All{" "}
        <code>/api/leads</code> endpoints require a valid{" "}
        <code>x-api-key</code> request header.
      </p>
      <h2>Endpoints</h2>
      <ul>
        <li>
          <code>POST /api/leads</code> — Create a new lead
        </li>
        <li>
          <code>GET /api/leads</code> — List leads (filter by{" "}
          <code>status</code> / <code>source</code>, cursor or page pagination)
        </li>
        <li>
          <code>GET /api/leads/:id</code> — Get a single lead with note history
        </li>
        <li>
          <code>PATCH /api/leads/:id</code> — Update status and/or append a note
        </li>
        <li>
          <code>GET /api/health</code> — Service health check
        </li>
      </ul>
    </main>
  );
}
