import type { CSSProperties } from "react";
import type { KyotoStop } from "../results.ts";

// A loose map of Kyoto under the trip page's stops: the two rivers, the main streets, the hills
// and the areas the days go to, each drawn at its real latitude and longitude. No map tiles are
// loaded. The map zooms to fit each day's stops; pins and labels keep their size as it does.

type LatLng = [lat: number, lng: number];

const W = 300;
const H = 170;
// Map units: a thousandth of a degree, with longitude shrunk for Kyoto's latitude.
const COS = Math.cos((35 * Math.PI) / 180);
const X = (lng: number) => (lng - 135.64) * 1000 * COS;
const Y = (lat: number) => (35.07 - lat) * 1000;
const pt = ([lat, lng]: LatLng) => `${X(lng).toFixed(1)},${Y(lat).toFixed(1)}`;
const line = (points: LatLng[]) => points.map(pt).join(" ");

const RIVERS: { name: string; points: LatLng[] }[] = [
  {
    name: "kamo",
    points: [
      [35.07, 135.758],
      [35.045, 135.766],
      [35.03, 135.772],
      [35.017, 135.7722],
      [35.004, 135.7716],
      [34.99, 135.769],
      [34.975, 135.766],
      [34.955, 135.76],
      [34.93, 135.752],
    ],
  },
  {
    name: "takano",
    points: [
      [35.07, 135.79],
      [35.05, 135.782],
      [35.03, 135.772],
    ],
  },
  {
    name: "katsura",
    points: [
      [35.035, 135.655],
      [35.02, 135.668],
      [35.013, 135.677],
      [35.008, 135.682],
      [34.995, 135.69],
      [34.975, 135.705],
      [34.955, 135.72],
      [34.93, 135.738],
    ],
  },
];

// The main streets, east-west then north-south.
const STREETS: LatLng[][] = [
  [
    [35.043, 135.725],
    [35.043, 135.775],
  ],
  [
    [35.029, 135.725],
    [35.029, 135.79],
  ],
  [
    [35.0175, 135.7],
    [35.0175, 135.78],
  ],
  [
    [35.0105, 135.715],
    [35.0105, 135.78],
  ],
  [
    [35.0088, 135.72],
    [35.0088, 135.79],
  ],
  [
    [35.0037, 135.695],
    [35.0037, 135.781],
  ],
  [
    [34.9955, 135.7],
    [34.9955, 135.782],
  ],
  [
    [34.989, 135.725],
    [34.989, 135.78],
  ],
  [
    [34.977, 135.72],
    [34.977, 135.775],
  ],
  [
    [35.045, 135.7596],
    [34.955, 135.7596],
  ],
  [
    [35.035, 135.769],
    [34.985, 135.769],
  ],
  [
    [35.04, 135.749],
    [34.965, 135.749],
  ],
  [
    [35.035, 135.732],
    [34.965, 135.732],
  ],
  [
    [35.035, 135.779],
    [34.98, 135.779],
  ],
];

const HILLS: LatLng[][] = [
  // Higashiyama, east of the city; Daigo-ji lies past it.
  [
    [35.07, 135.79],
    [35.045, 135.792],
    [35.03, 135.788],
    [35.012, 135.787],
    [34.995, 135.783],
    [34.975, 135.778],
    [34.955, 135.776],
    [34.93, 135.785],
    [34.93, 135.805],
    [34.96, 135.808],
    [35.0, 135.81],
    [35.04, 135.812],
    [35.07, 135.81],
  ],
  // The western hills above Arashiyama.
  [
    [35.07, 135.64],
    [35.07, 135.705],
    [35.045, 135.698],
    [35.03, 135.688],
    [35.016, 135.676],
    [35.0, 135.668],
    [34.98, 135.664],
    [34.96, 135.64],
  ],
  // The northern hills.
  [
    [35.07, 135.705],
    [35.058, 135.715],
    [35.054, 135.74],
    [35.056, 135.765],
    [35.062, 135.79],
    [35.07, 135.79],
  ],
];

const PALACE: [LatLng, LatLng] = [
  [35.0305, 135.7585],
  [35.0185, 135.765],
];
const STATION: LatLng = [34.9858, 135.7588];

const PLACES: { name: string; at: LatLng; kind?: "water" | "area" }[] = [
  { name: "Kamo River", at: [35.022, 135.7745], kind: "water" },
  { name: "Katsura River", at: [34.985, 135.7], kind: "water" },
  { name: "Arashiyama", at: [35.018, 135.67] },
  { name: "Gion", at: [35.0055, 135.775] },
  { name: "Higashiyama", at: [34.998, 135.795], kind: "area" },
  { name: "Nanzen-ji", at: [35.015, 135.79] },
  { name: "Imperial Palace", at: [35.033, 135.762] },
  { name: "Kyoto Station", at: [34.982, 135.7588] },
  { name: "Fushimi", at: [34.962, 135.768] },
  { name: "Yamashina", at: [34.958, 135.818], kind: "area" },
];

export function KyotoMap({ stops, hot }: { stops: KyotoStop[]; hot: number | null }) {
  // Fit the day's stops, with room around them and never closer than a few streets.
  const xs = stops.map((s) => X(s.lng));
  const ys = stops.map((s) => Y(s.lat));
  const span = (a: number[]) => Math.max(...a) - Math.min(...a);
  const mid = (a: number[]) => (Math.max(...a) + Math.min(...a)) / 2;
  const s = Math.min(W / Math.max(span(xs) * 1.3 + 24, 60), H / Math.max(span(ys) * 1.3 + 24, 34));
  const tx = W / 2 - mid(xs) * s;
  const ty = H / 2 - mid(ys) * s;
  const u = 1 / s;
  const route = stops.map((p) => pt([p.lat, p.lng])).join(" ");
  const [p0, p1] = PALACE;
  return (
    <svg className="ky-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The day's stops">
      <g className="ky-base" style={{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        {HILLS.map((hill) => (
          <polygon key={hill[0]?.join()} className="ky-hill" points={line(hill)} />
        ))}
        <rect
          className="ky-park"
          x={X(p0[1])}
          y={Y(p0[0])}
          width={X(p1[1]) - X(p0[1])}
          height={Y(p1[0]) - Y(p0[0])}
          rx={u * 2}
        />
        {STREETS.map((street) => (
          <polyline
            key={street.map((p) => p.join()).join()}
            className="ky-street"
            points={line(street)}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {RIVERS.map((river) => (
          <polyline
            key={river.name}
            className="ky-river"
            points={line(river.points)}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <rect
          className="ky-station"
          x={X(STATION[1]) - u * 5}
          y={Y(STATION[0]) - u * 2}
          width={u * 10}
          height={u * 4}
          rx={u}
        />
        {PLACES.map((place) => (
          <text
            key={place.name}
            className={`ky-label ${place.kind ?? ""}`}
            x={X(place.at[1])}
            y={Y(place.at[0])}
            fontSize={u * 8.5}
          >
            {place.name}
          </text>
        ))}
        <polyline
          key={route}
          className="ky-route"
          points={route}
          pathLength={1}
          strokeWidth={u * 2.4}
        />
        {stops.map((stop, i) => (
          <g key={stop.name} transform={`translate(${X(stop.lng)} ${Y(stop.lat)}) scale(${u})`}>
            <g
              className={`ky-pin ${stop.kind}${hot === i ? " hot" : ""}`}
              style={{ "--i": i } as CSSProperties}
            >
              <circle r="8" />
              <text y="3.5">{i + 1}</text>
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
}
