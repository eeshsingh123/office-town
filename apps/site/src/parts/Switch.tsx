// Two options and what each one shows. Plain radio buttons, so it works without JavaScript: the
// part around it shows .if-0 or .if-1 by the one picked (site.css).
export function Switch({
  name,
  label,
  options,
}: {
  name: string;
  label: string;
  options: [string, string];
}) {
  return (
    <fieldset className="sw">
      <legend>{label}</legend>
      {options.map((option, i) => (
        <label key={option}>
          <input type="radio" name={name} defaultChecked={i === 0} className={`sw-${i}`} />
          <span>{option}</span>
        </label>
      ))}
    </fieldset>
  );
}
