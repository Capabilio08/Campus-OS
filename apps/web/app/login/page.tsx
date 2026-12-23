import type { Metadata } from "next";
import { LoginScreen } from "@/components/login/LoginScreen";
import { parseAuthPath } from "@/lib/onboarding/auth-path";

export const metadata: Metadata = {
  title: "Sign in — Campus OS",
  description: "Sign in to Campus OS.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ path?: string }> }) {
  return <LoginScreen path={parseAuthPath((await searchParams).path)} />;
}
