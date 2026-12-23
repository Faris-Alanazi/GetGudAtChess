// The 64 square names. Which square comes next: picker.ts.
export const FILES = 'abcdefgh';
export const ALL_SQUARES: string[] = [...FILES].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => `${f}${r}`));
