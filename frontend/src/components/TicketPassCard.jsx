import React from 'react';

/**
 * Class Component rendering a clean boarding-pass style QR ticket
 * with Print/PDF ticket export and .ics Calendar download.
 */
class TicketPassCard extends React.Component {
  formatIcsDate(dateValue) {
    return new Date(dateValue).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  }

  handleDownloadCalendar = () => {
    const { booking } = this.props;
    const event = booking.event || {};
    if (!event.date) return;

    const start = new Date(event.date);
    const end = event.endDate ? new Date(event.endDate) : new Date(start.getTime() + 2 * 60 * 60 * 1000);
    const seatNames =
      booking.bookingType === 'general'
        ? `General Admission x${booking.quantity || 1}`
        : (booking.seats || []).map((s) => s.seatNumber).join(', ');

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//EventBook//Ticket//EN',
      'BEGIN:VEVENT',
      `UID:${booking._id}@eventbook`,
      `DTSTAMP:${this.formatIcsDate(new Date())}`,
      `DTSTART:${this.formatIcsDate(start)}`,
      `DTEND:${this.formatIcsDate(end)}`,
      `SUMMARY:${event.title || 'EventBook Event'}`,
      `LOCATION:${event.venue || ''}, ${event.city || ''}`,
      `DESCRIPTION:Seats: ${seatNames} | Ticket Code: ${booking.qrToken || ''}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ticket-${booking.qrToken || booking._id}.ics`;
    link.click();
    URL.revokeObjectURL(url);
  };

  handlePrintTicket = () => {
    const { booking } = this.props;
    const event = booking.event || {};
    const seatNames =
      booking.bookingType === 'general'
        ? `General Admission × ${booking.quantity || 1}`
        : (booking.seats || []).map((s) => `${s.seatNumber} (${s.tier})`).join(', ');

    const printWin = window.open('', '_blank', 'width=680,height=520');
    if (!printWin) return;

    printWin.document.write(`
      <html>
        <head>
          <title>Ticket - ${event.title || 'EventBook'}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 32px; color: #141413; }
            .pass { border: 2px solid #141413; border-radius: 12px; padding: 24px; display: flex; justify-content: space-between; gap: 24px; }
            h2 { margin: 0 0 8px; }
            p { margin: 4px 0; color: #555; }
            .qr { text-align: center; }
            .qr img { width: 150px; height: 150px; }
          </style>
        </head>
        <body>
          <div class="pass">
            <div>
              <h2>${event.title || 'EventBook Event'}</h2>
              <p><strong>Venue:</strong> ${event.venue || ''}, ${event.city || ''}</p>
              <p><strong>Date:</strong> ${event.date ? new Date(event.date).toLocaleString() : ''}</p>
              <p><strong>Seats:</strong> ${seatNames}</p>
              <p><strong>Total Paid:</strong> ₹${booking.totalAmount}</p>
              <p><strong>Ticket Code:</strong> ${booking.qrToken || ''}</p>
            </div>
            ${
              booking.qrCodeDataUrl
                ? `<div class="qr"><img src="${booking.qrCodeDataUrl}" alt="QR" /><p><strong>SCAN AT ENTRY</strong></p></div>`
                : ''
            }
          </div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  render() {
    const { booking, onCancel } = this.props;
    const event = booking.event || {};
    const seatNames =
      booking.bookingType === 'general'
        ? `General Admission × ${booking.quantity || 1}`
        : (booking.seats || []).map((s) => `${s.seatNumber} (${s.tier})`).join(', ');
    const isConfirmed = booking.status === 'confirmed';

    return (
      <div className="card ticket-pass">
        <div className="ticket-left">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span className={`badge ${isConfirmed ? 'badge-success' : 'badge-danger'}`}>
              {booking.status.toUpperCase()}
            </span>
            {booking.isCheckedIn && <span className="badge">CHECKED IN</span>}
            {event.category && <span className="badge">{event.category}</span>}
          </div>

          <h3 style={{ fontSize: '1.22rem', fontWeight: 800, marginBottom: 4 }}>
            {event.title || 'Event'}
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 2 }}>
            {event.venue}, {event.city}
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginBottom: 14 }}>
            {event.date ? new Date(event.date).toLocaleString() : ''}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 12,
              padding: 12,
              borderRadius: 10,
              background: 'var(--surface-muted)',
              marginBottom: 14
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>SEATS</div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{seatNames}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>PAID</div>
              <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                ₹{booking.totalAmount}
                {booking.discountAmount > 0 && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--success)', marginLeft: 6 }}>
                    (-₹{booking.discountAmount} {booking.promoCode})
                  </span>
                )}
              </div>
            </div>
            {booking.qrToken && (
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>CODE</div>
                <code style={{ fontSize: '0.8rem' }}>{booking.qrToken}</code>
              </div>
            )}
          </div>

          {isConfirmed && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-outline" onClick={this.handlePrintTicket}>
                Print / Save PDF
              </button>
              <button type="button" className="btn btn-outline" onClick={this.handleDownloadCalendar}>
                Add to Calendar
              </button>
              {!booking.isCheckedIn && onCancel && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onCancel(booking._id)}
                >
                  Cancel &amp; Refund
                </button>
              )}
            </div>
          )}
        </div>

        {isConfirmed && booking.qrCodeDataUrl && (
          <div className="ticket-right">
            <div className="qr-box">
              <img src={booking.qrCodeDataUrl} alt="Ticket QR Code" />
              <span style={{ color: 'var(--ink)', fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.08em' }}>
                SCAN AT ENTRY
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }
}

export default TicketPassCard;
