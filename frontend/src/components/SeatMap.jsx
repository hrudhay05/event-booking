import React from 'react';

/**
 * Class Component for the interactive Seat Map and live hold countdown timer.
 */
class SeatMap extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      secondsLeft: 0
    };
    this.timerId = null;
  }

  componentDidMount() {
    this.startTimerIfNeeded();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.lockExpiresAt !== this.props.lockExpiresAt) {
      this.startTimerIfNeeded();
    }
  }

  componentWillUnmount() {
    if (this.timerId) clearInterval(this.timerId);
  }

  startTimerIfNeeded() {
    if (this.timerId) clearInterval(this.timerId);
    const { lockExpiresAt } = this.props;
    if (!lockExpiresAt) {
      this.setState({ secondsLeft: 0 });
      return;
    }

    const updateRemaining = () => {
      const diff = Math.max(0, Math.floor((new Date(lockExpiresAt) - Date.now()) / 1000));
      this.setState({ secondsLeft: diff });
      if (diff === 0 && this.timerId) {
        clearInterval(this.timerId);
      }
    };

    updateRemaining();
    this.timerId = setInterval(updateRemaining, 1000);
  }

  formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  render() {
    const { seats = [], selectedSeatIds = [], currentUserId, onToggleSeat } = this.props;
    const { secondsLeft } = this.state;

    const rowsMap = seats.reduce((acc, seat) => {
      if (!acc[seat.row]) acc[seat.row] = [];
      acc[seat.row].push(seat);
      return acc;
    }, {});

    const now = new Date();

    return (
      <div className="card" style={{ padding: '24px 20px' }}>
        <div className="stage-arc">STAGE</div>

        {secondsLeft > 0 && (
          <div className="alert alert-success" style={{ textAlign: 'center', fontWeight: 700 }}>
            Seats held for you — complete payment in {this.formatTime(secondsLeft)}
          </div>
        )}

        <div className="seat-legend">
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#ffffff', borderColor: '#16a34a' }} />
            Available
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: 'var(--primary)', borderColor: 'var(--primary)' }} />
            Selected
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#fef3c7', borderColor: '#f59e0b' }} />
            Held
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#e5e7eb', borderColor: '#d1d5db' }} />
            Booked
          </div>
        </div>

        <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
          {Object.keys(rowsMap)
            .sort()
            .map((rowLabel) => {
              const rowSeats = rowsMap[rowLabel].sort((a, b) => a.col - b.col);
              const rowTier = rowSeats[0]?.tier || '';
              const rowPrice = rowSeats[0]?.price || 0;

              return (
                <div key={rowLabel} className="seat-row">
                  <span className="seat-row-label">{rowLabel}</span>
                  {rowSeats.map((seat) => {
                    const isExpiredLock =
                      seat.status === 'locked' && seat.lockExpiresAt && new Date(seat.lockExpiresAt) <= now;
                    const effectiveStatus = isExpiredLock ? 'available' : seat.status;
                    const isLockedByMe =
                      effectiveStatus === 'locked' &&
                      currentUserId &&
                      String(seat.lockedBy) === String(currentUserId);
                    const isSelected = selectedSeatIds.includes(seat._id);

                    let btnClass = 'seat-btn ';
                    let disabled = false;

                    if (effectiveStatus === 'booked') {
                      btnClass += 'booked';
                      disabled = true;
                    } else if (effectiveStatus === 'locked' && !isLockedByMe) {
                      btnClass += 'locked-other';
                      disabled = true;
                    } else if (isSelected) {
                      btnClass += 'selected';
                    } else if (isLockedByMe) {
                      btnClass += 'locked-me';
                    } else {
                      btnClass += 'available';
                    }

                    return (
                      <button
                        key={seat._id}
                        type="button"
                        disabled={disabled}
                        className={btnClass}
                        title={`${seat.seatNumber} • ${seat.tier} • ₹${seat.price}`}
                        onClick={() => onToggleSeat(seat)}
                      >
                        {seat.seatNumber}
                      </button>
                    );
                  })}
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', minWidth: 74, textAlign: 'right' }}>
                    {rowTier} ₹{rowPrice}
                  </span>
                </div>
              );
            })}
        </div>
      </div>
    );
  }
}

export default SeatMap;
