import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** A person's name as the console shows it: their profile name, else "Sam Okafor" from sam.okafor@… */
export function personName(email: string, name?: string | null): string {
  if (name?.trim()) return name.trim();
  return email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}
