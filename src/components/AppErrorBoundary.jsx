import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { recordFrontendError, resolveFrontendErrors } from '../services/errorMonitor';

export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi gangguan saat merender halaman.',
    };
  }

  componentDidCatch(error, errorInfo) {
    recordFrontendError({
      source: 'frontend',
      severity: 'error',
      module: 'ReactBoundary',
      code: error?.name || 'RENDER_EXCEPTION',
      message: error?.message || 'React component crash',
      detail: [errorInfo?.componentStack || '', error?.stack || ''].filter(Boolean).join('\n'),
      route: typeof window !== 'undefined' ? window.location.pathname : '',
    });
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="main-content" style={{ padding: '72px 24px' }}>
        <div
          style={{
            maxWidth: '540px',
            margin: '0 auto',
            padding: '28px',
            borderRadius: '14px',
            background: 'var(--surface-warm)',
            border: '1px solid var(--rule-strong)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-terracotta)' }}>
            <AlertTriangle size={20} aria-hidden="true" />
            <h1 style={{ fontSize: '1.5rem', lineHeight: 1.2 }}>Terjadi Kesalahan Tampilan</h1>
          </div>
          <p style={{ marginTop: '12px', color: 'var(--ink-secondary)', lineHeight: 1.6, fontSize: '0.92rem' }}>
            Error telah dicatat otomatis ke monitor sistem Admin Dashboard. Silakan muat ulang halaman untuk melanjutkan.
          </p>
          <pre
            className="mono"
            style={{
              marginTop: '14px',
              padding: '12px',
              borderRadius: '8px',
              background: 'var(--surface-base)',
              border: '1px solid var(--rule-hairline)',
              fontSize: '0.78rem',
              color: 'var(--accent-terracotta)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {this.state.errorMessage}
          </pre>
          <div style={{ display: 'flex', gap: '10px', marginTop: '18px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="action-primary"
              onClick={() => window.location.reload()}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Muat Ulang Halaman</span>
            </button>
            <button
              type="button"
              className="action-outline"
              onClick={() => {
                resolveFrontendErrors({ source: 'frontend', module: 'ReactBoundary' });
                window.history.pushState({}, '', '/');
                this.setState({ hasError: false, errorMessage: '' });
              }}
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </main>
    );
  }
}
