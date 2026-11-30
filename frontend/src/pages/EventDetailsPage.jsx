import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Calendar, MapPin, Lock, CreditCard, Bell, ArrowLeft, Heart, Share2, Users } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import SeatMap from '../components/SeatMap';

const EventDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const socket = useSocket();
  const { showToast } = useToast();

  const [event, setEvent] = useState(null);
  const [selectedSeatIds, setSelectedSeatIds] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [lockExpiresAt, setLockExpiresAt] = useState(null);
  const [queueState, setQueueState] = useState({ admitted: true, position: 0, totalWaiting: 0 });
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    apiRequest(`/api/events/${id}`)
      .then((data) => setEvent(data.event))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!socket || !id) return;

    socket.emit('join-event', id);
    const handleSeatsUpdated = (payload) => {
      if (String(payload.eventId) === String(id)) {
        setEvent((prev) => (prev ? { ...prev, seats: payload.seats } : prev));
      }
    };
    const handleTicketsUpdated = (payload) => {
      if (String(payload.eventId) === String(id)) {
        setEvent((prev) => (prev ? { ...prev, availableTickets: payload.availableTickets } : prev));
      }
    };
    const handleQueueStatus = (status) => {
      setQueueState((prev) => {
        if (!prev.admitted && status.admitted) {
          showToast("It's your turn! You can now select your seats.", 'success');
        }
        return status;
      });
    };

    socket.on('seats-updated', handleSeatsUpdated);
    socket.on('tickets-updated', handleTicketsUpdated);
    socket.on('queue-status', handleQueueStatus);
    return () => {
      socket.emit('leave-event', id);
      socket.off('seats-updated', handleSeatsUpdated);
      socket.off('tickets-updated', handleTicketsUpdated);
      socket.off('queue-status', handleQueueStatus);
    };
  }, [socket, id]);

  const isGeneral = event?.bookingType === 'general';

  const handleToggleSeat = (seat) => {
    setError('');
    setAppliedPromo(null);

    if (selectedSeatIds.includes(seat._id)) {
      setSelectedSeatIds((prev) => prev.filter((sid) => sid !== seat._id));
      return;
    }

    if (selectedSeatIds.length >= 6) {
      showToast('You can lock at most 6 seats per event', 'error');
      return;
    }

    setSelectedSeatIds((prev) => [...prev, seat._id]);
  };

  const selectedSeats = (event?.seats || []).filter((s) => selectedSeatIds.includes(s._id));
  const subtotal = isGeneral
    ? quantity * (event?.ticketPrice || 0)
    : selectedSeats.reduce((sum, s) => sum + s.price, 0);
  const discountAmount = appliedPromo ? appliedPromo.discountAmount : 0;
  const totalAmount = Math.max(0, subtotal - discountAmount);
  const availableCount = isGeneral
    ? event?.availableTickets || 0
    : (event?.seats || []).filter((s) => s.status === 'available').length;

  const handleApplyPromo = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!promoCode.trim() || subtotal <= 0) return;

    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/api/bookings/promo/validate', {
        method: 'POST',
        body: JSON.stringify({ code: promoCode.trim(), subtotal })
      });
      setAppliedPromo(res);
      setMessage(`Promo ${res.promoCode} applied: saved ₹${res.discountAmount}!`);
      showToast(`Promo ${res.promoCode} applied (-₹${res.discountAmount})`, 'success');
    } catch (err) {
      setAppliedPromo(null);
      setError(err.message);
      showToast(err.message, 'error');
    }
  };

  const handleLockAndPay = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!isGeneral && selectedSeatIds.length === 0) return;
    if (isGeneral && (quantity < 1 || availableCount < quantity)) return;

    setBusy(true);
    setError('');
    setMessage('');

    try {
      if (!isGeneral) {
        const lockRes = await apiRequest(`/api/events/${id}/lock`, {
          method: 'POST',
          body: JSON.stringify({ seatIds: selectedSeatIds })
        });
        setLockExpiresAt(lockRes.lockExpiresAt);
      }

      const orderRes = await apiRequest('/api/bookings/create-order', {
        method: 'POST',
        body: JSON.stringify({
          eventId: id,
          seatIds: isGeneral ? [] : selectedSeatIds,
          quantity: isGeneral ? quantity : selectedSeatIds.length,
          promoCode: appliedPromo?.promoCode || null
        })
      });

      if (orderRes.demoMode) {
        await apiRequest('/api/bookings/verify-payment', {
          method: 'POST',
          body: JSON.stringify({
            razorpay_order_id: orderRes.order.id,
            razorpay_payment_id: `pay_demo_${Date.now()}`,
            demoMode: true
          })
        });
        navigate('/my-tickets');
        return;
      }

      if (!window.Razorpay) {
        throw new Error('Razorpay SDK failed to load. Please refresh and try again.');
      }

      const options = {
        key: orderRes.keyId,
        amount: orderRes.order.amount,
        currency: orderRes.order.currency,
        name: 'EventBook',
        description: isGeneral
          ? `${event.title} (${quantity} General Admission)`
          : `${event.title} (${selectedSeats.map((s) => s.seatNumber).join(', ')})`,
        order_id: orderRes.order.id,
        prefill: {
          name: user.username,
          email: user.email
        },
        theme: { color: '#e11d48' },
        handler: async (response) => {
          try {
            await apiRequest('/api/bookings/verify-payment', {
              method: 'POST',
              body: JSON.stringify(response)
            });
            navigate('/my-tickets');
          } catch (verifyErr) {
            setError(verifyErr.message);
            showToast(verifyErr.message, 'error');
          }
        },
        modal: {
          ondismiss: async () => {
            await apiRequest('/api/bookings/payment-failed', {
              method: 'POST',
              body: JSON.stringify({
                bookingId: orderRes.bookingId,
                reason: 'Checkout closed before completing payment'
              })
            }).catch(() => {});
            setLockExpiresAt(null);
            setSelectedSeatIds([]);
            showToast('Checkout cancelled and seats released.', 'info');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (resp) => {
        const reason = resp?.error?.description || 'Payment failed';
        await apiRequest('/api/bookings/payment-failed', {
          method: 'POST',
          body: JSON.stringify({ bookingId: orderRes.bookingId, reason })
        }).catch(() => {});
        setLockExpiresAt(null);
        setSelectedSeatIds([]);
        showToast(reason, 'error');
      });
      rzp.open();
    } catch (err) {
      setError(err.message);
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    try {
      const res = await apiRequest(`/api/bookings/waitlist/${id}`, { method: 'POST' });
      setMessage(res.message);
      showToast(res.message, 'success');
    } catch (err) {
      setError(err.message);
      showToast(err.message, 'error');
    }
  };

  const handleToggleWishlist = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    try {
      const res = await apiRequest(`/api/user/wishlist/${id}`, { method: 'POST' });
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleShareEvent = async () => {
    const shareData = {
      title: event?.title || 'EventBook Event',
      text: `Check out ${event?.title} at ${event?.venue}, ${event?.city}!`,
      url: window.location.href
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        showToast('Event link copied to clipboard!', 'success');
      }
    } catch {
      // User dismissed native share sheet
    }
  };

  if (loading) return <div className="container page">Loading event...</div>;
  if (!event) return <div className="container page">Event not found.</div>;

  return (
    <div className="container page">
      <button
        type="button"
        className="btn btn-outline"
        style={{ marginBottom: 16, padding: '8px 14px' }}
        onClick={() => navigate('/')}
      >
        <ArrowLeft size={16} /> Back
      </button>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="card" style={{ overflow: 'hidden', marginBottom: 22 }}>
        {event.imageUrl && (
          <img
            src={event.imageUrl}
            alt={event.title}
            style={{ width: '100%', height: 220, objectFit: 'cover', display: 'block' }}
          />
        )}
        <div style={{ padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span className="badge">{event.category}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-outline" style={{ padding: '6px 12px' }} onClick={handleShareEvent}>
                <Share2 size={15} /> Share
              </button>
              <button type="button" className="btn btn-outline" style={{ padding: '6px 12px' }} onClick={handleToggleWishlist}>
                <Heart size={15} /> Save
              </button>
            </div>
          </div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 800, marginBottom: 8 }}>
            {event.title}
          </h1>
          <p style={{ color: 'var(--text-muted)', marginBottom: 14 }}>{event.description}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={15} /> {new Date(event.date).toLocaleDateString()}
              {event.showtime ? ` • ${event.showtime}` : ` • ${new Date(event.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <MapPin size={15} /> {event.venue}, {event.city}
            </span>
          </div>
        </div>
      </div>

      {!queueState.admitted ? (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>
          <Users size={36} color="var(--primary)" style={{ marginBottom: 12 }} />
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 8 }}>
            You are in the Virtual Waiting Room
          </h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>
            High demand right now! Keep this tab open—you will enter automatically when a spot opens.
          </p>
          <div className="badge" style={{ fontSize: '1rem', padding: '8px 18px' }}>
            Queue Position: #{queueState.position} of {queueState.totalWaiting}
          </div>
        </div>
      ) : isGeneral ? (
        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
            <div>
              <span className="badge" style={{ marginBottom: 8 }}>General Admission</span>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Select Number of Tickets</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                ₹{event.ticketPrice} per ticket • {availableCount} tickets remaining
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={quantity <= 1}
                onClick={() => {
                  setAppliedPromo(null);
                  setQuantity((q) => Math.max(1, q - 1));
                }}
              >
                -
              </button>
              <span style={{ fontSize: '1.25rem', fontWeight: 800, minWidth: 28, textAlign: 'center' }}>
                {quantity}
              </span>
              <button
                type="button"
                className="btn btn-outline"
                disabled={quantity >= Math.min(6, availableCount)}
                onClick={() => {
                  setAppliedPromo(null);
                  setQuantity((q) => Math.min(6, availableCount, q + 1));
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      ) : (
        <SeatMap
          seats={event.seats}
          selectedSeatIds={selectedSeatIds}
          currentUserId={user?.id}
          lockExpiresAt={lockExpiresAt}
          onToggleSeat={handleToggleSeat}
        />
      )}

      <div
        className="card"
        style={{
          marginTop: 20,
          padding: 20,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16
        }}
      >
        <div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isGeneral ? 'Tickets: ' : 'Selected Seats: '}
            <strong style={{ color: 'var(--ink)' }}>
              {isGeneral
                ? `${quantity} × General Admission`
                : selectedSeats.length > 0
                  ? selectedSeats.map((s) => s.seatNumber).join(', ')
                  : 'None'}
            </strong>
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: 2 }}>
            ₹{totalAmount}
            {discountAmount > 0 && (
              <span style={{ fontSize: '0.84rem', color: 'var(--success)', marginLeft: 8 }}>
                (Saved ₹{discountAmount})
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <input
            className="input"
            style={{ width: 150 }}
            placeholder="Promo code"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            disabled={!isGeneral && selectedSeatIds.length === 0}
          />
          <button
            type="button"
            className="btn btn-outline"
            disabled={(!isGeneral && selectedSeatIds.length === 0) || !promoCode.trim()}
            onClick={handleApplyPromo}
          >
            Apply
          </button>
          {availableCount === 0 && (
            <button type="button" className="btn btn-outline" onClick={handleJoinWaitlist}>
              <Bell size={16} /> Join Waitlist
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={(isGeneral ? availableCount < 1 : selectedSeatIds.length === 0) || busy}
            onClick={handleLockAndPay}
          >
            {busy ? <Lock size={16} /> : <CreditCard size={16} />}
            {busy ? 'Reserving...' : 'Pay & Book'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EventDetailsPage;
