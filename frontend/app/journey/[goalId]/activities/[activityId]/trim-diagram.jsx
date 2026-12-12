// The diagram explains a specific instruction, not the generic act of editing.
export function isFiveSecondTrim(activity) {
  const copy = [activity.title, activity.objective, activity.instructions, ...activity.exercises.map(exercise => exercise.instructions)].join(" ");
  return /capcut|video|clip/i.test(copy) && /trim|cut off|remove/i.test(copy)
    && /(?:five|5)[ -]+second/i.test(copy)
    && /(?:first (?:one )?second|(?:one|1)[ -]+second)/i.test(copy);
}

export default function TrimDiagram() {
  return <figure className="ije-trim-diagram">
    <svg viewBox="0 0 360 90" role="img" aria-label="Trim from zero to one second and keep the last four seconds.">
      <rect className="ije-trim-removed" x="14" y="30" width="66" height="35" rx="3" />
      <rect className="ije-trim-kept" x="82" y="30" width="264" height="35" rx="3" />
      <path className="ije-trim-cut" d="M81 20V74" />
      <text x="14" y="18">0s</text><text x="82" y="18">1s</text><text x="346" y="18" textAnchor="end">5s</text>
      <text x="26" y="52">Trim</text><text x="99" y="52">Keep this part</text>
    </svg>
    <figcaption>Drag the clip’s left edge to the one-second mark.</figcaption>
  </figure>;
}
