import { Suspense } from "react";
import { IBM_Plex_Sans, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "../context/AuthContext";
import { ClinicProvider } from "../context/ClinicContext";
import AppShell from "../components/AppShell";
import Splash from "../components/Splash";

// Downloaded at build time and served with the app: visitors never call Google.
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], weight: ["400", "500", "600"], variable: "--font-ethiopic", display: "swap" });

export const metadata = {
  title: "Clinic Appointments",
  description: "Book appointments, manage family health profiles and follow your place in the queue.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${plex.variable} ${ethiopic.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AuthProvider>
          <ClinicProvider>
            <Splash />
            <Suspense fallback={null}>
              <AppShell>
                {children}
              </AppShell>
            </Suspense>
          </ClinicProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
