"use client";
// Affiche une fenêtre par-dessus toute l'application (hors des animations de page qui la décaleraient).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
export function Portal({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => { setEl(document.body); }, []);
  return el ? createPortal(children, el) : null;
}
