import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { CheckCircle2, QrCode, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';

const STATUS_BADGE = {
  'VALID TICKET': 'badge-success',
  'ALREADY CHECKED IN': 'badge',
  'PAYMENT NOT COMPLETED': 'badge-danger',
  'CANCELLED TICKET': 'badge-danger',
  'INVALID TICKET': 'badge-danger'
};

const CheckInStaffPage = () => {
  const { showToast } = useToast();
  const [qrToken, setQrToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [validation, setValidation] = useState(null);
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({ totalCheckedIn: 0, myCheckIns: 0 });
  const [busy, setBusy] = useState(false);
  const scannerRef = useRef(null);

  const loadHistory = async () => {
    try {
      const data = await apiRequest('/api/checkin/history');
      setHistory(data.history || []);
      setStats(data.stats || { totalCheckedIn: 0, myCheckIns: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadHistory();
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

  const handleValidate = async (rawToken) => {
    const token = (rawToken ?? qrToken).trim();
    if (!token) return;
    setBusy(true);
    try {
      const res = await apiRequest('/api/tickets/validate', {
        method: 'POST',
        body: JSON.stringify({ qrToken: token })
      });
      setValidation(res);
      setQrToken(res.booking?.qrToken || token);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCheckIn = async () => {
    if (!validation?.booking?.qrToken) return;
    setBusy(true);
    try {
      const res = await apiRequest('/api/checkin/confirm', {
        method: 'POST',
        body: JSON.stringify({ qrToken: validation.booking.qrToken })
      });
      showToast(res.message, 'success');
      setValidation({
        validationStatus: 'ALREADY CHECKED IN',
        isValid: true,
        canCheckIn: false,
        booking: res.booking
      });
      loadHistory();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const startCameraScan = async () => {
    try {
      const scanner = new Html5Qrcode('staff-qr-reader');
      scannerRef.current = scanner;
      setScanning(true);
      const onSuccess = async (decoded) => {
        await stopCamera();
        await handleValidate(decoded);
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

  return (
    <div className="container page">
      <div className="section-header">
        <div>
          <h1 className="section-title">Check-In Staff Portal</h1>
          <p className="section-sub">Scan customer QR passes, verify validity, and confirm venue entry</p>
        </div>
      </div>

      <div className="events-grid" style={{ marginBottom: 22 }}>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Checked In</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{stats.totalCheckedIn}</div>
        </div>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>My Check-Ins</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{stats.myCheckIns}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 20 }}>
        <div className="card" style={{ padding: 22 }}>
          <h3 style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <QrCode size={18} /> Scan or Enter Ticket Code
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleValidate();
            }}
            style={{ display: 'grid', gap: 10 }}
          >
            <input
              className="input"
              placeholder="Paste Ticket Code (EB-...)"
              value={qrToken}
              onChange={(e) => setQrToken(e.target.value)}
              required
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
                Verify Ticket
              </button>
              <button type="button" className="btn btn-outline" onClick={scanning ? stopCamera : startCameraScan}>
                {scanning ? 'Stop Camera' : 'Scan QR'}
              </button>
            </div>
          </form>
          <div id="staff-qr-reader" style={{ display: scanning ? 'block' : 'none', width: '100%', marginTop: 12, borderRadius: 10, overflow: 'hidden' }} />
        </div>

        <div className="card" style={{ padding: 22 }}>
          <h3 style={{ marginBottom: 14 }}>Validation Result</h3>
          {!validation ? (
            <p style={{ color: 'var(--text-muted)' }}>Scan a QR code or enter a ticket code to verify.</p>
          ) : (
            <div>
              <span
                className={`badge ${STATUS_BADGE[validation.validationStatus] || 'badge-danger'}`}
                style={{ fontSize: '0.85rem', padding: '5px 12px', marginBottom: 12 }}
              >
                {validation.validationStatus}
              </span>

              {validation.booking ? (
                <div style={{ display: 'grid', gap: 6, fontSize: '0.9rem', marginBottom: 16 }}>
                  <div><strong>Booking ID:</strong> <code>{validation.booking._id}</code></div>
                  <div><strong>Customer:</strong> {validation.booking.user?.fullName || validation.booking.user?.username} ({validation.booking.user?.email})</div>
                  <div><strong>Event:</strong> {validation.booking.event?.title} — {validation.booking.event?.venue}</div>
                  <div>
                    <strong>Seats / Tickets:</strong>{' '}
                    {validation.booking.bookingType === 'general'
                      ? `General Admission × ${validation.booking.quantity}`
                      : (validation.booking.seats || []).map((s) => `${s.seatNumber} (${s.tier})`).join(', ')}
                  </div>
                  <div><strong>Payment:</strong> {validation.booking.paymentStatus} (₹{validation.booking.totalAmount})</div>
                  {validation.booking.isCheckedIn && (
                    <div style={{ color: 'var(--warning)' }}>
                      Checked in at {new Date(validation.booking.checkedInAt).toLocaleString()}
                      {validation.booking.checkedInBy ? ` by ${validation.booking.checkedInBy.username}` : ''}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)' }}>
                  <ShieldAlert size={18} /> No matching booking found for this QR code.
                </div>
              )}

              {validation.canCheckIn && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={busy}
                  onClick={handleConfirmCheckIn}
                >
                  <CheckCircle2 size={17} /> Confirm Check-In
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 22, marginTop: 22, overflowX: 'auto' }}>
        <h3 style={{ marginBottom: 14 }}>Recent Check-In History</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <th style={{ padding: 8 }}>Ticket Code</th>
              <th style={{ padding: 8 }}>Customer</th>
              <th style={{ padding: 8 }}>Event</th>
              <th style={{ padding: 8 }}>Checked In By</th>
              <th style={{ padding: 8 }}>Time</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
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
  );
};

export default CheckInStaffPage;
