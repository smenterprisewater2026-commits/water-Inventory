"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Droplets, Loader2 } from "lucide-react";

interface OverlayState {
  visible: boolean;
  title: string;
  subtitle: string;
}

interface SubmitOverlayContextValue {
  showSubmitLoading: (title?: string, subtitle?: string) => void;
  hideSubmitLoading: () => void;
  withSubmitLoading: <T>(
    task: () => Promise<T>,
    title?: string,
    subtitle?: string
  ) => Promise<T>;
}

const DEFAULT_TITLE = "Saving Changes...";
const DEFAULT_SUBTITLE = "অনুগ্রহ করে একটু অপেক্ষা করুন, কাজ চলছে...";

const SubmitOverlayContext = React.createContext<SubmitOverlayContextValue>({
  showSubmitLoading: () => {},
  hideSubmitLoading: () => {},
  withSubmitLoading: async (task) => task(),
});

export function SubmitOverlayProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = React.useState<OverlayState>({
    visible: false,
    title: DEFAULT_TITLE,
    subtitle: DEFAULT_SUBTITLE,
  });
  const [mounted, setMounted] = React.useState(false);
  const depthRef = React.useRef(0);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const showSubmitLoading = React.useCallback(
    (title = DEFAULT_TITLE, subtitle = DEFAULT_SUBTITLE) => {
      depthRef.current += 1;
      setState({ visible: true, title, subtitle });
    },
    []
  );

  const hideSubmitLoading = React.useCallback(() => {
    depthRef.current = Math.max(0, depthRef.current - 1);
    if (depthRef.current === 0) {
      setState((prev) => ({ ...prev, visible: false }));
    }
  }, []);

  const withSubmitLoading = React.useCallback(
    async <T,>(
      task: () => Promise<T>,
      title = DEFAULT_TITLE,
      subtitle = DEFAULT_SUBTITLE
    ): Promise<T> => {
      showSubmitLoading(title, subtitle);
      try {
        return await task();
      } finally {
        hideSubmitLoading();
      }
    },
    [showSubmitLoading, hideSubmitLoading]
  );

  const value = React.useMemo<SubmitOverlayContextValue>(
    () => ({ showSubmitLoading, hideSubmitLoading, withSubmitLoading }),
    [showSubmitLoading, hideSubmitLoading, withSubmitLoading]
  );

  return (
    <SubmitOverlayContext.Provider value={value}>
      {children}

      {mounted &&
        state.visible &&
        createPortal(
          <div
            className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
            role="status"
            aria-live="assertive"
            aria-busy="true"
          >
            <div className="w-full max-w-xs rounded-3xl border-2 border-sky-400/70 bg-gradient-to-b from-white via-white to-sky-50 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/80 p-6 shadow-2xl shadow-blue-950/35 text-center space-y-4 animate-in zoom-in-95 duration-150">
              {/* Top glowing droplet spinner */}
              <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-sky-200 dark:border-sky-900" />
                <div className="absolute inset-0 rounded-full border-4 border-t-sky-500 border-r-blue-600 border-b-indigo-600 border-l-transparent animate-spin" />
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/35">
                  <Droplets className="h-6 w-6 animate-pulse" />
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                  {state.title}
                </h3>
                <p className="text-[11px] font-bold text-sky-700 dark:text-sky-300 leading-snug">
                  {state.subtitle}
                </p>
              </div>

              {/* Indeterminate progress strip */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-slate-800">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 animate-pulse" />
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
                <span>Please do not close or tap twice</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </SubmitOverlayContext.Provider>
  );
}

export function useSubmitOverlay() {
  return React.useContext(SubmitOverlayContext);
}

/**
 * Automatically shows the branded submit loading overlay while `active` is true,
 * and guarantees cleanup on completion, error, or unmount (never gets stuck).
 */
export function useSubmitLoadingSync(
  active: boolean,
  title = DEFAULT_TITLE,
  subtitle = DEFAULT_SUBTITLE
) {
  const { showSubmitLoading, hideSubmitLoading } = useSubmitOverlay();

  React.useEffect(() => {
    if (!active) return;
    showSubmitLoading(title, subtitle);
    return () => {
      hideSubmitLoading();
    };
  }, [active, title, subtitle, showSubmitLoading, hideSubmitLoading]);
}
