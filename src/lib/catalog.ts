import type { Product } from "@/db/schema";

/** Prices are in tiyin: 1 UZS = 100 tiyin. */
export const seedProducts: readonly Product[] = [
  {
    id: "keyboard",
    name: "Mechanical Keyboard",
    description: "75% layout, hot-swappable switches, USB-C.",
    priceTiyin: 85_000_000,
  },
  {
    id: "mouse",
    name: "Wireless Mouse",
    description: "Ergonomic, 4000 DPI, 70-hour battery.",
    priceTiyin: 32_000_000,
  },
  {
    id: "monitor",
    name: "27\" 4K Monitor",
    description: "IPS panel, 60 Hz, USB-C power delivery.",
    priceTiyin: 320_000_000,
  },
  {
    id: "headset",
    name: "Noise-Cancelling Headset",
    description: "Over-ear, 30-hour battery, detachable mic.",
    priceTiyin: 120_000_000,
  },
];
