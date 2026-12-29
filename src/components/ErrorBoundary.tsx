import { Component, type ReactNode } from "react";
import Logo from "@/components/Logo";
import { tr } from "@/lib/i18n";

interface Props { children: ReactNode }
interface State { hasError: boolean }

/**
 * Catches unexpected render errors anywhere in the app and shows a friendly
 * screen instead of a blank white page. Wraps the router in App.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    console.error("[Vistoom] uncaught error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 px-6 text-center">
        <Logo className="h-8 opacity-80" />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-serif text-primary">{tr("Something went wrong", "Coś poszło nie tak")}</h1>
          <p className="text-sm text-muted-foreground max-w-sm">
            {tr("An unexpected error occurred. Reloading the page usually fixes it — if it keeps happening, please try again in a little while.", "Wystąpił nieoczekiwany błąd. Zwykle pomaga odświeżenie strony. Jeśli błąd się powtarza, spróbuj ponownie za chwilę.")}
          </p>
        </div>
        <button
          onClick={() => window.location.reload()}
          className="rounded-full bg-primary text-primary-foreground text-sm font-medium px-5 py-2.5 hover:bg-primary/90 active:scale-95 transition"
        >
          {tr("Reload page", "Odśwież stronę")}
        </button>
      </div>
    );
  }
}
