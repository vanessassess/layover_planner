/* Temporary home while the prototype screens are rebuilt as React components (next phase).
   The clickable prototype is served unchanged at /prototype.html. */
export default function Home() {
  return (
    <main style={{ maxWidth: 560, margin: '15vh auto', padding: '0 24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <h1>GateAway</h1>
      <p>Is leaving Schiphol worth it on your layover? The new app is being built.</p>
      <p>
        <a href="/prototype.html">Open the clickable prototype</a>
      </p>
    </main>
  );
}
