// The empty shade has to be seen against the page, or the grid reads as floating squares.
const SHADES = ['#F8E0E8', '#F2C4D3', '#E58BA9', '#C8375F', '#8E1E43'];

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function level(day) {
  if (!day) return 0;
  const amount = day.pages || day.minutes / 2 || 1;
  return amount >= 60 ? 4 : amount >= 30 ? 3 : amount >= 10 ? 2 : 1;
}

/** GitHub-style activity grid, `weeks` columns ending this week. */
export default function Heatmap({ data = {}, today, weeks = 26 }) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const start = addDays(today, -(weeks - 1) * 7 - weekday);
  const cells = [];
  let activeDays = 0;
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i);
    const future = date > today;
    const day = data[date];
    if (day && !future) activeDays++;
    cells.push(
      <span
        key={date}
        title={future ? undefined : `${date}${day ? `: ${day.pages} pages` : ''}`}
        style={{ background: future ? 'transparent' : SHADES[level(day)] }}
      />
    );
  }
  const summary = `Reading activity over the last ${weeks} weeks: ${activeDays} ${activeDays === 1 ? 'day' : 'days'} with reading.`;
  return <div className="heatmap" role="img" aria-label={summary}>{cells}</div>;
}
