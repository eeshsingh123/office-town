// What the showcase teams made, copied from their own output so the site's previews match it.
// Kyoto: the itinerary page's trip data. Interview kit: the first questions of its quiz.

export interface KyotoStop {
  time: string;
  kind: "place" | "food";
  name: string;
  lat: number;
  lng: number;
}
export interface KyotoDay {
  day: number;
  title: string;
  stops: KyotoStop[];
  costs: { entry: number; food: number; transport: number; lodging: number; total: number };
}
export const KYOTO_DAYS: KyotoDay[] = [
  {
    day: 1,
    title: "Arrival, Higashiyama slopes & a lit maple night",
    stops: [
      {
        time: "15:00",
        kind: "place",
        name: "Kiyomizu-dera",
        lat: 34.9943,
        lng: 135.78444,
      },
      {
        time: "16:30",
        kind: "food",
        name: "Ninenzaka Chaya (tea house)",
        lat: 34.9945,
        lng: 135.7834,
      },
      {
        time: "17:15",
        kind: "place",
        name: "Kodai-ji",
        lat: 35.0003,
        lng: 135.7806,
      },
      {
        time: "18:45",
        kind: "food",
        name: "Gion Obanzai Oribe (Gion branch)",
        lat: 34.9972,
        lng: 135.7766,
      },
      {
        time: "20:30",
        kind: "place",
        name: "Gion & Hanamikoji",
        lat: 35.0036,
        lng: 135.776,
      },
    ],
    costs: {
      entry: 2200,
      food: 10800,
      transport: 7400,
      lodging: 22000,
      total: 42400,
    },
  },
  {
    day: 2,
    title: "Arashiyama at dawn, garden lunch & northern pagodas",
    stops: [
      {
        time: "07:30",
        kind: "place",
        name: "Arashiyama Bamboo Grove",
        lat: 35.01639,
        lng: 135.67167,
      },
      {
        time: "08:15",
        kind: "place",
        name: "Tenryu-ji",
        lat: 35.01622,
        lng: 135.67294,
      },
      {
        time: "09:30",
        kind: "place",
        name: "Jojakko-ji",
        lat: 35.01969,
        lng: 135.66865,
      },
      {
        time: "11:30",
        kind: "food",
        name: "Shigetsu (Tenryu-ji)",
        lat: 35.0128,
        lng: 135.6732,
      },
      {
        time: "13:15",
        kind: "food",
        name: "% Arabica Kyoto Arashiyama",
        lat: 35.0129,
        lng: 135.6775,
      },
      {
        time: "14:15",
        kind: "place",
        name: "Ninna-ji",
        lat: 35.02981,
        lng: 135.71415,
      },
      {
        time: "18:00",
        kind: "food",
        name: "Gion Kappa",
        lat: 34.9973,
        lng: 135.7772,
      },
    ],
    costs: {
      entry: 3600,
      food: 17000,
      transport: 1600,
      lodging: 22000,
      total: 44200,
    },
  },
  {
    day: 3,
    title: "Fushimi torii at dawn, sake alley & central Kyoto",
    stops: [
      {
        time: "06:45",
        kind: "place",
        name: "Fushimi Inari Taisha",
        lat: 34.96752,
        lng: 135.77971,
      },
      {
        time: "08:45",
        kind: "food",
        name: "Fushimi Inari inari-zushi stalls",
        lat: 34.9671,
        lng: 135.7727,
      },
      {
        time: "10:15",
        kind: "place",
        name: "Daigo-ji",
        lat: 34.95134,
        lng: 135.82093,
      },
      {
        time: "12:00",
        kind: "food",
        name: "Ramen Monsen (sakekasu ramen)",
        lat: 34.9184,
        lng: 135.7641,
      },
      {
        time: "14:00",
        kind: "place",
        name: "Nijo Castle",
        lat: 35.01401,
        lng: 135.74854,
      },
      {
        time: "15:45",
        kind: "place",
        name: "Nishiki Market",
        lat: 35.00502,
        lng: 135.76557,
      },
      {
        time: "16:30",
        kind: "food",
        name: "Nishiki Market food stalls",
        lat: 35.0048,
        lng: 135.7649,
      },
      {
        time: "18:00",
        kind: "food",
        name: "Honke Owariya (soba)",
        lat: 35.0084,
        lng: 135.7597,
      },
    ],
    costs: {
      entry: 4200,
      food: 10200,
      transport: 1600,
      lodging: 22000,
      total: 38000,
    },
  },
  {
    day: 4,
    title: "Northern Higashiyama maples, then departure",
    stops: [
      {
        time: "09:00",
        kind: "place",
        name: "Nanzen-ji (Tenjuan subtemple)",
        lat: 35.01152,
        lng: 135.79272,
      },
      {
        time: "10:15",
        kind: "place",
        name: "Eikando (Zenrin-ji)",
        lat: 35.0147,
        lng: 135.79381,
      },
      {
        time: "11:45",
        kind: "food",
        name: "Kyo Yudofu Kisaki",
        lat: 35.0257,
        lng: 135.7951,
      },
      {
        time: "13:15",
        kind: "place",
        name: "Chion-in",
        lat: 35.00562,
        lng: 135.78354,
      },
      {
        time: "15:00",
        kind: "food",
        name: "Honke Daiichi Asahi (ramen)",
        lat: 34.9859,
        lng: 135.7584,
      },
    ],
    costs: {
      entry: 5000,
      food: 8000,
      transport: 7400,
      lodging: 0,
      total: 20400,
    },
  },
];
export const KYOTO_TOTAL_JPY = 145000;
export const KYOTO_TOTAL_USD = 967;

