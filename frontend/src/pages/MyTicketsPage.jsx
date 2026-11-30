import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import TicketPassCard from '../components/TicketPassCard';

const MyTicketsPage = () => {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const loadBookings = () => {
    setLoading(true);
    apiRequest('/api/bookings/my')
      .then((data) => setBookings(data.bookings || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const handleCancel = async (bookingId) => {
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      showToast('Booking cancelled and seats released.', 'success');
      loadBookings();
    } catch (err) {
      setError(err.message);
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="container page">
      <h1 className="section-title" style={{ marginBottom: 20 }}>My Tickets</h1>
      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div style={{ display: 'grid', gap: 16 }}>
          {[1, 2].map((n) => (
            <div key={n} className="card" style={{ padding: 22, display: 'grid', gap: 10 }}>
              <div className="skeleton" style={{ height: 20, width: '30%' }} />
              <div className="skeleton" style={{ height: 24, width: '60%' }} />
              <div className="skeleton" style={{ height: 54, width: '100%' }} />
            </div>
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          <Ticket size={32} style={{ marginBottom: 10, opacity: 0.6 }} />
          <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
            No tickets booked yet
          </div>
          <Link to="/" className="btn btn-primary">
            Explore Events
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          {bookings.map((booking) => (
            <TicketPassCard key={booking._id} booking={booking} onCancel={handleCancel} />
          ))}
        </div>
      )}
    </div>
  );
};

export default MyTicketsPage;
