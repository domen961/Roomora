import { useEffect } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import ErrorBoundary from "@/components/ErrorBoundary";
import AdminPage from "@/components/admin/AdminPage";
import LoginPage from "@/pages/LoginPage";
import TryPage from "@/pages/TryPage";
import LandingPage from "@/pages/LandingPage";
import CapturePage from "@/pages/CapturePage";
import PrivacyPage from "@/pages/PrivacyPage";
import TermsPage from "@/pages/TermsPage";
import HarnessPage from "@/pages/HarnessPage";
import ResetPasswordPage from "@/pages/ResetPasswordPage";
import { supabase } from "@/lib/supabase";

export default function App() {
  const navigate = useNavigate();

  // Supabase falls back to the Site URL when a redirect address isn't on its
  // allowlist, so a reset link can open any page. Send it to the reset form.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") navigate("/reset-password", { replace: true });
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <ErrorBoundary>
      <Routes>
        <Route path="/"                       element={<LandingPage />} />
        <Route path="/privacy"                element={<PrivacyPage />} />
        <Route path="/terms"                  element={<TermsPage />} />
        <Route path="/login"                  element={<LoginPage />} />
        <Route path="/reset-password"          element={<ResetPasswordPage />} />
        <Route path="/admin/*"                element={<AdminPage />} />
        <Route path="/try/:shopId/:productId" element={<TryPage />} />
        <Route path="/harness"                element={<HarnessPage />} />
        <Route path="/capture/:token"                              element={<CapturePage />} />
        <Route path="/capture/:token/:merchantId/:productId"    element={<CapturePage />} />
        <Route path="*"                       element={<Navigate to="/" replace />} />
      </Routes>
      </ErrorBoundary>
    </div>
  );
}
