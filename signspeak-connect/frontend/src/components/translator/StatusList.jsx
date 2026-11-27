/** Each status is written in words; the dot is decoration only. */
export default function StatusList({ items }) {
  return (
    <ul className="statuses" aria-label="System status">
      {items.map(({ key, label, value, tone }) => (
        <li key={key} className={'stat tone-' + tone}>
          <span className="k">{label}</span>
          <span className="v"><i aria-hidden="true" />{value}</span>
        </li>
      ))}
    </ul>
  );
}
