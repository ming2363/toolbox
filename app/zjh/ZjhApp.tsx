"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { GameView } from "@/lib/zjh/view";
import { api, type Setup } from "./api";
import { Lobby } from "./Lobby";
import { chipStyle } from "./scene";
import { Table } from "./Table";

export function ZjhApp() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setSetup(await api<Setup>("/setup")); setError(""); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (game) return <Table key={game.id} initial={game} onLeave={() => { setGame(null); void load(); }} />;
  if (setup) return <Lobby setup={setup} onSetup={setSetup} onEnter={setGame} />;
  return (
    <div className="zjh z-load">
      {error ? <><p>{error}</p><button className="z-btn gold" onClick={load}>重新加载</button></> : <i className="chip spin" style={{ ...chipStyle(1), "--s": "44px" } as CSSProperties}><b /></i>}
    </div>
  );
}
