import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './responsive.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('Coursewise render failed:', error);
  }

  render() {
    if (this.state.failed) {
      return <main style={{ minHeight: '100dvh', display: 'grid', placeContent: 'center', padding: 24, background: '#fafbf8', color: '#34492f', fontFamily: 'sans-serif' }}>
        <section style={{ maxWidth: 440, padding: 28, background: '#fff', border: '1px solid #e3e8db', borderRadius: 12 }}>
          <h1 style={{ fontSize: 22 }}>Your answer is safe.</h1>
          <p style={{ lineHeight: 1.7, color: '#718064' }}>The page hit a display error. Reload Coursewise to restore your workspace and conversation.</p>
          <button onClick={() => window.location.reload()} style={{ padding: '12px 16px', borderRadius: 7, background: '#31553b', color: '#fff', cursor: 'pointer' }}>Reload workspace</button>
        </section>
      </main>;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(<React.StrictMode><AppErrorBoundary><App /></AppErrorBoundary></React.StrictMode>);
