import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const AuthPage = () => {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isRegister) {
        await register(username, email, password);
      } else {
        await login(email, password);
      }
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setIsRegister(false);
    setEmail(demoEmail);
    setPassword('password123');
  };

  return (
    <div className="container page" style={{ maxWidth: 430 }}>
      <div className="card" style={{ padding: 28 }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: 4 }}>
          {isRegister ? 'Create account' : 'Sign in to EventBook'}
        </h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 20 }}>
          {isRegister ? 'Register to book tickets and view passes' : 'Access your bookings and seat selection'}
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          {isRegister && (
            <input
              className="input"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          )}
          <input
            className="input"
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="input"
            type="password"
            placeholder="Password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Please wait...' : isRegister ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        {!isRegister && (
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 8 }}>
              Demo accounts:
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                onClick={() => fillDemo('user@eventbook.com')}
              >
                User
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                onClick={() => fillDemo('staff@eventbook.com')}
              >
                Staff
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                onClick={() => fillDemo('admin@eventbook.com')}
              >
                Admin
              </button>
            </div>
          </div>
        )}

        <div style={{ marginTop: 18, textAlign: 'center', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button
            type="button"
            style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontWeight: 700 }}
            onClick={() => setIsRegister((prev) => !prev)}
          >
            {isRegister ? 'Sign In' : 'Register'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AuthPage;
