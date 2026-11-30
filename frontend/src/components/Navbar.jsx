import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Ticket, Calendar, ShieldCheck, LogOut, LogIn, Sun, Moon, Bell, QrCode } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../api/client';

const Navbar = () => {
  const { user, logout } = useAuth();
  const socket = useSocket();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [theme, setTheme] = useState(() => localStorage.getItem('eb_theme') || 'light');
  const [notifications, setNotifications] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eb_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }
    apiRequest('/api/user/notifications')
      .then((data) => setNotifications(data.notifications || []))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!socket || !user) return;
    socket.emit('join-user', user.id);

    const onNotification = (notif) => {
      setNotifications((prev) => [notif, ...prev]);
      showToast(notif.title, 'info');
    };

    socket.on('notification', onNotification);
    return () => socket.off('notification', onNotification);
  }, [socket, user, showToast]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    await apiRequest('/api/user/notifications/read-all', { method: 'PATCH' }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <span className="brand-badge">
              <Ticket size={18} />
            </span>
            EventBook
          </Link>

          <nav className="nav-links desktop-only">
            <NavLink to="/" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Calendar size={16} /> Events
            </NavLink>

            {user && (
              <NavLink
                to="/my-tickets"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Ticket size={16} /> My Account
              </NavLink>
            )}

            {user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <ShieldCheck size={16} /> Admin
              </NavLink>
            )}

            {user?.role === 'checkin_staff' && (
              <NavLink
                to="/checkin"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <QrCode size={16} /> Check-In
              </NavLink>
            )}

            {user && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setBellOpen((o) => !o)}
                  title="Notifications"
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -4,
                        right: -4,
                        background: 'var(--primary)',
                        color: '#fff',
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        borderRadius: '999px',
                        padding: '1px 5px'
                      }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div
                    className="card"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 46,
                      width: 320,
                      maxHeight: 380,
                      overflowY: 'auto',
                      padding: 14,
                      zIndex: 60
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <strong style={{ fontSize: '0.9rem' }}>Notifications</strong>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? (
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No notifications yet.</p>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {notifications.slice(0, 10).map((n) => (
                          <div
                            key={n._id}
                            style={{
                              padding: 9,
                              borderRadius: 8,
                              background: n.isRead ? 'transparent' : 'var(--surface-muted)',
                              border: '1px solid var(--border)',
                              fontSize: '0.82rem'
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>{n.title}</div>
                            <div style={{ color: 'var(--text-muted)' }}>{n.message}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            {user ? (
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                <LogOut size={16} /> {user.username}
              </button>
            ) : (
              <Link to="/auth" className="btn btn-primary">
                <LogIn size={16} /> Sign In
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Mobile PWA Bottom Navigation */}
      <nav className="mobile-nav">
        <NavLink to="/" className={({ isActive }) => (isActive ? 'active' : '')}>
          <Calendar size={18} />
          <span>Events</span>
        </NavLink>
        {user && (
          <NavLink to="/my-tickets" className={({ isActive }) => (isActive ? 'active' : '')}>
            <Ticket size={18} />
            <span>Account</span>
          </NavLink>
        )}
        {user?.role === 'admin' && (
          <NavLink to="/admin" className={({ isActive }) => (isActive ? 'active' : '')}>
            <ShieldCheck size={18} />
            <span>Admin</span>
          </NavLink>
        )}
        {user?.role === 'checkin_staff' && (
          <NavLink to="/checkin" className={({ isActive }) => (isActive ? 'active' : '')}>
            <QrCode size={18} />
            <span>Check-In</span>
          </NavLink>
        )}
        <button type="button" onClick={toggleTheme}>
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          <span>Theme</span>
        </button>
        {user ? (
          <button type="button" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        ) : (
          <NavLink to="/auth" className={({ isActive }) => (isActive ? 'active' : '')}>
            <LogIn size={18} />
            <span>Sign In</span>
          </NavLink>
        )}
      </nav>
    </>
  );
};

export default Navbar;
