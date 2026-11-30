import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Search, Ticket } from 'lucide-react';
import { apiRequest } from '../api/client';

const CATEGORIES = ['All', 'Concert', 'Conference', 'Workshop', 'Sports', 'Theater', 'Comedy'];

const HomePage = () => {
  const [events, setEvents] = useState([]);
  const [promoCards, setPromoCards] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [city, setCity] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    apiRequest('/api/events/promo-cards')
      .then((data) => setPromoCards(data.cards || []))
      .catch(() => {});
    apiRequest('/api/bookings/offers')
      .then((data) => setOffers(data.offers || []))
      .catch(() => {});
  }, []);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category && category !== 'All') params.set('category', category);
      if (city.trim()) params.set('city', city.trim());

      const data = await apiRequest(`/api/events?${params.toString()}`);
      setEvents(data.events || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, [category]);

  const featuredSlides =
    promoCards.length > 0
      ? promoCards.map((c) => ({
          _id: c._id,
          title: c.title,
          subtitle: c.description,
          imageUrl: c.imageUrl,
          link: c.redirectUrl || '/',
          badge: 'PROMOTED'
        }))
      : events.slice(0, 3).map((ev) => ({
          _id: ev._id,
          title: ev.title,
          subtitle: `${ev.venue} • From ₹${ev.lowestPrice}`,
          imageUrl: ev.imageUrl,
          link: `/events/${ev._id}`,
          badge: `${ev.category} • ${ev.city}`
        }));

  useEffect(() => {
    if (featuredSlides.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % featuredSlides.length);
    }, 5000);
    return () => clearInterval(id);
  }, [featuredSlides.length]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchEvents();
  };

  const activeSlide = featuredSlides[slideIdx];

  return (
    <div className="container page">
      {activeSlide && (
        <Link to={activeSlide.link} className="promo-banner" style={{ display: 'block' }}>
          <img
            src={
              activeSlide.imageUrl ||
              'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=1200'
            }
            alt={activeSlide.title}
          />
          <div className="promo-banner-overlay">
            <span className="badge" style={{ width: 'fit-content', marginBottom: 8 }}>
              {activeSlide.badge}
            </span>
            <h2 style={{ fontSize: 'clamp(1.3rem, 3vw, 2rem)', fontWeight: 800, marginBottom: 4 }}>
              {activeSlide.title}
            </h2>
            <p style={{ fontSize: '0.92rem', color: '#e5e7eb', maxWidth: 540 }}>
              {activeSlide.subtitle}
            </p>
          </div>
          {featuredSlides.length > 1 && (
            <div className="promo-dots" onClick={(e) => e.preventDefault()}>
              {featuredSlides.map((s, idx) => (
                <button
                  key={s._id}
                  type="button"
                  className={`promo-dot ${idx === slideIdx ? 'active' : ''}`}
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </Link>
      )}

      <div className="section-header">
        <div>
          <h1 className="section-title">Upcoming Events</h1>
          <p className="section-sub">Concerts, comedy shows, conferences &amp; workshops</p>
        </div>
      </div>

      <form className="filter-bar" onSubmit={handleSearch}>
        <input
          className="input"
          placeholder="Search events, artists, or venues..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <input
          className="input"
          placeholder="City (e.g. Bengaluru, Mumbai)"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          <Search size={16} /> Search
        </button>
      </form>

      <div className="chip-row">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`chip ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {offers.length > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 22, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <span className="badge badge-success">OFFERS</span>
          {offers.map((o) => (
            <span key={o._id} style={{ fontSize: '0.85rem' }}>
              Use <strong>{o.code}</strong> for{' '}
              {o.discountType === 'percent' ? `${o.discountValue}% off` : `₹${o.discountValue} off`}
            </span>
          ))}
        </div>
      )}

      {loading ? (
        <div className="events-grid">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="card" style={{ overflow: 'hidden' }}>
              <div className="skeleton" style={{ height: 190, borderRadius: 0 }} />
              <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                <div className="skeleton" style={{ height: 18, width: '45%' }} />
                <div className="skeleton" style={{ height: 22, width: '85%' }} />
                <div className="skeleton" style={{ height: 16, width: '65%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          <Ticket size={32} style={{ marginBottom: 10, opacity: 0.6 }} />
          <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
            No events match your filters
          </div>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setQ('');
              setCity('');
              setCategory('All');
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="events-grid">
          {events.map((ev) => {
            const eventDate = new Date(ev.date);
            const month = eventDate.toLocaleString('en-US', { month: 'short' });
            const day = eventDate.getDate();

            return (
              <Link to={`/events/${ev._id}`} key={ev._id} className="card event-card">
                <div className="event-media">
                  <img
                    className="event-img"
                    src={
                      ev.imageUrl ||
                      'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=900'
                    }
                    alt={ev.title}
                  />
                  <div className="date-pill">
                    <span className="date-pill-month">{month}</span>
                    <span className="date-pill-day">{day}</span>
                  </div>
                </div>

                <div className="event-body">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="badge">{ev.category}</span>
                    <span className={`badge ${ev.availableSeats > 0 ? 'badge-success' : 'badge-danger'}`}>
                      {ev.availableSeats > 0 ? `${ev.availableSeats} left` : 'Sold Out'}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--ink)' }}>
                    {ev.title}
                  </h3>

                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <MapPin size={14} /> {ev.venue}, {ev.city}
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 12,
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--ink)' }}>
                      ₹{ev.lowestPrice}{' '}
                      <span style={{ fontWeight: 500, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        onwards
                      </span>
                    </span>
                    <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary)' }}>
                      Book →
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default HomePage;
