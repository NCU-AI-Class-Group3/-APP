/** 助教飛行追蹤用的文字（純函式，可單元測試）。 */
export interface FlightTarget {
  readonly id: string;
  readonly name: string;
}

/**
 * EL-32：前一段飛行還沒回報「已抵達／已取消」就被新的飛行取代時，要明確說舊的那一段已取消。
 * 同一個目標再飛一次不算改道（回傳 null）。
 */
export function supersededFlightNote(previous: FlightTarget | null, next: FlightTarget): string | null {
  if (!previous || previous.id === next.id) return null;
  return `飛往${previous.name}的行程已取消：途中改飛往${next.name}。`;
}