export interface QuizQuestion {
  topic: string;
  question: string;
  options: string[];
  correct: number;
  why: string;
}
export const QUIZ: QuizQuestion[] = [
  {
    topic: "caching",
    question:
      "Your service is read-heavy, and a product page can tolerate being a few seconds out of date. Which caching approach fits best?",
    options: [
      "Cache-aside with a short TTL, deleting the key on write",
      "Write-behind: buffer writes in the cache and flush to the database every minute",
      "Cache with no TTL and purge only at deploy time",
      "Skip the cache and add a read replica for every read",
    ],
    correct: 0,
    why: "Cache-aside with a short TTL and delete-on-write matches the requirement: most reads hit the cache, and the few seconds of allowed staleness bound any mistake.",
  },
  {
    topic: "latency-throughput",
    question:
      "A nightly import processes 10,000 items in 10 minutes with 20 workers. Which change most likely cuts the time a single item waits, rather than only raising total capacity?",
    options: [
      "Add 20 more workers",
      "Group items into batches of 100 per worker",
      "Remove a shared database lock that every item queues on",
      "Increase the queue's retention period",
    ],
    correct: 2,
    why: "The shared lock is the wait: every item queues behind one holder, so removing it or shrinking the critical section cuts per-item latency.",
  },
  {
    topic: "load-balancing",
    question:
      "After scaling from 2 to 6 app servers, users are randomly logged out. Sessions are stored in each server's memory. What is the best fix?",
    options: [
      "Enable sticky sessions on the load balancer",
      "Move session state to a shared store such as Redis",
      "Switch the balancer from round robin to least connections",
      "Add a second load balancer for redundancy",
    ],
    correct: 1,
    why: "A shared session store lets any server answer any request, which is the property horizontal scaling needs.",
  },
  {
    topic: "replication-sharding",
    question:
      "Your primary database is saturated by reads, and two read replicas are sitting almost idle. What is the fastest safe win?",
    options: [
      "Shard the table by user id",
      "Move the primary to a bigger machine",
      "Put a cache in front of the database without changing query routing",
      "Route read queries to the replicas and keep writes on the primary",
    ],
    correct: 3,
    why: "The replicas already hold the data and are idle, so sending reads there spreads load with no schema change.",
  },
];
export const QUIZ_COUNT = 15;
