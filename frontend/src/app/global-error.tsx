'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: '#F6F4EF',
          color: '#0B111A',
          display: 'flex',
          minHeight: '100vh',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          margin: 0,
        }}
      >
        <div
          style={{
            maxWidth: '420px',
            width: '100%',
            background: '#FFFFFF',
            border: '1px solid #E2DDD2',
            borderRadius: '16px',
            padding: '32px',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: '22px', margin: '0 0 8px' }}>Coram encountered an error</h1>
          <p style={{ fontSize: '14px', color: '#5C626E', lineHeight: 1.5, margin: '0 0 24px' }}>
            Please reload the workspace. If this continues, contact your firm administrator.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              background: '#0B111A',
              color: '#FFFFFF',
              border: 0,
              borderRadius: '8px',
              padding: '10px 18px',
              fontSize: '14px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Reload Coram
          </button>
        </div>
      </body>
    </html>
  );
}
