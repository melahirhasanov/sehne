'use client';

import '@excalidraw/excalidraw/index.css';
import { CaptureUpdateAction, Excalidraw, languages, MainMenu, reconcileElements, restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { BoardChanges, BoardElement } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useMode } from '@/lib/mode';
import { useLive } from '@/lib/use-live';
import { Notice } from '../ui/notice';

declare global { interface Window { EXCALIDRAW_ASSET_PATH?: string } }
if (typeof window !== 'undefined') window.EXCALIDRAW_ASSET_PATH = '/excalidraw/';

// Tərcümə patches/ qovluğundadır, amma kitabxananın öz siyahısında Azərbaycan dili yoxdur.
if (!languages.some((language) => language.code === 'az-AZ')) languages.push({ code: 'az-AZ', label: 'Azərbaycanca' });

type Elements = Parameters<typeof reconcileElements>[0];
const SEND_MS = 300;
const BATCH = 200;

/** Lövhə: Excalidraw (MIT). Yalnız dəyişən fiqurlar gedir, birləşdirməni versiya nömrəsi həll edir. */
export default function Board({ id, room, writable }: { id: string; room: number; writable: boolean }) {
  const t = useTranslations('room');
  const [mode] = useMode();
  const [board, setBoard] = useState<ExcalidrawImperativeAPI | null>(null);
  const [error, setError] = useState<string | null>(null);
  const known = useRef(new Map<string, number>());
  const revision = useRef(0);
  const latest = useRef<Elements>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sending = useRef(false);
  const touched = useRef(false);

  const pull = useCallback(async () => {
    if (!board) return null;
    const changes = await api<BoardChanges>(`/lessons/${id}/room/board?room=${room}&after=${revision.current}`);
    if (changes.revision > revision.current && changes.elements.length) {
      const remote = restoreElements(changes.elements as never, null) as never;
      const merged = reconcileElements(board.getSceneElementsIncludingDeleted(), remote, board.getAppState());
      for (const element of changes.elements) known.current.set(element.id, Math.max(element.version, known.current.get(element.id) ?? 0));
      board.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
      // Lövhəyə toxunmayan hər kəs çəkilənləri görür, ekranı nə boyda olsa da. Toxunandan sonra yerini özü seçir.
      if (!touched.current) board.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.7, maxZoom: 1 });
    }
    revision.current = Math.max(revision.current, changes.revision);
    return changes.revision;
  }, [board, id, room]);
  const { stale, refresh } = useLive<number | null>(`lesson:${id}:board:${room}`, pull, null);
  useEffect(() => { if (board) void refresh(); }, [board, refresh]);

  const push = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      for (;;) {
        const changed = latest.current.filter((element) => element.version > (known.current.get(element.id) ?? 0)).slice(0, BATCH);
        if (!changed.length) break;
        await api(`/lessons/${id}/room/board`, { method: 'POST', body: { room, elements: changed as unknown as BoardElement[] } });
        for (const element of changed) known.current.set(element.id, element.version);
      }
      setError(null);
    } catch (reason) {
      setError(messageOf(reason));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void push(), 3000);
    } finally {
      sending.current = false;
    }
  }, [id, room]);
  // Görünüş dəyişəndə son cızıq da göndərilir.
  useEffect(() => () => { clearTimeout(timer.current); void push(); }, [push]);

  const change = (elements: Elements) => {
    latest.current = elements;
    if (!writable || !elements.some((element) => element.version > (known.current.get(element.id) ?? 0))) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void push(), SEND_MS);
  };
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]">
      <div>{(error || stale) && <Notice tone="bad" className="m-2">{error ?? t('boardStale')}</Notice>}{!writable && <p className="px-4 py-2 text-muted">{t('boardReadOnly')}</p>}</div>
      <div className="board min-h-0" role="region" aria-label={t('views.board')} onPointerDownCapture={() => { touched.current = true; }} onKeyDownCapture={() => { touched.current = true; }} onWheelCapture={() => { touched.current = true; }}>
        <Excalidraw
          excalidrawAPI={setBoard}
          onChange={(elements) => change(elements)}
          viewModeEnabled={!writable}
          theme={mode}
          langCode="az-AZ"
          initialData={{ appState: { currentItemFontFamily: 6, currentItemRoughness: 0 } }}
          validateEmbeddable={false}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false }, tools: { image: false } }}
          aiEnabled={false}
        >
          <MainMenu>{writable && <MainMenu.DefaultItems.ClearCanvas />}<MainMenu.DefaultItems.SearchMenu /><MainMenu.DefaultItems.Help /></MainMenu>
        </Excalidraw>
      </div>
    </div>
  );
}
