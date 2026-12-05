import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Maximize2, Minimize2, Pause, Play, RotateCcw } from "lucide-react";
import "./deck.css";

const chapterDuration = 12_000;

export function StoryDeck({ chapters, title }: { chapters: { label: string; content: ReactNode }[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [immersive, setImmersive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [host] = useState(() => document.createElement("div"));
  const inline = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const nav = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const modeButton = useRef<HTMLButtonElement>(null);
  const stageId = useId();
  const current = chapters[index];
  const last = chapters.length - 1;

  // Move the same rendered chapter into the modal to keep charts, filters and poster choices intact.
  useLayoutEffect(() => {
    const modal = dialog.current;
    const container = immersive ? modal : inline.current;
    if (!container || !modal) return;
    container.appendChild(host);
    if (immersive && !modal.open) modal.showModal();
    if (immersive) modeButton.current?.focus({ preventScroll: true });
    return () => { if (modal.open) modal.close(); };
  }, [immersive, host]);

  useLayoutEffect(() => {
    const container = nav.current;
    const selected = container?.querySelector<HTMLElement>("[aria-current]");
    if (!container || !selected) return;
    const bounds = container.getBoundingClientRect();
    const button = selected.getBoundingClientRect();
    if (button.left < bounds.left) container.scrollLeft += button.left - bounds.left - 6;
    if (button.right > bounds.right) container.scrollLeft += button.right - bounds.right + 6;
    if (immersive) stage.current?.scrollTo(0, 0);
  }, [index, immersive]);

  useEffect(() => {
    if (!playing) return;
    const pause = () => setPlaying(false);
    const onVisibility = () => { if (document.hidden) pause(); };
    // Stop playback when the reader interacts elsewhere, including the surrounding page.
    const onOutside = (event: PointerEvent) => { if (!host.contains(event.target as Node)) pause(); };
    const timer = window.setTimeout(() => {
      if (document.hidden) { pause(); return; }
      setDirection(1);
      setIndex(Math.min(index + 1, last));
      if (index + 1 >= last) pause();
    }, chapterDuration);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", onOutside);
    window.addEventListener("blur", pause);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("blur", pause);
    };
  }, [playing, index, last, host]);

  function show(next: number) {
    setPlaying(false);
    if (next < 0 || next > last || next === index) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  }

  function keyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, select, textarea, [role=slider], [contenteditable=true]") || stage.current?.contains(target)) return;
    const inNav = nav.current?.contains(target);
    const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 :
      inNav && event.key === "Home" ? 0 : inNav && event.key === "End" ? last : null;
    if (next === null) return;
    event.preventDefault();
    show(next);
    if (inNav && next >= 0 && next <= last) nav.current?.querySelectorAll("button")[next]?.focus({ preventScroll: true });
  }

  function togglePlay() {
    if (!playing && index === last) {
      setIndex(0);
      setDirection(1);
    }
    setPlaying(!playing);
  }

  const PlayIcon = playing ? Pause : index === last ? RotateCcw : Play;
  const playLabel = playing ? "Pause playback" : index === last ? "Replay chapters" : "Play chapters";
  const ModeIcon = immersive ? Minimize2 : Maximize2;

  return <>
    <div ref={inline} />
    <dialog className="wrap-deck-dialog" ref={dialog} aria-label={title}
      onClose={() => {
        if (dialog.current?.open) return;
        setPlaying(false);
        setImmersive(false);
        requestAnimationFrame(() => modeButton.current?.focus({ preventScroll: true }));
      }} />
    {current && createPortal(<section className="wrap-story wrap-deck" aria-label={title} onKeyDown={keyboard}>
      <header className="wrap-deck-header">
        {immersive && <p className="wrap-deck-title">{title}</p>}
        <div className="wrap-deck-bar">
          <nav ref={nav} className="wrap-chapters" aria-label="Wrap chapters">
            {chapters.map((chapter, i) => <button key={chapter.label} type="button" aria-controls={stageId}
              aria-current={i === index ? "step" : undefined} onClick={() => show(i)}>{chapter.label}</button>)}
          </nav>
          <button type="button" ref={modeButton} className="wrap-deck-action" aria-label={immersive ? "Exit focus mode" : "Open focus mode"}
            title={immersive ? "Exit focus mode" : "Open focus mode"} onClick={() => {
              setPlaying(false);
              if (immersive) dialog.current?.close();
              else setImmersive(true);
            }}><ModeIcon size={17} aria-hidden="true" /><span>{immersive ? "Exit" : "Focus"}</span></button>
        </div>
      </header>
      <div ref={stage} id={stageId} className="wrap-stage" role="region" aria-label={current.label}
        onFocusCapture={() => setPlaying(false)} onPointerDownCapture={() => setPlaying(false)} onWheelCapture={() => setPlaying(false)}>
        <div className="wrap-slide wrap-deck-slide" key={current.label} data-direction={direction}>{current.content}</div>
      </div>
      <footer className="wrap-controls">
        <button type="button" className="wrap-secondary" disabled={index === 0} onClick={() => show(index - 1)}>
          <ArrowLeft size={16} aria-hidden="true" /> Back</button>
        <div className="wrap-deck-position">
          {chapters.length > 1 && <button type="button" className="wrap-deck-play" onClick={togglePlay} aria-label={playLabel} title={playLabel}>
            <PlayIcon size={14} aria-hidden="true" /></button>}
          <span aria-live={playing ? "off" : "polite"} aria-atomic="true">{index + 1} / {chapters.length}<span className="wrap-deck-label"> · {current.label}</span></span>
        </div>
        <button type="button" className="wrap-primary" disabled={index === last} onClick={() => show(index + 1)}>
          Next <ArrowRight size={16} aria-hidden="true" /></button>
        {playing && <i key={index} className="wrap-deck-timer" aria-hidden="true" style={{ animationDuration: `${chapterDuration}ms` }} />}
      </footer>
    </section>, host)}
  </>;
}
