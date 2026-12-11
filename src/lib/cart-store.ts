"use client";

import { useSyncExternalStore } from "react";

export interface CartLine {
  productId: string;
  quantity: number;
}

const STORAGE_KEY = "payme-checkout:cart";
const EMPTY: readonly CartLine[] = [];

let snapshot: readonly CartLine[] | null = null;
const listeners = new Set<() => void>();

function isCartLine(value: unknown): value is CartLine {
  return (
    typeof value === "object" &&
    value !== null &&
    "productId" in value &&
    typeof value.productId === "string" &&
    "quantity" in value &&
    typeof value.quantity === "number"
  );
}

function read(): readonly CartLine[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isCartLine) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(lines: readonly CartLine[]): void {
  snapshot = lines;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Storage may be unavailable (private mode); the in-memory snapshot still works.
  }
  listeners.forEach((listener) => listener());
}

function getSnapshot(): readonly CartLine[] {
  snapshot ??= read();
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCart(): readonly CartLine[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

export const cart = {
  add(productId: string): void {
    const lines = getSnapshot();
    const existing = lines.find((line) => line.productId === productId);
    write(
      existing
        ? lines.map((line) =>
            line.productId === productId ? { ...line, quantity: Math.min(line.quantity + 1, 99) } : line,
          )
        : [...lines, { productId, quantity: 1 }],
    );
  },
  setQuantity(productId: string, quantity: number): void {
    const lines = getSnapshot();
    write(
      quantity <= 0
        ? lines.filter((line) => line.productId !== productId)
        : lines.map((line) => (line.productId === productId ? { ...line, quantity: Math.min(quantity, 99) } : line)),
    );
  },
  clear(): void {
    write(EMPTY);
  },
};
