import { PROVIDER_NAME, PROVIDERS } from "../data.ts";
import { Logo } from "./icons.tsx";

// Works with: every provider as one compact row of logos.

export function ProviderRow() {
  return (
    <ul className="plogos" aria-label="Providers">
      {PROVIDERS.map((p) => (
        <li key={p.id}>
          <a href={p.url} title={`${PROVIDER_NAME[p.id]} by ${p.by}`}>
            <Logo id={p.id} />
            <b>{PROVIDER_NAME[p.id]}</b>
            {p.free ? <span className="tag ok">Free</span> : null}
          </a>
        </li>
      ))}
    </ul>
  );
}
