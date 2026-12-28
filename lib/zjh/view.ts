// 服务端发给页面的数据结构
import type { HandResult, Legal, LogEntry, SeatStatus } from "./engine";
import type { LevelKey } from "./config";

export type SeatView = {
  i: number; key: string; name: string; human: boolean; chips: number; bet: number; looked: boolean; status: SeatStatus;
  avatar: string | null; color: string; level: LevelKey | null; rebuys: number; cards: number[] | null; type: number | null;
};
export type HandView = {
  no: number; round: number; maxRounds: number; ante: number; unit: number; pot: number; turn: number; dealer: number; seq: number;
  log: LogEntry[]; result: HandResult | null; topups: string[]; thinking: number[];
};
export type GameView = { id: number; version: number; status: "playing" | "ended"; level: LevelKey; startChips: number; seats: SeatView[]; hand: HandView; legal: Legal | null; isAdmin: boolean };
