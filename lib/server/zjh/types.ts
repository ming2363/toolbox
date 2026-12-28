import type { Hand } from "@/lib/zjh/engine";
import type { LevelKey } from "@/lib/zjh/config";

export type Character = { id: number; code: string; name: string; tagline: string; persona: string; tips: string; model: string; avatar: string; color: string; sort: number; enabled: boolean };
export type Player = { code: string; name: string; avatar: string; color: string; level: LevelKey };
export type GameConfig = { level: LevelKey; chips: number; ante: number; maxRounds: number; playerName: string; players: Player[] };
// 一个人在一局里的表现，用来归纳习惯
export type Habit = { folded: boolean; raises: number; bluff: boolean; lookRound: number };
export type GameState = {
  hand: Hand;
  rebuys: Record<string, number>;
  topups: string[]; // 本局开始前补过筹码的人
  habits: Record<string, Habit[]>;
  lines: string[]; // 真人最近几次亮牌的下注路线
};
export type Game = { id: number; userId: number; status: "playing" | "ended"; version: number; config: GameConfig; state: GameState };
