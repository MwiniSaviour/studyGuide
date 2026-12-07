import { useEffect, type RefObject } from "react";

export function useOutsideClose<T extends HTMLElement>(ref: RefObject<T | null>, active: boolean, close: () => void) {
  useEffect(() => {
    if (!active) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [ref, active, close]);
}
