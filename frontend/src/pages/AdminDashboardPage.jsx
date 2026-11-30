import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'promocards', label: 'Promo Cards' },
  { id: 'events', label: 'Events' },
  { id: 'bookings', label: 'Bookings & Payments' },
  { id: 'users', label: 'Users' },
  { id: 'coupons', label: 'Coupons' },
  { id: 'checkin', label: 'Ticket Validation' },
  { id: 'support', label: 'Support & Logs' }
];

const AdminDashboardPage = () => {
  const { showToast } = useToast();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [promoCards, setPromoCards] = useState([]);
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [promos, setPromos] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Filters
  const [overviewRange, setOverviewRange] = useState({ dateFrom: '', dateTo: '' });
  const [bookingSearch, setBookingSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [userSearch, setUserSearch] = useState('');

  // Ticket Validation (Read-Only for Admin)
  const [qrToken, setQrToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [checkInHistory, setCheckInHistory] = useState([]);
  const scannerRef = useRef(null);

  // Forms
  const [editingCardId, setEditingCardId] = useState(null);
  const [cardForm, setCardForm] = useState({
    title: '',
    description: '',
    imageUrl: '',
    redirectUrl: '/',
    displayOrder: 0,
    startDate: '',
    expiryDate: '',
    isActive: true
  });

  const [editingEventId, setEditingEventId] = useState(null);
  const [eventForm, setEventForm] = useState({
    title: '',
    description: '',
    category: 'Concert',
    bookingType: 'seated',
    venue: '',
    city: '',
    date: '',
    showtime: '',
    imageUrl: '',
    rows: 4,
    cols: 8,
    totalTickets: 100,
    ticketPrice: 599,
    isFeatured: false
  });

  const [editingPromoId, setEditingPromoId] = useState(null);
  const [promoForm, setPromoForm] = useState({
    code: '',
    discountType: 'percent',
    discountValue: 15,
    maxDiscount: 300,
    minOrderAmount: 0,
    maxUses: 100,
    maxUsesPerUser: 1,
    expiresAt: '',
    isActive: true
  });

  const [announcement, setAnnouncement] = useState({ title: '', message: '' });

  const loadAll = async () => {
    try {
      const [ov, pc, ev, bk, us, cp, sp, lg, ch] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest('/api/admin/promo-cards'),
        apiRequest('/api/admin/events'),
        apiRequest('/api/admin/bookings'),
        apiRequest('/api/admin/users'),
        apiRequest('/api/bookings/promo'),
        apiRequest('/api/admin/support'),
        apiRequest('/api/admin/audit-logs'),
        apiRequest('/api/checkin/history')
      ]);
      setOverview(ov);
      setPromoCards(pc.cards || []);
      setEvents(ev.events || []);
      setBookings(bk.bookings || []);
      setUsers(us.users || []);
      setPromos(cp.promos || []);
      setSupportTickets(sp.tickets || []);
      setAuditLogs(lg.logs || []);
      setCheckInHistory(ch.history || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
    return () => stopCamera();
  }, []);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const submitValidateToken = async (rawValue) => {
    try {
      const res = await apiRequest('/api/tickets/validate', {
        method: 'POST',
        body: JSON.stringify({ qrToken: rawValue })
      });
      setValidationResult(res);
      setQrToken(res.booking?.qrToken || rawValue);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const startCameraScan = async () => {
    try {
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;
      setScanning(true);
      const onSuccess = async (decoded) => {
        await stopCamera();
        await submitValidateToken(decoded);
      };
      try {
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, onSuccess);
      } catch {
        const cams = await Html5Qrcode.getCameras();
        if (!cams?.length) throw new Error('No camera found');
        await scanner.start(cams[0].id, { fps: 10, qrbox: { width: 220, height: 220 } }, onSuccess);
      }
    } catch (err) {
      showToast(`Camera error: ${err?.message || err}`, 'error');
      await stopCamera();
    }
  };

  // --- Promo Card Handlers ---
  const handleSaveCard = async (e) => {
    e.preventDefault();
    try {
      if (editingCardId) {
        await apiRequest(`/api/admin/promo-cards/${editingCardId}`, {
          method: 'PUT',
          body: JSON.stringify(cardForm)
        });
        showToast('Promo card updated', 'success');
      } else {
        await apiRequest('/api/admin/promo-cards', {
          method: 'POST',
          body: JSON.stringify(cardForm)
        });
        showToast('Promo card created', 'success');
      }
      setEditingCardId(null);
      setCardForm({
        title: '',
        description: '',
        imageUrl: '',
        redirectUrl: '/',
        displayOrder: 0,
        startDate: '',
        expiryDate: '',
        isActive: true
      });
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteCard = async (id) => {
    try {
      await apiRequest(`/api/admin/promo-cards/${id}`, { method: 'DELETE' });
      showToast('Promo card deleted', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // --- Event Handlers ---
  const handleSaveEvent = async (e) => {
    e.preventDefault();
    try {
      if (editingEventId) {
        await apiRequest(`/api/events/${editingEventId}`, {
          method: 'PUT',
          body: JSON.stringify(eventForm)
        });
        showToast('Event updated', 'success');
      } else {
        await apiRequest('/api/events', {
          method: 'POST',
          body: JSON.stringify(eventForm)
        });
        showToast('Event published', 'success');
      }
      setEditingEventId(null);
      setEventForm({
        title: '',
        description: '',
        category: 'Concert',
        bookingType: 'seated',
        venue: '',
        city: '',
        date: '',
        showtime: '',
        imageUrl: '',
        rows: 4,
        cols: 8,
        totalTickets: 100,
        ticketPrice: 599,
        isFeatured: false
      });
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleToggleEventStatus = async (ev) => {
    const nextStatus = ev.status === 'published' ? 'draft' : 'published';
    try {
      await apiRequest(`/api/events/${ev._id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus })
      });
      showToast(`Event marked ${nextStatus}`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteEvent = async (id) => {
    try {
      await apiRequest(`/api/events/${id}`, { method: 'DELETE' });
      showToast('Event deleted', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // --- Bookings & Payments ---
  const fetchFilteredBookings = async () => {
    try {
      const params = new URLSearchParams();
      if (bookingSearch.trim()) params.set('q', bookingSearch.trim());
      if (paymentFilter) params.set('paymentStatus', paymentFilter);
      const data = await apiRequest(`/api/admin/bookings?${params.toString()}`);
      setBookings(data.bookings || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAdminCancelRefund = async (bookingId) => {
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      showToast('Booking cancelled / refunded', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReconcile = async (bookingId) => {
    try {
      const res = await apiRequest(`/api/admin/bookings/${bookingId}/reconcile`, { method: 'POST' });
      showToast(res.message, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const exportBookingsReport = (format = 'csv') => {
    const rows = [
      ['BookingID', 'Customer', 'Email', 'Event', 'Amount', 'PaymentStatus', 'BookingStatus', 'GatewayRef', 'Date'],
      ...bookings.map((b) => [
        b._id,
        b.user?.username || '',
        b.user?.email || '',
        b.event?.title || '',
        b.totalAmount,
        b.paymentStatus || b.status,
        b.status,
        b.razorpayPaymentId || '',
        new Date(b.createdAt).toLocaleString()
      ])
    ];
    const sep = format === 'xls' ? '\t' : ',';
    const content = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(sep)).join('\n');
    const blob = new Blob([content], {
      type: format === 'xls' ? 'application/vnd.ms-excel' : 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eventbook-report.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // --- Users ---
  const handleSearchUsers = async (e) => {
    e.preventDefault();
    const data = await apiRequest(`/api/admin/users?q=${encodeURIComponent(userSearch.trim())}`);
    setUsers(data.users || []);
  };

  const handleToggleUserActive = async (u) => {
    try {
      await apiRequest(`/api/admin/users/${u._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive })
      });
      showToast(`User ${u.isActive ? 'deactivated' : 'activated'}`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangeUserRole = async (u, nextRole) => {
    try {
      await apiRequest(`/api/admin/users/${u._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole })
      });
      showToast(`Role updated to ${nextRole}`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleViewUser = async (id) => {
    try {
      const data = await apiRequest(`/api/admin/users/${id}`);
      setSelectedUser(data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // --- Coupons ---
  const handleSavePromo = async (e) => {
    e.preventDefault();
    try {
      if (editingPromoId) {
        await apiRequest(`/api/admin/promos/${editingPromoId}`, {
          method: 'PUT',
          body: JSON.stringify(promoForm)
        });
        showToast('Coupon updated', 'success');
      } else {
        await apiRequest('/api/bookings/promo', { method: 'POST', body: JSON.stringify(promoForm) });
        showToast('Coupon created', 'success');
      }
      setEditingPromoId(null);
      setPromoForm({
        code: '',
        discountType: 'percent',
        discountValue: 15,
        maxDiscount: 300,
        minOrderAmount: 0,
        maxUses: 100,
        maxUsesPerUser: 1,
        expiresAt: '',
        isActive: true
      });
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleTogglePromoActive = async (p) => {
    try {
      await apiRequest(`/api/admin/promos/${p._id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !p.isActive })
      });
      showToast(`Coupon ${p.isActive ? 'deactivated' : 'activated'}`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeletePromo = async (id) => {
    try {
      await apiRequest(`/api/admin/promos/${id}`, { method: 'DELETE' });
      showToast('Coupon deleted', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // --- Support & Announcements ---
  const handleReplySupport = async (ticketId, adminReply, status) => {
    try {
      await apiRequest(`/api/admin/support/${ticketId}`, {
        method: 'PUT',
        body: JSON.stringify({ adminReply, status })
      });
      showToast('Support ticket updated', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/announcements', { method: 'POST', body: JSON.stringify(announcement) });
      showToast('Announcement sent to all users', 'success');
      setAnnouncement({ title: '', message: '' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const maxDaily = Math.max(1, ...(overview?.dailyRevenue || []).map((d) => d.revenue));

  return (
    <div className="container page">
      <div className="section-header">
        <div>
          <h1 className="section-title">Admin Control Center</h1>
          <p className="section-sub">Manage promo banners, events, payments, users, and check-ins</p>
        </div>
      </div>

      <div className="chip-row">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`chip ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && overview?.stats && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <input className="input" type="date" style={{ width: 155 }} value={overviewRange.dateFrom} onChange={(e) => setOverviewRange({ ...overviewRange, dateFrom: e.target.value })} />
              <input className="input" type="date" style={{ width: 155 }} value={overviewRange.dateTo} onChange={(e) => setOverviewRange({ ...overviewRange, dateTo: e.target.value })} />
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const params = new URLSearchParams();
                  if (overviewRange.dateFrom) params.set('dateFrom', overviewRange.dateFrom);
                  if (overviewRange.dateTo) params.set('dateTo', overviewRange.dateTo);
                  const data = await apiRequest(`/api/admin/overview?${params.toString()}`);
                  setOverview(data);
                }}
              >
                Apply Date Filter
              </button>
            </div>
            <button type="button" className="btn btn-outline" onClick={() => exportBookingsReport('csv')}>
              Download Analytics CSV
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 14 }}>
            {[
              ['Total Revenue', `₹${overview.stats.totalRevenue}`],
              ['Weekly Revenue', `₹${overview.stats.weeklyRevenue}`],
              ['Monthly Revenue', `₹${overview.stats.monthlyRevenue}`],
              ['Annual Revenue', `₹${overview.stats.annualRevenue}`],
              ['Total Bookings', overview.stats.totalBookings],
              ["Today's Bookings", overview.stats.todaysBookings],
              ['Payment Success Rate', `${overview.stats.paymentSuccessRate}%`],
              ['Cancellation Rate', `${overview.stats.cancellationRate}%`],
              ['Total Users', `${overview.stats.totalUsers} (+${overview.stats.newUsers30d} 30d)`],
              ['Total Events', overview.stats.totalEvents],
              ['Pending / Failed', `${overview.stats.pendingPayments} / ${overview.stats.failedPayments}`],
              ['Refunds', `${overview.stats.refundCount} (₹${overview.stats.refundAmount})`]
            ].map(([label, val]) => (
              <div key={label} className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: 4 }}>{val}</div>
              </div>
            ))}
          </div>

          {/* 7-Day Revenue Chart */}
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 16 }}>Last 7 Days Revenue</h3>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 150 }}>
              {(overview.dailyRevenue || []).map((d) => (
                <div key={d.date} style={{ flex: 1, textAlign: 'center' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                    ₹{d.revenue}
                  </div>
                  <div
                    style={{
                      height: `${Math.max(8, Math.round((d.revenue / maxDaily) * 100))}px`,
                      background: 'var(--primary)',
                      borderRadius: '6px 6px 0 0'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 6 }}>
                    {d.date.slice(5)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ marginBottom: 12 }}>Popular Events</h3>
              {(overview.popularEvents || []).map((ev) => (
                <div key={ev.eventId} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>{ev.title}</span>
                  <strong>₹{ev.revenue} ({ev.tickets} tix)</strong>
                </div>
              ))}
            </div>
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ marginBottom: 12 }}>Recent Registrations</h3>
              {(overview.recentRegistrations || []).map((u) => (
                <div key={u._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>{u.username} ({u.email})</span>
                  <span className="badge">{u.role}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROMO CARDS CRUD */}
      {tab === 'promocards' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>{editingCardId ? 'Edit Promo Card' : 'Add Promo Card'}</h3>
            <form onSubmit={handleSaveCard} style={{ display: 'grid', gap: 10 }}>
              <input className="input" placeholder="Banner Title" value={cardForm.title} onChange={(e) => setCardForm({ ...cardForm, title: e.target.value })} required />
              <input className="input" placeholder="Description" value={cardForm.description} onChange={(e) => setCardForm({ ...cardForm, description: e.target.value })} />
              <input className="input" placeholder="Image URL" value={cardForm.imageUrl} onChange={(e) => setCardForm({ ...cardForm, imageUrl: e.target.value })} required />
              <input className="input" placeholder="Redirect Link (e.g. /events/...)" value={cardForm.redirectUrl} onChange={(e) => setCardForm({ ...cardForm, redirectUrl: e.target.value })} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="number" placeholder="Order" value={cardForm.displayOrder} onChange={(e) => setCardForm({ ...cardForm, displayOrder: e.target.value })} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                  <input type="checkbox" checked={cardForm.isActive} onChange={(e) => setCardForm({ ...cardForm, isActive: e.target.checked })} /> Active
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="date" title="Start Date" value={cardForm.startDate} onChange={(e) => setCardForm({ ...cardForm, startDate: e.target.value })} />
                <input className="input" type="date" title="Expiry Date" value={cardForm.expiryDate} onChange={(e) => setCardForm({ ...cardForm, expiryDate: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-primary">{editingCardId ? 'Update Banner' : 'Publish Banner'}</button>
            </form>

            {cardForm.imageUrl && (
              <div className="promo-banner" style={{ height: 150, marginTop: 16, marginBottom: 0 }}>
                <img src={cardForm.imageUrl} alt="Preview" />
                <div className="promo-banner-overlay" style={{ padding: 14 }}>
                  <strong>{cardForm.title || 'Banner Preview'}</strong>
                  <span style={{ fontSize: '0.8rem' }}>{cardForm.description}</span>
                </div>
              </div>
            )}
          </div>

          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>Scheduled Banners ({promoCards.length})</h3>
            <div style={{ display: 'grid', gap: 12 }}>
              {promoCards.map((c) => (
                <div key={c._id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{c.title}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Order #{c.displayOrder} • {c.isActive ? 'Active' : 'Inactive'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={() => { setEditingCardId(c._id); setCardForm({ ...c, startDate: c.startDate?.slice(0, 10) || '', expiryDate: c.expiryDate?.slice(0, 10) || '' }); }}>Edit</button>
                    <button type="button" className="btn btn-danger" style={{ padding: '6px 10px' }} onClick={() => handleDeleteCard(c._id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EVENTS */}
      {tab === 'events' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>{editingEventId ? 'Edit Event' : 'Create Event'}</h3>
            <form onSubmit={handleSaveEvent} style={{ display: 'grid', gap: 10 }}>
              <input className="input" placeholder="Title" value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} required />
              <textarea className="input" placeholder="Description" rows={2} value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} required />
              <input className="input" placeholder="Poster Image URL" value={eventForm.imageUrl} onChange={(e) => setEventForm({ ...eventForm, imageUrl: e.target.value })} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="input" value={eventForm.category} onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}>
                  {['Concert', 'Conference', 'Workshop', 'Sports', 'Theater', 'Comedy', 'Other'].map((cat) => <option key={cat}>{cat}</option>)}
                </select>
                <select className="input" value={eventForm.bookingType} onChange={(e) => setEventForm({ ...eventForm, bookingType: e.target.value })} disabled={Boolean(editingEventId)}>
                  <option value="seated">Seat-Based</option>
                  <option value="general">General Admission</option>
                </select>
              </div>
              {eventForm.bookingType === 'general' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input className="input" type="number" placeholder="Total Tickets" value={eventForm.totalTickets} onChange={(e) => setEventForm({ ...eventForm, totalTickets: e.target.value })} />
                  <input className="input" type="number" placeholder="Price (₹)" value={eventForm.ticketPrice} onChange={(e) => setEventForm({ ...eventForm, ticketPrice: e.target.value })} />
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" placeholder="Venue" value={eventForm.venue} onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })} required />
                <input className="input" placeholder="City" value={eventForm.city} onChange={(e) => setEventForm({ ...eventForm, city: e.target.value })} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="datetime-local" value={eventForm.date} onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })} required />
                <input className="input" placeholder="Showtime (e.g. 7:30 PM)" value={eventForm.showtime} onChange={(e) => setEventForm({ ...eventForm, showtime: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-primary">{editingEventId ? 'Save Changes' : 'Publish Event'}</button>
            </form>
          </div>

          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>All Events ({events.length})</h3>
            <div style={{ display: 'grid', gap: 10 }}>
              {events.map((ev) => (
                <div key={ev._id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{ev.title}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {ev.city} • {ev.bookingType} • <span className="badge">{ev.status}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={() => { setEditingEventId(ev._id); setEventForm({ ...ev, date: ev.date?.slice(0, 16) || '' }); }}>Edit</button>
                    <button type="button" className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={() => handleToggleEventStatus(ev)}>{ev.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                    <button type="button" className="btn btn-danger" style={{ padding: '6px 10px' }} onClick={() => handleDeleteEvent(ev._id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BOOKINGS & PAYMENTS */}
      {tab === 'bookings' && (
        <div className="card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', marginBottom: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input className="input" style={{ width: 220 }} placeholder="Search ID, email, payment..." value={bookingSearch} onChange={(e) => setBookingSearch(e.target.value)} />
              <select className="input" style={{ width: 150 }} value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
                <option value="">All Payments</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </select>
              <button type="button" className="btn btn-primary" onClick={fetchFilteredBookings}>Filter</button>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-outline" onClick={() => exportBookingsReport('csv')}>Export CSV</button>
              <button type="button" className="btn btn-outline" onClick={() => exportBookingsReport('xls')}>Export Excel</button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: 8 }}>Booking / Txn</th>
                  <th style={{ padding: 8 }}>Customer</th>
                  <th style={{ padding: 8 }}>Event</th>
                  <th style={{ padding: 8 }}>Amount</th>
                  <th style={{ padding: 8 }}>Payment</th>
                  <th style={{ padding: 8 }}>Status</th>
                  <th style={{ padding: 8 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b._id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 8 }}>
                      <div><code>{b._id.slice(-8)}</code></div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{b.razorpayPaymentId || b.razorpayOrderId || '—'}</div>
                    </td>
                    <td style={{ padding: 8 }}>{b.user?.username} ({b.user?.email})</td>
                    <td style={{ padding: 8 }}>{b.event?.title}</td>
                    <td style={{ padding: 8 }}>₹{b.totalAmount}</td>
                    <td style={{ padding: 8 }}><span className="badge">{b.paymentStatus || b.status}</span></td>
                    <td style={{ padding: 8 }}>{b.status}</td>
                    <td style={{ padding: 8 }}>
                      {b.status === 'confirmed' && (
                        <button type="button" className="btn btn-danger" style={{ padding: '5px 10px', fontSize: '0.78rem' }} onClick={() => handleAdminCancelRefund(b._id)}>
                          Cancel / Refund
                        </button>
                      )}
                      {b.status === 'pending' && (
                        <button type="button" className="btn btn-outline" style={{ padding: '5px 10px', fontSize: '0.78rem' }} onClick={() => handleReconcile(b._id)}>
                          Reconcile
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: USERS */}
      {tab === 'users' && (
        <div className="card" style={{ padding: 22 }}>
          <form onSubmit={handleSearchUsers} style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
            <input className="input" style={{ maxWidth: 320 }} placeholder="Search users by name or email..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
            <button type="submit" className="btn btn-primary">Search</button>
          </form>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: 8 }}>User</th>
                  <th style={{ padding: 8 }}>Email</th>
                  <th style={{ padding: 8 }}>Role</th>
                  <th style={{ padding: 8 }}>Status</th>
                  <th style={{ padding: 8 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 8 }}>{u.username}</td>
                    <td style={{ padding: 8 }}>{u.email}</td>
                    <td style={{ padding: 8 }}><span className="badge">{u.role}</span></td>
                    <td style={{ padding: 8 }}>{u.isActive !== false ? 'Active' : 'Deactivated'}</td>
                    <td style={{ padding: 8, display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-outline" style={{ padding: '5px 9px', fontSize: '0.78rem' }} onClick={() => handleViewUser(u._id)}>Profile</button>
                      <select
                        className="input"
                        style={{ width: 130, padding: '4px 8px', fontSize: '0.78rem' }}
                        value={u.role}
                        onChange={(e) => handleChangeUserRole(u, e.target.value)}
                      >
                        <option value="user">user</option>
                        <option value="checkin_staff">checkin_staff</option>
                        <option value="admin">admin</option>
                      </select>
                      <button type="button" className="btn btn-danger" style={{ padding: '5px 9px', fontSize: '0.78rem' }} onClick={() => handleToggleUserActive(u)}>{u.isActive !== false ? 'Deactivate' : 'Activate'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selectedUser && (
            <div style={{ marginTop: 18, padding: 16, borderRadius: 10, background: 'var(--surface-muted)' }}>
              <strong>{selectedUser.user.username}</strong> ({selectedUser.user.email}) — {selectedUser.bookings.length} booking(s)
              <button type="button" className="btn btn-outline" style={{ marginLeft: 12, padding: '4px 10px' }} onClick={() => setSelectedUser(null)}>Close</button>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: COUPONS */}
      {tab === 'coupons' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>{editingPromoId ? 'Edit Coupon' : 'Create Promo Code'}</h3>
            <form onSubmit={handleSavePromo} style={{ display: 'grid', gap: 10 }}>
              <input className="input" placeholder="Code (e.g. EARLYBIRD20)" value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} required />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="input" value={promoForm.discountType} onChange={(e) => setPromoForm({ ...promoForm, discountType: e.target.value })}>
                  <option value="percent">Percent (%)</option>
                  <option value="flat">Flat (₹)</option>
                </select>
                <input className="input" type="number" placeholder="Value" value={promoForm.discountValue} onChange={(e) => setPromoForm({ ...promoForm, discountValue: e.target.value })} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="number" placeholder="Min Order (₹)" value={promoForm.minOrderAmount} onChange={(e) => setPromoForm({ ...promoForm, minOrderAmount: e.target.value })} />
                <input className="input" type="number" placeholder="Max Discount (₹)" value={promoForm.maxDiscount || ''} onChange={(e) => setPromoForm({ ...promoForm, maxDiscount: e.target.value })} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="input" type="number" placeholder="Max Total Uses" value={promoForm.maxUses} onChange={(e) => setPromoForm({ ...promoForm, maxUses: e.target.value })} />
                <input className="input" type="number" placeholder="Per-User Limit" value={promoForm.maxUsesPerUser} onChange={(e) => setPromoForm({ ...promoForm, maxUsesPerUser: e.target.value })} />
              </div>
              <input className="input" type="date" value={promoForm.expiresAt} onChange={(e) => setPromoForm({ ...promoForm, expiresAt: e.target.value })} required />
              <button type="submit" className="btn btn-primary">{editingPromoId ? 'Update Coupon' : 'Create Coupon'}</button>
            </form>
          </div>
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 14 }}>Coupons ({promos.length})</h3>
            <div style={{ display: 'grid', gap: 10 }}>
              {promos.map((p) => (
                <div key={p._id} style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <strong>{p.code}</strong> ({p.discountValue}{p.discountType === 'percent' ? '%' : '₹'})
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Used {p.usedCount}/{p.maxUses} • Per user: {p.maxUsesPerUser || 1} • {p.isActive ? 'Active' : 'Inactive'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-outline" style={{ padding: '5px 9px' }} onClick={() => { setEditingPromoId(p._id); setPromoForm({ ...p, expiresAt: p.expiresAt?.slice(0, 10) || '' }); }}>Edit</button>
                    <button type="button" className="btn btn-outline" style={{ padding: '5px 9px' }} onClick={() => handleTogglePromoActive(p)}>{p.isActive ? 'Pause' : 'Activate'}</button>
                    <button type="button" className="btn btn-danger" style={{ padding: '5px 9px' }} onClick={() => handleDeletePromo(p._id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: TICKET VALIDATION (READ-ONLY) */}
      {tab === 'checkin' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
            <div className="card" style={{ padding: 22 }}>
              <h3 style={{ marginBottom: 6 }}>Ticket Validation (Read-Only)</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                Admins can verify ticket validity only. Physical check-in is restricted to Check-In Staff.
              </p>
              <form onSubmit={(e) => { e.preventDefault(); submitValidateToken(qrToken); }} style={{ display: 'grid', gap: 10 }}>
                <input className="input" placeholder="Paste Ticket Code (EB-...)" value={qrToken} onChange={(e) => setQrToken(e.target.value)} required />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Validate Ticket</button>
                  <button type="button" className="btn btn-outline" onClick={scanning ? stopCamera : startCameraScan}>{scanning ? 'Stop Camera' : 'Scan QR'}</button>
                </div>
              </form>
              <div id="qr-reader" style={{ display: scanning ? 'block' : 'none', width: '100%', marginTop: 12, borderRadius: 10, overflow: 'hidden' }} />
            </div>

            <div className="card" style={{ padding: 22 }}>
              <h3 style={{ marginBottom: 14 }}>Validation Details</h3>
              {!validationResult ? (
                <p style={{ color: 'var(--text-muted)' }}>Scan or enter a ticket code to inspect its validity.</p>
              ) : (
                <div style={{ display: 'grid', gap: 6, fontSize: '0.88rem' }}>
                  <span className={`badge ${validationResult.validationStatus === 'VALID TICKET' ? 'badge-success' : 'badge-danger'}`} style={{ width: 'fit-content', marginBottom: 6 }}>
                    {validationResult.validationStatus}
                  </span>
                  {validationResult.booking && (
                    <>
                      <div><strong>Booking ID:</strong> <code>{validationResult.booking._id}</code></div>
                      <div><strong>Customer:</strong> {validationResult.booking.user?.username} ({validationResult.booking.user?.email})</div>
                      <div><strong>Event:</strong> {validationResult.booking.event?.title}</div>
                      <div><strong>Payment:</strong> {validationResult.booking.paymentStatus} (₹{validationResult.booking.totalAmount})</div>
                      <div><strong>Checked In:</strong> {validationResult.booking.isCheckedIn ? `Yes (${new Date(validationResult.booking.checkedInAt).toLocaleString()})` : 'No'}</div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: 22, overflowX: 'auto' }}>
            <h3 style={{ marginBottom: 12 }}>Check-In History ({checkInHistory.length})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: 8 }}>Ticket</th>
                  <th style={{ padding: 8 }}>Customer</th>
                  <th style={{ padding: 8 }}>Event</th>
                  <th style={{ padding: 8 }}>Staff</th>
                  <th style={{ padding: 8 }}>Time</th>
                </tr>
              </thead>
              <tbody>
                {checkInHistory.map((h) => (
                  <tr key={h._id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 8 }}><code>{h.qrToken}</code></td>
                    <td style={{ padding: 8 }}>{h.user?.username}</td>
                    <td style={{ padding: 8 }}>{h.event?.title}</td>
                    <td style={{ padding: 8 }}>{h.checkedInBy?.username || '—'}</td>
                    <td style={{ padding: 8 }}>{h.checkedInAt ? new Date(h.checkedInAt).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 8: SUPPORT, ANNOUNCEMENTS & AUDIT LOGS */}
      {tab === 'support' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 12 }}>Send Platform Announcement</h3>
            <form onSubmit={handleBroadcast} style={{ display: 'grid', gap: 10, maxWidth: 500 }}>
              <input className="input" placeholder="Announcement Title" value={announcement.title} onChange={(e) => setAnnouncement({ ...announcement, title: e.target.value })} required />
              <textarea className="input" placeholder="Message to all users..." rows={2} value={announcement.message} onChange={(e) => setAnnouncement({ ...announcement, message: e.target.value })} required />
              <button type="submit" className="btn btn-primary">Broadcast</button>
            </form>
          </div>

          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 12 }}>Support Tickets ({supportTickets.length})</h3>
            {supportTickets.map((t) => (
              <div key={t._id} style={{ padding: 12, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <strong>{t.subject}</strong> — {t.user?.email}
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>{t.message}</p>
                </div>
                <button type="button" className="btn btn-outline" onClick={() => handleReplySupport(t._id, 'Resolved by Admin', 'resolved')}>
                  Mark Resolved
                </button>
              </div>
            ))}
          </div>

          <div className="card" style={{ padding: 22 }}>
            <h3 style={{ marginBottom: 12 }}>Recent Audit Logs</h3>
            {auditLogs.slice(0, 15).map((log) => (
              <div key={log._id} style={{ fontSize: '0.84rem', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <strong>{log.action}</strong> ({log.targetType}) by {log.admin?.username} — {log.details}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboardPage;
