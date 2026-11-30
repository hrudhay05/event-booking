import React from 'react';

/**
 * Class-based Error Boundary to catch unexpected UI errors gracefully.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Something went wrong.'
    };
  }

  componentDidCatch(error, info) {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="container page">
          <div className="card" style={{ padding: 32, textAlign: 'center' }}>
            <h2 style={{ marginBottom: 10 }}>Oops, something went wrong</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
              {this.state.errorMessage}
            </p>
            <button className="btn btn-primary" onClick={this.handleReload}>
              Return Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
