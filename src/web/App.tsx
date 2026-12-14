import { Component, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./lib/toast";
import { ConsoleLayout } from "./components/ConsoleLayout";
import { Landing } from "./pages/Landing";
import { Overview } from "./pages/Overview";
import { Playground } from "./pages/Playground";
import { Endpoints } from "./pages/Endpoints";
import { Activity } from "./pages/Activity";
import { PolicyPage } from "./pages/PolicyPage";
import { CliPage } from "./pages/CliPage";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Orbit UI crashed", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="fatal-screen">
          <div className="eyebrow">Something drifted off course</div>
          <h1>The console hit an error.</h1>
          <p>{this.state.error.message}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload the console
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/app" element={<ConsoleLayout />}>
              <Route index element={<Overview />} />
              <Route path="playground" element={<Playground />} />
              <Route path="endpoints" element={<Endpoints />} />
              <Route path="activity" element={<Activity />} />
              <Route path="policy" element={<PolicyPage />} />
              <Route path="cli" element={<CliPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </ErrorBoundary>
  );
}
