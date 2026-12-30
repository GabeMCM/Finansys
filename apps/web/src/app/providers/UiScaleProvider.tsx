import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";

export type UiScalePreset = "compact" | "balanced" | "default";

export interface UiScaleOption {
  value: UiScalePreset;
  label: string;
  shortLabel: string;
  percentLabel: string;
  factor: number;
  description: string;
}

export const UI_SCALE_STORAGE_KEY = "ledger_ui_scale";
export const UI_SCALE_CHANGE_EVENT = "ledger:ui-scale-change";
export const DEFAULT_UI_SCALE_PRESET: UiScalePreset = "balanced";

export const UI_SCALE_OPTIONS: readonly UiScaleOption[] = [
  {
    value: "compact",
    label: "Compacta (75%)",
    shortLabel: "Compacta",
    percentLabel: "75%",
    factor: 0.75,
    description: "Exibe mais informações na tela (indicado para notebooks menores).",
  },
  {
    value: "balanced",
    label: "Equilibrada (85%)",
    shortLabel: "Equilibrada",
    percentLabel: "85%",
    factor: 0.85,
    description: "Recomendada: mais espaço útil mantendo boa leitura.",
  },
  {
    value: "default",
    label: "Padrão (100%)",
    shortLabel: "Padrão",
    percentLabel: "100%",
    factor: 1,
    description: "Tamanho original, sem redução de escala.",
  },
];

function isValidPreset(value: string | null): value is UiScalePreset {
  return value === "compact" || value === "balanced" || value === "default";
}

function getFactorForPreset(preset: UiScalePreset): number {
  return (
    UI_SCALE_OPTIONS.find((opt) => opt.value === preset)?.factor ??
    0.85
  );
}

export interface UiScaleContextValue {
  preset: UiScalePreset;
  factor: number;
  setPreset: (next: UiScalePreset) => void;
}

const UiScaleContext = createContext<UiScaleContextValue | null>(null);

const FALLBACK_CONTEXT: UiScaleContextValue = {
  preset: DEFAULT_UI_SCALE_PRESET,
  factor: getFactorForPreset(DEFAULT_UI_SCALE_PRESET),
  setPreset: () => {},
};

export function UiScaleProvider({ children }: { children: ReactNode }) {
  const [preset, setPresetState] = useState<UiScalePreset>(() => {
    if (typeof window === "undefined") return DEFAULT_UI_SCALE_PRESET;
    try {
      const saved = window.localStorage.getItem(UI_SCALE_STORAGE_KEY);
      if (isValidPreset(saved)) return saved;
    } catch {
      // Ignore storage access failure
    }
    return DEFAULT_UI_SCALE_PRESET;
  });

  const factor = getFactorForPreset(preset);

  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-ui-scale", preset);
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(UI_SCALE_STORAGE_KEY, preset);
      } catch {
        // Ignore storage access failure
      }
      window.dispatchEvent(
        new CustomEvent(UI_SCALE_CHANGE_EVENT, {
          detail: { preset, factor },
        }),
      );
    }
  }, [preset, factor]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    function handleStorage(event: StorageEvent) {
      if (event.key !== UI_SCALE_STORAGE_KEY) return;
      setPresetState(
        isValidPreset(event.newValue) ? event.newValue : DEFAULT_UI_SCALE_PRESET,
      );
    }
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setPreset = useCallback((next: UiScalePreset) => {
    if (!isValidPreset(next)) return;
    setPresetState(next);
  }, []);

  return (
    <UiScaleContext.Provider value={{ preset, factor, setPreset }}>
      {children}
    </UiScaleContext.Provider>
  );
}

export function useUiScale(): UiScaleContextValue {
  const ctx = useContext(UiScaleContext);
  if (!ctx) {
    throw new Error("useUiScale deve ser utilizado dentro de UiScaleProvider");
  }
  return ctx;
}

export function useOptionalUiScale(): UiScaleContextValue {
  return useContext(UiScaleContext) ?? FALLBACK_CONTEXT;
}
