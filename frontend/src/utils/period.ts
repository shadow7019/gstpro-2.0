export function periodYear(fy: string, month: string) {
  return Number(fy.slice(0, 4)) + (Number(month) <= 3 ? 1 : 0)
}

export const years = Array.from({ length: Math.max(4, new Date().getFullYear() - 2022) }, (_, i) =>
  String(2023 + i) + '-' + String(2024 + i).slice(-2)).reverse()
