'use client';
export function ScheduleSetup({
  cron,
  runAt = '',
  onChange,
}: {
  cron: string;
  runAt?: string;
  onChange: (cron: string, runAt?: string) => void;
}) {
  const parts = cron.split(' '),
    minute = /^\d+$/.test(parts[0] || '') ? parts[0]! : '0',
    hour = /^\d+$/.test(parts[1] || '') ? parts[1]! : '9',
    day = parts[4] || '1';
  const frequency = runAt
    ? 'once'
    : parts.length !== 5
      ? 'custom'
      : parts[1] === '*'
        ? 'hourly'
        : parts[2] !== '*' || parts[3] !== '*'
          ? 'custom'
          : day === '*'
            ? 'daily'
            : day === '1-5'
              ? 'weekdays'
              : /^[0-6]$/.test(day)
                ? 'weekly'
                : 'custom';
  function update(next: string, m = minute, h = hour, d = day) {
    onChange(
      next === 'hourly'
        ? '0 * * * *'
        : `${Number(m)} ${Number(h)} * * ${next === 'daily' ? '*' : next === 'weekdays' ? '1-5' : /^[0-6]$/.test(d) ? d : '1'}`,
      '',
    );
  }
  return (
    <div className="simple-stack">
      <label>
        Repeat
        <select
          aria-label="Repeat"
          value={frequency}
          onChange={(e) => {
            if (e.target.value === 'once')
              onChange(cron, new Date(Date.now() + 3600000).toISOString());
            else if (e.target.value !== 'custom') update(e.target.value);
          }}
        >
          <option value="once">Once</option>
          <option value="daily">Every day</option>
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Every week</option>
          <option value="hourly">Every hour</option>
          {frequency === 'custom' && (
            <option value="custom">Custom schedule · edit under Optional settings</option>
          )}
        </select>
      </label>
      {frequency === 'once' && (
        <label>
          Run once at (your local time)
          <input
            aria-label="Run once at"
            type="datetime-local"
            value={
              Number.isFinite(Date.parse(runAt))
                ? new Date(new Date(runAt).getTime() - new Date(runAt).getTimezoneOffset() * 60000)
                    .toISOString()
                    .slice(0, 16)
                : ''
            }
            onChange={(e) => {
              if (e.target.value && Number.isFinite(new Date(e.target.value).getTime()))
                onChange(cron, new Date(e.target.value).toISOString());
            }}
          />
          <small>
            Runs once, then switches off. Local timezone:{' '}
            {Intl.DateTimeFormat().resolvedOptions().timeZone}.
          </small>
        </label>
      )}
      {['daily', 'weekdays', 'weekly'].includes(frequency) && (
        <label>
          At what time?
          <input
            aria-label="At what time?"
            type="time"
            value={`${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`}
            onChange={(e) => {
              const [h, m] = e.target.value.split(':');
              if (h && m) update(frequency, m, h);
            }}
          />
        </label>
      )}
      {frequency === 'weekly' && (
        <label>
          Day of the week
          <select
            aria-label="Day of the week"
            value={day}
            onChange={(e) => update('weekly', minute, hour, e.target.value)}
          >
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
              (name, i) => (
                <option key={i} value={i}>
                  {name}
                </option>
              ),
            )}
          </select>
        </label>
      )}
    </div>
  );
}
