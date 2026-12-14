export function PageFallback() {
  return (
    <div
      aria-busy="true"
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        background: '#1B3B2B',
      }}
    />
  );
}

/** Shown for a route whose page file has not been written yet (development only). */
export function NotBuilt({ name }: { name: string }) {
  return (
    <div style={{ maxWidth: 480, margin: '0 auto', minHeight: '100dvh', background: '#F7F2E6', padding: 24, fontFamily: 'Prompt, sans-serif' }}>
      <h1 style={{ fontSize: 22 }}>…</h1>
      <p style={{ color: '#55685C' }}>{name}</p>
    </div>
  );
}
