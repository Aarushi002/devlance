import { clsx, type ClassValue } from 'clsx';

/** Joins conditional class names. Components compose variants explicitly instead of overriding. */
export function cn(...values: ClassValue[]): string {
  return clsx(values);
}
