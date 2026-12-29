interface RoomGovernanceControlsProps {
  maxSongsPerGuest: number | null;
  maxGuests: number | null;
  allowMultipleReserves: boolean;
  onChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean }) => void;
}

export function RoomGovernanceControls({ maxSongsPerGuest, maxGuests, allowMultipleReserves, onChange }: RoomGovernanceControlsProps) {
  return (
    <>
      <div className="gov-row">
        <label className="gov-label" htmlFor="gov-reserve-limit">Reserve Limit per Guest</label>
        <div className="gov-controls">
          <input
            id="gov-reserve-limit"
            className="gov-number-input"
            type="number"
            min="1"
            max="20"
            value={maxSongsPerGuest ?? 5}
            disabled={maxSongsPerGuest === null}
            onChange={(e) => onChange({ maxSongsPerGuest: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
          />
          <button
            type="button"
            aria-pressed={maxSongsPerGuest === null}
            onClick={() => onChange({ maxSongsPerGuest: maxSongsPerGuest === null ? 5 : null })}
          >
            {maxSongsPerGuest === null ? 'Unlimited' : 'Limited'}
          </button>
        </div>
      </div>
      <div className="gov-row">
        <label className="gov-label" htmlFor="gov-max-guests">Max Guests Limit</label>
        <div className="gov-controls">
          <input
            id="gov-max-guests"
            className="gov-number-input"
            type="number"
            min="1"
            max="99"
            value={maxGuests ?? 20}
            disabled={maxGuests === null}
            onChange={(e) => onChange({ maxGuests: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
          />
          <button
            type="button"
            aria-pressed={maxGuests === null}
            onClick={() => onChange({ maxGuests: maxGuests === null ? 20 : null })}
          >
            {maxGuests === null ? 'Unlimited' : 'Limited'}
          </button>
        </div>
      </div>
      <p className="track-sub" style={{ margin: '-0.15rem 0 0.25rem', whiteSpace: 'normal', lineHeight: 1.35 }}>
        Note: Firebase Spark Plan supports up to 100 simultaneous connections across the room.
      </p>
      <div className="gov-row">
        <span className="gov-label">Allow Multiple Reserves (max 2×)</span>
        <div className="gov-controls">
          <button
            type="button"
            className="toggle-switch"
            aria-pressed={allowMultipleReserves}
            aria-label="Allow Multiple Reserves"
            onClick={() => onChange({ allowMultipleReserves: !allowMultipleReserves })}
          />
        </div>
      </div>
    </>
  );
}
