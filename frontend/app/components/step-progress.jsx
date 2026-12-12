export default function StepProgress({ completed = 0, total = 0, animate = false, label = "Journey completion" }) {
  const segmentCount = Math.min(total, 8);
  const finished = total > 0 ? Math.floor(completed / total * segmentCount) : 0;
  const percent = total > 0 ? Math.round(completed / total * 100) : 0;
  if (!total) return null;
  return <div className="ije-step-progress">
    <div><span className="ije-step-caption">Your progress</span><strong>{completed} of {total}</strong><span className="sr-only"> steps complete</span></div>
    <svg viewBox="0 0 188 68" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${completed} of ${total} steps complete`}>
      {Array.from({length: segmentCount}, (_, index) => {
        const x = 10 + index * (168 / segmentCount);
        const y = 56 - index * (45 / segmentCount);
        const endX = 10 + (index + 1) * (168 / segmentCount);
        const endY = 56 - (index + 1) * (45 / segmentCount);
        const fresh = animate && index === finished - 1;
        return <path key={index} className={fresh ? "ije-step-new" : index < finished ? "ije-step-done" : "ije-step-pending"}
          d={`M${x} ${y}H${endX}V${endY}`} pathLength="1" fill="none" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />;
      })}
    </svg>
  </div>;
}
