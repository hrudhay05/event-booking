import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ticket, Heart, Bell, HelpCircle, User, CreditCard, Tag, LogOut } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import TicketPassCard from '../components/TicketPassCard';

const TABS = [
  { id: 'bookings', label: 'My Bookings', icon: Ticket },
  { id: 'payments', label: 'My Payments', icon: CreditCard },
  { id: 'wishlist', label: 'Wishlist', icon: Heart },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile & Security', icon: User },
  { id: 'support', label: 'Help & Support', icon: HelpCircle }
];

const UserDashboardPage = () => {
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('bookings');
  const [bookingFilter, setBookingFilter] = useState('upcoming');
  const [loading, setLoading] = useState(true);

  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [offers, setOffers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);

  // Forms
  const [profileForm, setProfileForm] = useState({ fullName: '', phone: '', avatarUrl: '', username: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [supportForm, setSupportForm] = useState({ subject: '', message: '' });

  const loadUserDashboard = async () => {
    setLoading(true);
    try {
      const [profRes, bookRes, offerRes, notifRes, supRes] = await Promise.all([
        apiRequest('/api/user/profile'),
        apiRequest('/api/bookings/my'),
        apiRequest('/api/user/offers'),
        apiRequest('/api/user/notifications'),
        apiRequest('/api/user/support')
      ]);

      setProfile(profRes.user);
      setProfileForm({
        username: profRes.user.username || '',
        fullName: profRes.user.fullName || '',
        phone: profRes.user.phone || '',
        avatarUrl: profRes.user.avatarUrl || ''
      });
      setBookings(bookRes.bookings || []);
      setOffers(offerRes.offers || []);
      setNotifications(notifRes.notifications || []);
      setSupportTickets(supRes.tickets || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUserDashboard();
  }, []);

  const handleCancel = async (bookingId) => {
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      showToast('Booking cancelled and refund initiated if applicable.', 'success');
      loadUserDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAvatarFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, WebP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 200;
        canvas.height = 200;
        const ctx = canvas.getContext('2d');
        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = (img.height - size) / 2;
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 200, 200);
        const compressed = canvas.toDataURL('image/jpeg', 0.8);
        setProfileForm((prev) => ({ ...prev, avatarUrl: compressed }));
        showToast('Photo ready — click Save Profile to apply', 'info');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/user/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm)
      });
      setProfile(res.user);
      showToast('Profile updated!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/user/password', {
        method: 'PUT',
        body: JSON.stringify(passwordForm)
      });
      setPasswordForm({ currentPassword: '', newPassword: '' });
      showToast('Password changed successfully!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemoveWishlist = async (eventId) => {
    try {
      await apiRequest(`/api/user/wishlist/${eventId}`, { method: 'POST' });
      showToast('Removed from wishlist', 'info');
      loadUserDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleMarkRead = async (id) => {
    await apiRequest(`/api/user/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
  };

  const handleSubmitSupport = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/user/support', {
        method: 'POST',
        body: JSON.stringify(supportForm)
      });
      setSupportForm({ subject: '', message: '' });
      showToast('Support ticket submitted!', 'success');
      loadUserDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const now = new Date();
  const filteredBookings = bookings.filter((b) => {
    const evDate = b.event?.date ? new Date(b.event.date) : now;
    if (bookingFilter === 'cancelled') {
      return b.status === 'cancelled' || b.status === 'refunded';
    }
    if (bookingFilter === 'previous') {
      return b.status === 'confirmed' && evDate < now;
    }
    return b.status === 'confirmed' && evDate >= now;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="container page">
      <div className="section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.username}
              style={{ width: 54, height: 54, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border-strong)' }}
            />
          ) : (
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: '50%',
                background: 'var(--primary)',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 800,
                fontSize: '1.2rem'
              }}
            >
              {(profile?.fullName || profile?.username || 'U')[0].toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="section-title">My Account</h1>
            <p className="section-sub">
              {profile?.fullName || profile?.username} • {profile?.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={async () => {
            await logout();
            navigate('/');
          }}
        >
          <LogOut size={16} /> Logout
        </button>
      </div>

      <div className="chip-row">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`chip ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14} /> {label}
            {id === 'notifications' && unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card" style={{ padding: 28 }}>
          <div className="skeleton" style={{ height: 24, width: '40%', marginBottom: 12 }} />
          <div className="skeleton" style={{ height: 80, width: '100%' }} />
        </div>
      ) : (
        <>
          {/* TAB 1: MY BOOKINGS */}
          {tab === 'bookings' && (
            <div>
              <div className="chip-row" style={{ marginBottom: 16 }}>
                {[
                  ['upcoming', 'Upcoming'],
                  ['previous', 'Previous'],
                  ['cancelled', 'Cancelled / Refunded']
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip ${bookingFilter === key ? 'active' : ''}`}
                    onClick={() => setBookingFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredBookings.length === 0 ? (
                <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
                  <p style={{ marginBottom: 12 }}>No {bookingFilter} bookings found.</p>
                  <Link to="/" className="btn btn-primary">Explore Events</Link>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 16 }}>
                  {filteredBookings.map((b) => (
                    <TicketPassCard key={b._id} booking={b} onCancel={handleCancel} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MY PAYMENTS */}
          {tab === 'payments' && (
            <div className="card" style={{ padding: 22, overflowX: 'auto' }}>
              <h3 style={{ marginBottom: 14 }}>Payment History</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: 8 }}>Transaction ID</th>
                    <th style={{ padding: 8 }}>Booking Ref</th>
                    <th style={{ padding: 8 }}>Event</th>
                    <th style={{ padding: 8 }}>Method</th>
                    <th style={{ padding: 8 }}>Amount</th>
                    <th style={{ padding: 8 }}>Status</th>
                    <th style={{ padding: 8 }}>Refund</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b._id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: 8 }}><code>{b.razorpayPaymentId || b.razorpayOrderId || '—'}</code></td>
                      <td style={{ padding: 8 }}><code>{b._id.slice(-8)}</code></td>
                      <td style={{ padding: 8 }}>{b.event?.title || 'Event'}</td>
                      <td style={{ padding: 8 }}>{b.paymentMethod || 'razorpay'}</td>
                      <td style={{ padding: 8 }}>₹{b.totalAmount}</td>
                      <td style={{ padding: 8 }}><span className="badge">{b.paymentStatus || b.status}</span></td>
                      <td style={{ padding: 8 }}>{b.refundAmount > 0 ? `₹${b.refundAmount} (Refunded)` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: WISHLIST */}
          {tab === 'wishlist' && (
            <div className="events-grid">
              {(profile?.wishlist || []).length === 0 ? (
                <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
                  No saved events yet. Open any event and click &ldquo;Save to Wishlist&rdquo;!
                </div>
              ) : (
                profile.wishlist.map((ev) => (
                  <div key={ev._id} className="card event-card">
                    <img
                      className="event-img"
                      src={ev.imageUrl || 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=900'}
                      alt={ev.title}
                    />
                    <div className="event-body">
                      <h3>{ev.title}</h3>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        {ev.venue}, {ev.city}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                        <Link to={`/events/${ev._id}`} className="btn btn-primary" style={{ flex: 1 }}>Book</Link>
                        <button type="button" className="btn btn-outline" onClick={() => handleRemoveWishlist(ev._id)}>Remove</button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: AVAILABLE OFFERS */}
          {tab === 'offers' && (
            <div className="events-grid">
              {offers.length === 0 ? (
                <div className="card" style={{ padding: 36, color: 'var(--text-muted)' }}>
                  No active promo offers right now.
                </div>
              ) : (
                offers.map((o) => (
                  <div key={o._id} className="card" style={{ padding: 20 }}>
                    <span className="badge badge-success" style={{ marginBottom: 8 }}>ACTIVE OFFER</span>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{o.code}</h3>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: '6px 0 12px' }}>
                      {o.discountType === 'percent' ? `${o.discountValue}% off` : `₹${o.discountValue} flat off`}
                      {o.minOrderAmount > 0 ? ` on orders above ₹${o.minOrderAmount}` : ''}
                    </p>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        navigator.clipboard?.writeText(o.code);
                        showToast(`Copied ${o.code}!`, 'success');
                      }}
                    >
                      Copy Code
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="card" style={{ padding: 22, display: 'grid', gap: 12 }}>
              <h3>Notifications &amp; Reminders</h3>
              {notifications.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>You&apos;re all caught up!</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n._id}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: n.isRead ? 'transparent' : 'var(--surface-muted)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10
                    }}
                  >
                    <div>
                      <strong>{n.title}</strong>
                      <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>{n.message}</p>
                    </div>
                    {!n.isRead && (
                      <button type="button" className="btn btn-outline" onClick={() => handleMarkRead(n._id)}>
                        Mark Read
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 6: PROFILE & SECURITY */}
          {tab === 'profile' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
              <div className="card" style={{ padding: 22 }}>
                <h3 style={{ marginBottom: 14 }}>Edit Profile</h3>
                <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                    {profileForm.avatarUrl ? (
                      <img
                        src={profileForm.avatarUrl}
                        alt="Avatar preview"
                        style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--border-strong)' }}
                      />
                    ) : (
                      <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--surface-muted)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>
                        {(profileForm.username || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
                      Upload Photo
                      <input type="file" accept="image/*" hidden onChange={handleAvatarFile} />
                    </label>
                  </div>
                  <input className="input" placeholder="Username" value={profileForm.username} onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })} />
                  <input className="input" placeholder="Full Name" value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} />
                  <input className="input" placeholder="Phone Number" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} />
                  <input className="input" placeholder="Or paste Profile Photo URL" value={profileForm.avatarUrl} onChange={(e) => setProfileForm({ ...profileForm, avatarUrl: e.target.value })} />
                  <button type="submit" className="btn btn-primary">Save Profile</button>
                </form>
              </div>

              <div className="card" style={{ padding: 22 }}>
                <h3 style={{ marginBottom: 14 }}>Change Password</h3>
                <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: 10 }}>
                  <input className="input" type="password" placeholder="Current Password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })} required />
                  <input className="input" type="password" placeholder="New Password (min 6 chars)" value={passwordForm.newPassword} onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })} required />
                  <button type="submit" className="btn btn-primary">Update Password</button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 7: HELP & SUPPORT */}
          {tab === 'support' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
              <div className="card" style={{ padding: 22 }}>
                <h3 style={{ marginBottom: 14 }}>Submit a Support Ticket</h3>
                <form onSubmit={handleSubmitSupport} style={{ display: 'grid', gap: 10 }}>
                  <input className="input" placeholder="Subject (e.g. Refund / Seat Issue)" value={supportForm.subject} onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })} required />
                  <textarea className="input" rows={3} placeholder="Describe your issue..." value={supportForm.message} onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })} required />
                  <button type="submit" className="btn btn-primary">Submit Ticket</button>
                </form>
              </div>

              <div className="card" style={{ padding: 22 }}>
                <h3 style={{ marginBottom: 14 }}>My Support Tickets</h3>
                {supportTickets.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>No support tickets submitted.</p>
                ) : (
                  supportTickets.map((t) => (
                    <div key={t._id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{t.subject}</strong>
                        <span className="badge">{t.status}</span>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{t.message}</p>
                      {t.adminReply && (
                        <p style={{ fontSize: '0.84rem', color: 'var(--success)', marginTop: 4 }}>
                          Admin: {t.adminReply}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default UserDashboardPage;
